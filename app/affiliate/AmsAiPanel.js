'use client'
import { useEffect, useRef, useState } from 'react'
import { ChevronDown, MessageCircle } from 'lucide-react'
import { analysisToHtml } from '../../lib/ai/reportFormat'

function toChatHtml(text) {
  return String(text || '')
    .replace(/\*\*(.*?)\*\*/g, '<strong style="color:var(--text-primary)">$1</strong>')
    .replace(/\n/g, '<br/>')
}

export default function AmsAiPanel({
  title = 'Analisis affiliate AMS',
  subtitle = '',
  emptyHint = 'ringkasan performa affiliate, temuan, dan rekomendasi',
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
  const chatEndRef = useRef(null)

  useEffect(() => {
    setAiText('')
    setAiError('')
    setChatMessages([])
    setChatInput('')
  }, [contextKey])

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [chatMessages, chatLoading, chatOpen])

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
        body: JSON.stringify({ prompt, max_tokens: 2800 }),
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
    <div style={{ marginTop: 16 }}>
      <div className="glass-box" style={{
        padding: 20,
        marginBottom: 16,
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div>
              <p style={{ margin: 0, fontWeight: 600, fontSize: 14, color: 'var(--text-primary)' }}>{title}</p>
              <p style={{ margin: 0, fontSize: 11, color: 'var(--text-muted)' }}>{subtitle}</p>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {aiText && (
              <button type="button" onClick={copyReport}
                style={{
                  padding: '8px 14px', borderRadius: 8, fontSize: 13, fontWeight: 600,
                  cursor: 'pointer', border: '1px solid var(--border-default)', background: 'var(--bg-surface)', color: 'var(--text-secondary)',
                }}>
                {copied ? 'Tersalin' : 'Salin laporan'}
              </button>
            )}
            <button type="button" onClick={generateAI} disabled={aiLoading || disabled}
              style={{
                padding: '8px 18px', borderRadius: 8, fontSize: 13, fontWeight: 600,
                cursor: aiLoading || disabled ? 'default' : 'pointer', border: 'none',
                background: aiLoading || disabled ? 'var(--bg-elevated)' : 'var(--accent-gradient)',
                color: aiLoading || disabled ? 'var(--text-muted)' : 'var(--primary-foreground)',
                display: 'flex', alignItems: 'center', gap: 6,
              }}>
              {aiLoading ? (
                <>
                  <span style={{
                    width: 14, height: 14, borderRadius: '50%',
                    border: '2px solid var(--border-default)', borderTop: '2px solid var(--accent-primary)',
                    animation: 'spin 1s linear infinite', display: 'inline-block',
                  }} />
                  Menyusun
                </>
              ) : (
                <>{aiText ? 'Perbarui analisis' : 'Buat analisis'}</>
              )}
            </button>
          </div>
        </div>

        {aiError && <p style={{ color: 'var(--status-negative)', fontSize: 13, margin: '0 0 10px' }}>{aiError}</p>}

        {!aiText && !aiLoading && (
          <div style={{ textAlign: 'center', padding: '28px 0', border: '1px dashed var(--border-default)', borderRadius: 10, background: 'var(--bg-elevated)' }}>
            <p style={{ fontSize: 14, color: 'var(--text-muted)', margin: '0 0 4px' }}>Buat analisis untuk ringkasan metrik yang tampil</p>
            <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: 0 }}>{emptyHint}</p>
          </div>
        )}

        {aiText && (
          <div
            style={{ fontSize: 14, lineHeight: 1.7, color: 'var(--text-secondary)', background: 'var(--bg-elevated)', borderRadius: 10, padding: '16px 20px', border: '1px solid var(--border-subtle)' }}
            dangerouslySetInnerHTML={{ __html: analysisToHtml(aiText) }}
          />
        )}
      </div>

      <div className="glass-box" style={{
        marginBottom: 8,
        overflow: 'hidden',
      }}>
        <div
          onClick={() => setChatOpen((open) => !open)}
          style={{
            display: 'flex', justifyContent: 'space-between', alignItems: 'center',
            padding: '16px 20px', cursor: 'pointer', userSelect: 'none',
            background: chatOpen ? 'var(--bg-elevated)' : 'transparent',
            borderBottom: chatOpen ? '1px solid var(--border-subtle)' : 'none',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ color: 'var(--text-muted)', display: 'inline-flex' }}><MessageCircle /></span>
            <div>
              <p style={{ margin: 0, fontWeight: 600, fontSize: 14, color: 'var(--text-primary)' }}>Tanya data affiliate</p>
              <p style={{ margin: 0, fontSize: 11, color: 'var(--text-muted)' }}>
                {chatMessages.length > 0
                  ? `${Math.floor(chatMessages.length / 2)} pertanyaan dijawab`
                  : 'Berdasarkan metrik yang tampil'}
              </p>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {chatMessages.length > 0 && (
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); setChatMessages([]); setChatInput('') }}
                style={{ fontSize: 11, padding: '3px 10px', borderRadius: 6, border: '1px solid var(--border-default)', background: 'var(--bg-surface)', color: 'var(--text-secondary)', cursor: 'pointer' }}
              >
                Hapus percakapan
              </button>
            )}
            <ChevronDown size={18} strokeWidth={2.2} style={{ color: 'var(--text-secondary)', transform: chatOpen ? 'rotate(180deg)' : 'rotate(0deg)' }} />
          </div>
        </div>

        {chatOpen && (
          <div>
            <div style={{ maxHeight: 360, overflowY: 'auto', padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: 12 }}>
              {chatMessages.length === 0 && (
                <div style={{ textAlign: 'center', padding: '16px 0' }}>
                  <p style={{ fontSize: 13, color: 'var(--text-muted)', margin: '0 0 12px' }}>Contoh pertanyaan:</p>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
                    {sampleQuestions.map((q) => (
                      <button key={q} type="button" onClick={() => sendChat(q)}
                        style={{ fontSize: 12, padding: '6px 14px', borderRadius: 10, border: '1px solid var(--border-default)', background: 'var(--bg-elevated)', color: 'var(--text-secondary)', cursor: 'pointer' }}>
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {chatMessages.map((msg, i) => (
                <div key={`${msg.role}-${i}`} style={{ display: 'flex', justifyContent: msg.role === 'user' ? 'flex-end' : 'flex-start' }}>
                  <div
                    style={{
                      maxWidth: '75%', padding: '10px 14px',
                      borderRadius: msg.role === 'user' ? '12px 12px 2px 12px' : '12px 12px 12px 2px',
                      background: msg.role === 'user' ? 'var(--accent-gradient)' : msg.error ? 'var(--status-negative-bg)' : 'var(--bg-elevated)',
                      color: msg.role === 'user' ? 'var(--primary-foreground)' : msg.error ? 'var(--status-negative)' : 'var(--text-secondary)',
                      fontSize: 13, lineHeight: 1.6,
                      border: msg.role === 'user' ? 'none' : '1px solid var(--border-subtle)',
                    }}
                    dangerouslySetInnerHTML={{ __html: msg.role === 'assistant' ? toChatHtml(msg.content) : msg.content }}
                  />
                </div>
              ))}

              {chatLoading && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <div style={{ padding: '10px 14px', borderRadius: '12px 12px 12px 2px', background: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)', fontSize: 12, color: 'var(--text-muted)' }}>
                    Menjawab...
                  </div>
                </div>
              )}
              <div ref={chatEndRef} />
            </div>

            <form
              onSubmit={(e) => { e.preventDefault(); sendChat() }}
              style={{ display: 'flex', gap: 8, padding: '12px 16px', borderTop: '1px solid var(--border-subtle)' }}
            >
              <input
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Tanya metrik affiliate"
                disabled={chatLoading || disabled}
                style={{
                  flex: 1, border: '1px solid var(--border-default)', borderRadius: 8, background: 'var(--bg-elevated)', color: 'var(--text-primary)',
                  padding: '9px 12px', fontSize: 13, outline: 'none',
                }}
              />
              <button type="submit" disabled={chatLoading || disabled || !chatInput.trim()}
                style={{
                  border: 'none', borderRadius: 8, padding: '9px 16px', fontSize: 13, fontWeight: 600,
                  background: 'var(--accent-gradient)', color: 'var(--primary-foreground)',
                  cursor: chatLoading ? 'default' : 'pointer',
                }}>
                Kirim
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  )
}
