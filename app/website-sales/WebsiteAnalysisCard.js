'use client'
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import AskAiPanel from '../../components/AskAiPanel'
import { FilterInlineField } from '../../components/dashboard/filter-toolbar'

function todayWib() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' })
}

function addDays(iso, days) {
  const d = new Date(`${iso}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

/** Running week (Monday to today) vs the previous Monday–Sunday week. */
function defaultPeriods() {
  const today = todayWib()
  const sinceMonday = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7
  const curStart = addDays(today, -sinceMonday)
  return { curStart, curEnd: today, prevStart: addDays(curStart, -7), prevEnd: addDays(curStart, -1) }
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

export default function WebsiteAnalysisCard({ subtitle = '', disabled = false }) {
  const [periods, setPeriods] = useState(defaultPeriods)
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const [usage, setUsage] = useState(null)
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
  }, [result])

  function updatePeriod(key, value) {
    requestId.current += 1
    setPeriods((prev) => ({ ...prev, [key]: value }))
    setResult(null)
    setError('')
    setLoading(false)
  }

  async function generate(force = false) {
    if (disabled || loading) return
    const id = ++requestId.current
    setLoading(true)
    setError('')
    setCopied(false)
    try {
      const res = await fetch('/api/analysis', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...periods, force }),
      })
      const json = await res.json().catch(() => ({}))
      if (id !== requestId.current) return
      if (!res.ok || json.error) throw new Error(json.error || `Gagal membuat analisis (${res.status}).`)
      setResult({ text: json.result || '', cached: Boolean(json.cached), createdAt: json.createdAt || null })
    } catch (err) {
      if (id !== requestId.current) return
      setError(err.message || 'Gagal membuat analisis.')
    }
    if (id === requestId.current) setLoading(false)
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

  return (
    <AskAiPanel
      title="Analisis website"
      subtitle={subtitle}
      report={result?.text || ''}
      reportContent={result?.text ? (
        <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
          {result.text}
        </ReactMarkdown>
      ) : null}
      reportLoading={loading}
      reportError={error}
      onGenerate={() => generate(false)}
      generateDisabled={disabled}
      generateLabel={loading ? 'Menganalisa' : 'Buat analisis'}
      copied={copied}
      onCopy={copyResult}
    >
      <div className="ask-ai-extra ask-ai-period">
        {FIELDS.map(([startKey, endKey, label]) => (
          <div key={startKey} className="ask-ai-period-group">
            <span className="filter-date-prefix">{label}</span>
            <FilterInlineField id={`ai-${startKey}`}>
              <input
                id={`ai-${startKey}`}
                type="date"
                value={periods[startKey]}
                max={periods[endKey] || today}
                aria-label={`${label} mulai`}
                disabled={loading}
                onChange={(e) => updatePeriod(startKey, e.target.value)}
              />
            </FilterInlineField>
            <span className="filter-date-dash" aria-hidden="true">—</span>
            <FilterInlineField id={`ai-${endKey}`}>
              <input
                id={`ai-${endKey}`}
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

      {loading ? <p className="ask-ai-pending">Claude sedang menganalisa… (30–60 detik)</p> : null}

      {result?.cached && !loading ? (
        <div className="ask-ai-chat-bar ask-ai-cached">
          <span className="ask-ai-chat-meta">{savedLabel(result.createdAt)}</span>
          <button type="button" className="ask-ai-text-btn" onClick={() => generate(true)} disabled={disabled}>
            Analisa ulang
          </button>
        </div>
      ) : null}

      {usage && !loading ? (
        <div className="ask-ai-chat-bar ask-ai-cached">
          <span className="ask-ai-chat-meta">
            Jatah AI bulan ini: US$ {(Number(usage.spent_usd) || 0).toFixed(2)} dari US$ {(Number(usage.budget_usd) || 0).toFixed(0)}
          </span>
          <Link href="/pengaturan/ai" className="ask-ai-text-btn">Pemakaian AI</Link>
        </div>
      ) : null}
    </AskAiPanel>
  )
}
