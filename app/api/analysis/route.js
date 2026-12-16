import Anthropic from '@anthropic-ai/sdk'
import { requireDashboardUser } from '../../../lib/access/auth'
import { createSupabaseAdmin } from '../../../lib/supabaseServer'
import { anthropicKey, getClaude, MODEL } from '../../../lib/claude'
import { analysisSystemPrompt } from '../../../lib/ai/skills.js'
import { buildAnalysisPayload } from '../../../lib/ai/payloads.js'
import { ANALYSIS_ROLES, resolveAnalysisRole } from '../../../lib/ai/roles.js'
import { monthlyBudgetUsd, spendUsd, utcMonthStartIso } from '../../../lib/ai/budget.js'
import {
  countUserAnalysesSince,
  findCachedAnalysis,
  insertAnalysis,
  usageByModelSince,
} from '../../../lib/ai/store.js'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 180

const DAILY_LIMIT = 20
const MAX_RANGE_DAYS = 93
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

function fail(error, status) {
  return Response.json({ error }, { status })
}

function rangeDays(start, end) {
  return Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000) + 1
}

function validRange(start, end) {
  return ISO_DATE.test(start || '') && ISO_DATE.test(end || '')
    && !Number.isNaN(Date.parse(start)) && !Number.isNaN(Date.parse(end))
    && start <= end && rangeDays(start, end) <= MAX_RANGE_DAYS
}

function dayAgoIso() {
  return new Date(Date.now() - 86_400_000).toISOString()
}

function normalizeKind(value) {
  return value === 'monthly' ? 'monthly' : 'weekly'
}

function claudeError(err) {
  const status = Number(err?.status) || 0
  const text = `${err?.error?.type || ''} ${err?.message || ''}`.toLowerCase()
  if (text.includes('credit')) return fail('Saldo AI habis, hubungi admin untuk top up.', 402)
  if (status === 401) return fail('API key tidak valid.', 500)
  if (status === 429 || status === 529) return fail('Claude sedang sibuk, coba lagi 1 menit.', 503)
  return fail('Gagal membuat analisis.', 500)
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
  const { curStart, curEnd, prevStart, prevEnd, force } = body || {}
  const kind = normalizeKind(body?.kind)
  const role = resolveAnalysisRole(body?.role)
  const spec = ANALYSIS_ROLES[role]
  if (!curStart || !curEnd || !prevStart || !prevEnd) return fail('Periode belum lengkap', 400)
  if (!validRange(curStart, curEnd) || !validRange(prevStart, prevEnd)) {
    return fail(`Periode tidak valid (format YYYY-MM-DD, awal ≤ akhir, maksimal ${MAX_RANGE_DAYS} hari).`, 400)
  }

  if (!force) {
    const cached = findCachedAnalysis({ kind, role, curStart, curEnd, prevStart, prevEnd })
    if (cached) {
      return Response.json({
        result: cached.result,
        cached: true,
        kind,
        role,
        model: cached.model,
        createdAt: cached.created_at,
      })
    }
  }

  if (countUserAnalysesSince(user.id, dayAgoIso()) >= DAILY_LIMIT) {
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

  try {
    const msg = await getClaude().messages.create({
      model: MODEL,
      max_tokens: kind === 'monthly' ? 8000 : 4000,
      system: analysisSystemPrompt(kind, role),
      messages: [{
        role: 'user',
        content: `Buat report ${kind === 'monthly' ? 'bulanan' : 'mingguan'} ${spec.title} sekarang.\nPeran: ${spec.label} (${spec.preset})\nPeriode ini: ${curStart} s/d ${curEnd}\nPeriode pembanding: ${prevStart} s/d ${prevEnd}\n\nData:\n${JSON.stringify(payload, null, 2)}`,
      }],
    })
    const result = msg.content
      .filter((block) => block.type === 'text')
      .map((block) => block.text)
      .join('\n')
    if (!result) return fail('Gagal membuat analisis.', 500)

    const createdAt = new Date().toISOString()
    try {
      insertAnalysis({
        userId: user.id,
        kind,
        role,
        curStart,
        curEnd,
        prevStart,
        prevEnd,
        model: msg.model || MODEL,
        inputTokens: Number(msg.usage?.input_tokens) || 0,
        outputTokens: Number(msg.usage?.output_tokens) || 0,
        result,
        createdAt,
      })
    } catch (err) {
      console.error('[analysis] save failed', err?.message)
    }

    return Response.json({ result, cached: false, kind, role, model: msg.model || MODEL, createdAt })
  } catch (err) {
    console.error('[analysis] Claude error', err?.status, err?.error?.type, err?.message)
    if (err instanceof Anthropic.APIError) return claudeError(err)
    return fail('Gagal membuat analisis.', 500)
  }
}
