'use client'
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import AskAiPanel from './AskAiPanel'
import { FilterInlineField } from './dashboard/filter-toolbar'
import { ANALYSIS_ROLES, resolveAnalysisRole } from '../lib/ai/roles.js'
import { Gauge, Sparkles } from 'lucide-react'

function todayWib() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' })
}

function addDays(iso, days) {
  const d = new Date(`${iso}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

/** Running week (Monday to today) vs the previous Monday–Sunday week. */
function defaultWeekPeriods() {
  const today = todayWib()
  const sinceMonday = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7
  const curStart = addDays(today, -sinceMonday)
  return { curStart, curEnd: today, prevStart: addDays(curStart, -7), prevEnd: addDays(curStart, -1) }
}

/** Month-to-date vs the same dates last month (skill default for a partial month). */
function defaultMonthPeriods() {
  const today = todayWib()
  const curStart = `${today.slice(0, 8)}01`
  const lastOfPrev = addDays(curStart, -1)
  const prevStart = `${lastOfPrev.slice(0, 8)}01`
  const day = Number(today.slice(8, 10))
  const prevMonthLast = Number(lastOfPrev.slice(8, 10))
  const prevEnd = `${lastOfPrev.slice(0, 8)}${String(Math.min(day, prevMonthLast)).padStart(2, '0')}`
  return { curStart, curEnd: today, prevStart, prevEnd }
}

const FIELDS = [
  ['curStart', 'curEnd', 'Periode ini'],
  ['prevStart', 'prevEnd', 'Pembanding'],
]

const markdownComponents = {
  table: (props) => (
    <div className="ask-ai-table-wrap">
      <table {...props} />
    </div>
  ),
}

function savedLabel(createdAt) {
  if (!createdAt) return 'Hasil tersimpan'
  const when = new Date(createdAt).toLocaleString('id-ID', {
    timeZone: 'Asia/Jakarta', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
  })
  return `Hasil tersimpan · ${when}`
}

export default function ReportAnalysisCard({
  role = 'website',
  title,
  subtitle = '',
  disabled = false,
}) {
  const spec = ANALYSIS_ROLES[resolveAnalysisRole(role)]
  const [kind, setKind] = useState('weekly')
  const [periods, setPeriods] = useState(defaultWeekPeriods)
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const [usage, setUsage] = useState(null)
  const [chatOpen, setChatOpen] = useState(false)
  const [chatInput, setChatInput] = useState('')
  const [chatMessages, setChatMessages] = useState([])
  const [chatLoading, setChatLoading] = useState(false)
  const requestId = useRef(0)
  const today = todayWib()

  useEffect(() => {
    let cancelled = false
    fetch('/api/analysis/usage')
      .then((res) => res.json().then((json) => ({ ok: res.ok, json })))
      .then(({ ok, json }) => {
        if (!cancelled && ok) setUsage(json)
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [result, chatMessages])

  function updatePeriod(key, value) {
    requestId.current += 1
    setPeriods((prev) => ({ ...prev, [key]: value }))
    setResult(null)
    setError('')
    setLoading(false)
    setChatMessages([])
  }

  async function generate(nextKind, force = false, explicitPeriods = null) {
    if (disabled || loading) return
    const nextPeriods = explicitPeriods
      || (nextKind === 'monthly' ? defaultMonthPeriods() : defaultWeekPeriods())
    setKind(nextKind)
    setPeriods(nextPeriods)
    const id = ++requestId.current
    setLoading(true)
    setError('')
    setCopied(false)
    setChatMessages([])
    try {
      const res = await fetch('/api/analysis', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...nextPeriods, kind: nextKind, role, force }),
      })
      const json = await res.json().catch(() => ({}))
      if (id !== requestId.current) return
      if (!res.ok || json.error) throw new Error(json.error || `Gagal membuat analisis (${res.status}).`)
      setResult({
        text: json.result || '',
        cached: Boolean(json.cached),
        createdAt: json.createdAt || null,
        kind: json.kind || nextKind,
      })
    } catch (err) {
      if (id !== requestId.current) return
      setError(err.message || 'Gagal membuat analisis.')
      setResult(null)
    }
    if (id === requestId.current) setLoading(false)
  }

  async function sendChat(preset) {
    const question = String(preset || chatInput).trim()
    if (!question || chatLoading || disabled) return
    const userMsg = { role: 'user', content: question }
    const nextMessages = [...chatMessages, userMsg]
    setChatMessages(nextMessages)
    setChatInput('')
    setChatLoading(true)
    setChatOpen(true)
    setError('')
    try {
      const res = await fetch('/api/analysis/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind,
          role,
          question,
          report: result?.text || '',
          messages: chatMessages,
          ...periods,
        }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok || json.error) throw new Error(json.error || 'Gagal menjawab.')
      setChatMessages((prev) => [...prev, { role: 'assistant', content: json.text || '' }])
    } catch (err) {
      setChatMessages((prev) => [
        ...prev,
        { role: 'assistant', content: err.message || 'Gagal menjawab.', error: true },
      ])
    }
    setChatLoading(false)
  }

  async function copyResult() {
    if (!result?.text) return
    try {
      await navigator.clipboard.writeText(result.text)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      setError('Gagal menyalin. Salin manual dari kotak hasil.')
    }
  }

  const busy = disabled || loading
  const kindLabel = kind === 'monthly' ? 'bulanan' : 'mingguan'
  const fieldPrefix = `ai-${role}`

  return (
    <AskAiPanel
      title={title || spec.title}
      subtitle={subtitle}
      report={result?.text || ''}
      reportContent={result?.text ? (
        <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
          {result.text}
        </ReactMarkdown>
      ) : null}
      reportLoading={loading}
      reportError={error}
      hideGenerate
      generateDisabled={busy}
      copied={copied}
      onCopy={copyResult}
      chatEnabled
      chatPlaceholder="Tanya isi report atau metrik"
      samples={spec.samples}
      chatOpen={chatOpen}
      onToggleChat={() => setChatOpen((open) => !open)}
      chatMessages={chatMessages}
      chatInput={chatInput}
      onChatInput={setChatInput}
      onSendChat={sendChat}
      onClearChat={() => { setChatMessages([]); setChatInput('') }}
      chatLoading={chatLoading}
    >
      <div className="ask-ai-extra ask-ai-period">
        {FIELDS.map(([startKey, endKey, label]) => (
          <div key={startKey} className="ask-ai-period-group">
            <span className="filter-date-prefix">{label}</span>
            <FilterInlineField id={`${fieldPrefix}-${startKey}`}>
              <input
                id={`${fieldPrefix}-${startKey}`}
                type="date"
                value={periods[startKey]}
                max={periods[endKey] || today}
                aria-label={`${label} mulai`}
                disabled={loading}
                onChange={(e) => updatePeriod(startKey, e.target.value)}
              />
            </FilterInlineField>
            <span className="filter-date-dash" aria-hidden="true">—</span>
            <FilterInlineField id={`${fieldPrefix}-${endKey}`}>
              <input
                id={`${fieldPrefix}-${endKey}`}
                type="date"
                value={periods[endKey]}
                min={periods[startKey]}
                max={today}
                aria-label={`${label} akhir`}
                disabled={loading}
                onChange={(e) => updatePeriod(endKey, e.target.value)}
              />
            </FilterInlineField>
          </div>
        ))}
      </div>

      <div className="ask-ai-generate-row">
        <button
          type="button"
          className="ask-ai-btn ask-ai-btn-primary"
          disabled={busy}
          onClick={() => generate('weekly', false)}
        >
          {loading && kind === 'weekly' ? 'Menganalisa weekly' : 'Buat Analisis Weekly'}
        </button>
        <button
          type="button"
          className="ask-ai-btn ask-ai-btn-tonal"
          disabled={busy}
          onClick={() => generate('monthly', false)}
        >
          {loading && kind === 'monthly' ? 'Menganalisa monthly' : 'Buat Analisis Monthly'}
        </button>
        <button
          type="button"
          className="ask-ai-btn ask-ai-btn-tonal"
          disabled={disabled}
          onClick={() => setChatOpen((open) => !open)}
          aria-expanded={chatOpen}
        >
          <Sparkles size={14} strokeWidth={2} />
          Tanya
        </button>
        <button
          type="button"
          className="ask-ai-text-btn"
          disabled={busy}
          onClick={() => generate(kind, false, periods)}
        >
          Buat dari tanggal terpilih
        </button>
      </div>

      {loading ? <p className="ask-ai-pending">Claude sedang menulis report {kindLabel}… (30–60 detik)</p> : null}

      {result?.cached && !loading ? (
        <div className="ask-ai-chat-bar ask-ai-cached">
          <span className="ask-ai-chat-meta">{savedLabel(result.createdAt)} · {kindLabel}</span>
          <button type="button" className="ask-ai-text-btn" onClick={() => generate(kind, true, periods)} disabled={disabled}>
            Analisa ulang
          </button>
        </div>
      ) : null}

      {usage && !loading ? (
        <div className="ask-ai-chat-bar ask-ai-cached">
          <span className="ask-ai-chat-meta">
            Jatah AI bulan ini: US$ {(Number(usage.spent_usd) || 0).toFixed(2)} dari US$ {(Number(usage.budget_usd) || 0).toFixed(0)}
          </span>
          <Link href="/pengaturan/ai" className="ask-ai-text-btn">
            <Gauge size={14} strokeWidth={2} />
            Pemakaian AI
          </Link>
        </div>
      ) : null}
    </AskAiPanel>
  )
}
