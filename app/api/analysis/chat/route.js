import Anthropic from '@anthropic-ai/sdk'
import { requireDashboardUser } from '../../../../lib/access/auth'
import { createSupabaseAdmin } from '../../../../lib/supabaseServer'
import { anthropicKey, getClaude, MODEL } from '../../../../lib/claude'
import { chatSystemPrompt } from '../../../../lib/ai/skills.js'
import { buildAnalysisPayload } from '../../../../lib/ai/payloads.js'
import { resolveAnalysisRole } from '../../../../lib/ai/roles.js'
import { monthlyBudgetUsd, spendUsd, utcMonthStartIso } from '../../../../lib/ai/budget.js'
import { countUserAnalysesSince, insertAnalysis, usageByModelSince } from '../../../../lib/ai/store.js'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 180

const DAILY_LIMIT = 20
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

function fail(error, status) {
  return Response.json({ error }, { status })
}

function claudeError(err) {
  const status = Number(err?.status) || 0
  const text = `${err?.error?.type || ''} ${err?.message || ''}`.toLowerCase()
  if (text.includes('credit')) return fail('Saldo AI habis, hubungi admin untuk top up.', 402)
  if (status === 401) return fail('API key tidak valid.', 500)
  if (status === 429 || status === 529) return fail('Claude sedang sibuk, coba lagi 1 menit.', 503)
  return fail('Gagal menjawab pertanyaan.', 500)
}

export async function POST(request) {
  let user
  try {
    ({ user } = await requireDashboardUser())
  } catch (err) {
    return fail(err.message || 'Belum login', err.status || 401)
  }

  let body
  try {
    body = await request.json()
  } catch {
    return fail('Body tidak valid.', 400)
  }

  const kind = body?.kind === 'monthly' ? 'monthly' : 'weekly'
  const role = resolveAnalysisRole(body?.role)
  const question = String(body?.question || '').trim()
  const report = String(body?.report || '').trim()
  const { curStart, curEnd, prevStart, prevEnd } = body || {}
  if (!question) return fail('Pertanyaan kosong.', 400)
  if (![curStart, curEnd, prevStart, prevEnd].every((d) => ISO_DATE.test(d || ''))) {
    return fail('Periode belum lengkap.', 400)
  }

  if (countUserAnalysesSince(user.id, new Date(Date.now() - 86_400_000).toISOString()) >= DAILY_LIMIT) {
    return fail(`Batas ${DAILY_LIMIT} analisa per hari tercapai.`, 429)
  }
  const budget = monthlyBudgetUsd()
  const spent = spendUsd(usageByModelSince(utcMonthStartIso()))
  if (spent >= budget) {
    return fail('Jatah analisa AI bulan ini sudah habis. Akan tersedia lagi awal bulan depan.', 402)
  }
  if (!anthropicKey()) return fail('ANTHROPIC_API_KEY belum diisi di server.', 500)

  let payload
  try {
    payload = await buildAnalysisPayload(createSupabaseAdmin(), role, {
      curStart, curEnd, prevStart, prevEnd,
    })
  } catch (err) {
    return fail(err.message, 502)
  }

  const history = Array.isArray(body?.messages) ? body.messages.slice(-8) : []
  const prior = history
    .filter((msg) => msg?.role && msg?.content)
    .map((msg) => `${msg.role === 'user' ? 'User' : 'Assistant'}: ${msg.content}`)
    .join('\n\n')

  try {
    const msg = await getClaude().messages.create({
      model: MODEL,
      max_tokens: 1500,
      system: chatSystemPrompt(kind, role),
      messages: [{
        role: 'user',
        content: [
          `Periode ini: ${curStart} s/d ${curEnd}`,
          `Periode pembanding: ${prevStart} s/d ${prevEnd}`,
          report ? `Report yang sudah dibuat:\n${report}` : 'Report belum dibuat. Jawab dari Data saja.',
          `Data:\n${JSON.stringify(payload, null, 2)}`,
          prior ? `Percakapan:\n${prior}` : '',
          `Pertanyaan: ${question}`,
        ].filter(Boolean).join('\n\n'),
      }],
    })
    const text = msg.content
      .filter((block) => block.type === 'text')
      .map((block) => block.text)
      .join('\n')
      .trim()
    if (!text) return fail('Gagal menjawab pertanyaan.', 500)

    try {
      insertAnalysis({
        userId: user.id,
        kind: `${kind}-chat`,
        role,
        curStart,
        curEnd,
        prevStart,
        prevEnd,
        model: msg.model || MODEL,
        inputTokens: Number(msg.usage?.input_tokens) || 0,
        outputTokens: Number(msg.usage?.output_tokens) || 0,
        result: text,
        createdAt: new Date().toISOString(),
      })
    } catch (err) {
      console.error('[analysis-chat] save failed', err?.message)
    }

    return Response.json({ text })
  } catch (err) {
    console.error('[analysis-chat] Claude error', err?.status, err?.message)
    if (err instanceof Anthropic.APIError) return claudeError(err)
    return fail('Gagal menjawab pertanyaan.', 500)
  }
}
