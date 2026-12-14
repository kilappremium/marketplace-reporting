'use client'
import { useEffect, useState } from 'react'
import AskAiPanel from '../../components/AskAiPanel'

export default function AmsAiPanel({
  title = 'Analisis affiliate',
  subtitle = '',
  sampleQuestions = [],
  buildPrompt,
  contextKey = '',
  disabled = false,
}) {
  const [aiLoading, setAiLoading] = useState(false)
  const [aiText, setAiText] = useState('')
  const [aiError, setAiError] = useState('')
  const [chatOpen, setChatOpen] = useState(false)
  const [chatInput, setChatInput] = useState('')
  const [chatMessages, setChatMessages] = useState([])
  const [chatLoading, setChatLoading] = useState(false)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    setAiText('')
    setAiError('')
    setChatMessages([])
    setChatInput('')
  }, [contextKey])

  async function generateAI() {
    if (disabled || aiLoading) return
    const prompt = buildPrompt?.('report')
    if (!prompt) {
      setAiError('Data metrik belum siap. Tunggu data AMS tampil, lalu generate lagi.')
      return
    }
    setAiLoading(true)
    setAiText('')
    setAiError('')
    try {
      const res = await fetch('/api/ai-analysis', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt, max_tokens: 4096 }),
      })
      const json = await res.json()
      if (json.error) throw new Error(json.error)
      setAiText(json.text)
    } catch (err) {
      setAiError(err.message || 'Gagal memuat analisis AI. Coba lagi.')
    }
    setAiLoading(false)
  }

  async function sendChat(preset) {
    const msg = String(preset || chatInput).trim()
    if (!msg || chatLoading || disabled) return
    const userMsg = { role: 'user', content: msg }
    const newMessages = [...chatMessages, userMsg]
    setChatMessages(newMessages)
    setChatInput('')
    setChatLoading(true)
    setChatOpen(true)
    try {
      const konteks = buildPrompt?.('chat')
      const historyText = [
        `System: ${konteks}`,
        ...newMessages.map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`),
      ].join('\n\n')
      const res = await fetch('/api/ai-analysis', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: historyText }),
      })
      const json = await res.json()
      if (json.error) throw new Error(json.error)
      setChatMessages((prev) => [...prev, { role: 'assistant', content: json.text }])
    } catch (err) {
      setChatMessages((prev) => [
        ...prev,
        { role: 'assistant', content: err.message || 'Maaf, terjadi kesalahan. Silakan coba lagi.', error: true },
      ])
    }
    setChatLoading(false)
  }

  async function copyReport() {
    if (!aiText) return
    try {
      await navigator.clipboard.writeText(aiText)
      setCopied(true)
      setTimeout(() => setCopied(false), 1600)
    } catch {
      setAiError('Tidak bisa menyalin laporan. Salin manual dari teks di atas.')
    }
  }

  return (
    <AskAiPanel
      title={title}
      subtitle={subtitle}
      report={aiText}
      reportLoading={aiLoading}
      reportError={aiError}
      onGenerate={generateAI}
      generateDisabled={disabled}
      copied={copied}
      onCopy={copyReport}
      chatEnabled
      chatPlaceholder="Tanya metrik"
      samples={sampleQuestions}
      chatOpen={chatOpen}
      onToggleChat={() => setChatOpen((open) => !open)}
      chatMessages={chatMessages}
      chatInput={chatInput}
      onChatInput={setChatInput}
      onSendChat={sendChat}
      onClearChat={() => { setChatMessages([]); setChatInput('') }}
      chatLoading={chatLoading}
    />
  )
}
