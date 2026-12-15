import { requireAdmin } from '../../../lib/access/auth'
import { createSupabaseAdmin } from '../../../lib/supabaseServer'
import { generateWithClaude } from '../../../lib/ai/client.js'
import { SYSTEM_PROMPT } from '../../../lib/ai/analysisPrompt.js'
import { buildWebsiteAnalysisPayload } from '../../../lib/ai/websiteAnalysisData.js'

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

function startOfTodayWib() {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' })
  return new Date(`${today}T00:00:00+07:00`).toISOString()
}

function claudeError(err) {
  const status = Number(err?.status) || 0
  const text = `${err?.type || ''} ${err?.message || ''}`.toLowerCase()
  if (text.includes('credit')) return fail('Saldo AI habis, hubungi admin untuk top up.', 402)
  if (status === 401) return fail('API key tidak valid.', 500)
  if (status === 429 || status === 529) return fail('Claude sedang sibuk, coba lagi 1 menit.', 503)
  return fail('Gagal membuat analisis.', 500)
}

export async function POST(request) {
  let user
  try {
    ({ user } = await requireAdmin())
  } catch (err) {
    return fail(err.status === 403 ? 'Fitur analisis hanya untuk admin.' : err.message, err.status || 401)
  }

  let body
  try {
    body = await request.json()
  } catch {
    return fail('Body tidak valid.', 400)
  }
  const { curStart, curEnd, prevStart, prevEnd, force } = body || {}
  if (!curStart || !curEnd || !prevStart || !prevEnd) return fail('Periode belum lengkap', 400)
  if (!validRange(curStart, curEnd) || !validRange(prevStart, prevEnd)) {
    return fail(`Periode tidak valid (format YYYY-MM-DD, awal ≤ akhir, maksimal ${MAX_RANGE_DAYS} hari).`, 400)
  }

  const supabase = createSupabaseAdmin()
  const period = { cur_start: curStart, cur_end: curEnd, prev_start: prevStart, prev_end: prevEnd }

  if (!force) {
    const { data: cached, error } = await supabase
      .from('ai_analyses')
      .select('result, model, created_at')
      .match(period)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (error) return fail(error.message, 500)
    if (cached) {
      return Response.json({ result: cached.result, cached: true, model: cached.model, createdAt: cached.created_at })
    }
  }

  const { count, error: countError } = await supabase
    .from('ai_analyses')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', user.id)
    .gte('created_at', startOfTodayWib())
  if (countError) return fail(countError.message, 500)
  if ((count ?? 0) >= DAILY_LIMIT) return fail(`Batas ${DAILY_LIMIT} analisa per hari tercapai.`, 429)

  if (!process.env.ANTHROPIC_API_KEY) return fail('ANTHROPIC_API_KEY belum diisi di server.', 500)

  let payload
  try {
    payload = await buildWebsiteAnalysisPayload(supabase, { curStart, curEnd, prevStart, prevEnd })
  } catch (err) {
    return fail(err.message, 502)
  }

  let msg
  try {
    msg = await generateWithClaude(
      `Periode ini: ${curStart} s/d ${curEnd}\nPeriode pembanding: ${prevStart} s/d ${prevEnd}\n\nData:\n${JSON.stringify(payload, null, 2)}`,
      { systemPrompt: SYSTEM_PROMPT, max_tokens: 4000 },
    )
  } catch (err) {
    console.error('[analysis] Claude error', err?.status, err?.type, err?.message)
    return claudeError(err)
  }

  const createdAt = new Date().toISOString()
  const { error: saveError } = await supabase.from('ai_analyses').insert({
    user_id: user.id,
    ...period,
    model: msg.model,
    input_tokens: msg.usage.input_tokens,
    output_tokens: msg.usage.output_tokens,
    result: msg.text,
    created_at: createdAt,
  })
  if (saveError) console.error('[analysis] save failed', saveError.message)

  return Response.json({ result: msg.text, cached: false, model: msg.model, createdAt })
}
