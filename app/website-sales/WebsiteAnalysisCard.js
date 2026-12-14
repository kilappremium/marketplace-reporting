'use client'
import { useEffect, useRef, useState } from 'react'
import AskAiPanel from '../../components/AskAiPanel'
import { reportAnalysisFormat } from '../../lib/ai/reportFormat'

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
        body: JSON.stringify({ prompt, max_tokens: 4096 }),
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
    <AskAiPanel
      title="Analisis website"
      subtitle={subtitle}
      report={aiText}
      reportLoading={aiLoading}
      reportError={aiError}
      onGenerate={generateAI}
      generateDisabled={disabled}
    />
  )
}
