'use client'
import { useEffect, useRef, useState } from 'react'
import { analysisToHtml, reportAnalysisFormat } from '../../lib/ai/reportFormat'

export const WEBSITE_ANALYSIS_FORMAT = reportAnalysisFormat({
  reportName: 'Website',
  highlight: 'Cakup traffic, konversi, GMV bersama AOV dan produk terjual, serta pesanan expired/cancel.',
  issue: 'Hitung drop-off checkout ke konversi dan ATC ke checkout dari data. Konversi = jumlah pesanan fulfilled, sama dengan daftar pesanan. AOV = total omzet dibagi angka konversi itu. Kartu Sessions = total sesi Visitors over time Shopify, human dan bot. Add to cart rate, checkout rate, dan CVR dibagi sesi itu. Add to cart dan checkout = sesi human. Ongkir, metode bayar, atau form checkout boleh disebut sebagai hal yang perlu dicek, bukan sebagai fakta.',
})

export default function WebsiteAnalysisCard({
  contextKey = '',
  subtitle = '',
  disabled = false,
  buildPrompt,
}) {
  const [aiLoading, setAiLoading] = useState(false)
  const [aiText, setAiText] = useState('')
  const [aiError, setAiError] = useState('')
  const requestId = useRef(0)

  useEffect(() => {
    requestId.current += 1
    setAiText('')
    setAiError('')
    setAiLoading(false)
  }, [contextKey])

  async function generateAI() {
    if (disabled || aiLoading) return
    const prompt = buildPrompt?.()
    if (!prompt) {
      setAiError('Data periode ini belum siap')
      return
    }
    const id = ++requestId.current
    setAiLoading(true)
    setAiError('')
    try {
      const res = await fetch('/api/ai-analysis', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt, max_tokens: 2800 }),
      })
      const json = await res.json()
      if (id !== requestId.current) return
      if (json.error) throw new Error(json.error)
      setAiText(json.text || '')
    } catch (err) {
      if (id !== requestId.current) return
      setAiError(err.message || 'Gagal memuat analisis')
    }
    if (id === requestId.current) setAiLoading(false)
  }

  return (
    <div className="widget-card widget-card-static" style={{ padding: '14px 16px', marginBottom: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 180 }}>
          <p style={{ margin: 0, fontWeight: 600, fontSize: 15, color: 'var(--text-primary)' }}>Analisis website</p>
          <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)' }}>{subtitle}</p>
        </div>
        <button
          type="button"
          onClick={generateAI}
          disabled={aiLoading || disabled}
          style={{
            padding: '8px 14px',
            borderRadius: 10,
            fontSize: 12,
            fontWeight: 600,
            border: 'none',
            background: aiLoading || disabled ? 'var(--bg-elevated)' : 'var(--accent-primary)',
            color: aiLoading || disabled ? 'var(--text-muted)' : 'var(--primary-foreground)',
            cursor: aiLoading || disabled ? 'default' : 'pointer',
            whiteSpace: 'nowrap',
          }}
        >
          {aiLoading ? 'Menyusun' : aiText ? 'Perbarui analisis' : 'Buat analisis'}
        </button>
      </div>

      {aiError ? <p style={{ margin: '10px 0 0', color: 'var(--status-negative)', fontSize: 13 }}>{aiError}</p> : null}

      {!aiText && !aiLoading ? (
        <div style={{
          marginTop: 12,
          textAlign: 'center',
          padding: '18px 12px',
          border: '1px dashed var(--border-default)',
          borderRadius: 12,
          background: 'var(--bg-elevated)',
        }}>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
            Ringkasan, temuan, dan rencana berikutnya untuk metrik website periode ini
          </p>
        </div>
      ) : null}

      {aiText ? (
        <div
          style={{
            marginTop: 12,
            fontSize: 14,
            lineHeight: 1.7,
            color: 'var(--text-secondary)',
            background: 'var(--bg-elevated)',
            borderRadius: 12,
            padding: '14px 16px',
            border: '1px solid var(--border-subtle)',
          }}
          dangerouslySetInnerHTML={{ __html: analysisToHtml(aiText) }}
        />
      ) : null}
    </div>
  )
}
