'use client'
import { useEffect, useRef, useState } from 'react'

function toHtml(text) {
  return String(text || '')
    .replace(/\*\*(.*?)\*\*/g, '<strong style="color:#FF6B35">$1</strong>')
    .replace(/\n\n/g, '</p><p style="margin:0 0 10px">')
    .replace(/\n/g, '<br/>')
    .replace(/^/, '<p style="margin:0 0 10px">')
    .replace(/$/, '</p>')
}

function toChatHtml(text) {
  return String(text || '')
    .replace(/\*\*(.*?)\*\*/g, '<strong style="color:#FF6B35">$1</strong>')
    .replace(/\n/g, '<br/>')
}

export default function AmsAiPanel({
  title = 'Ringkasan AI — Affiliate AMS',
  subtitle = '',
  emptyHint = 'ringkasan performa affiliate, temuan penting, dan rekomendasi dari AI',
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
        body: JSON.stringify({ prompt }),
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
      <div style={{
        background: '#fff',
        border: '1px solid #FFE0CC',
        borderRadius: 12,
        padding: 20,
        marginBottom: 16,
        boxShadow: '0 2px 8px rgba(255,100,0,0.06)',
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{
              width: 32, height: 32, borderRadius: 8,
              background: 'linear-gradient(135deg,#FF6B35,#FF8C00)',
              display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16,
            }}>✦</div>
            <div>
              <p style={{ margin: 0, fontWeight: 700, fontSize: 14, color: '#1A1A1A' }}>{title}</p>
              <p style={{ margin: 0, fontSize: 11, color: '#999' }}>{subtitle}</p>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {aiText && (
              <button type="button" onClick={copyReport}
                style={{
                  padding: '8px 14px', borderRadius: 8, fontSize: 13, fontWeight: 600,
                  cursor: 'pointer', border: '1px solid #FFD4B8', background: '#fff', color: '#EE4D2D',
                }}>
                {copied ? 'Tersalin' : 'Salin laporan'}
              </button>
            )}
            <button type="button" onClick={generateAI} disabled={aiLoading || disabled}
              style={{
                padding: '8px 18px', borderRadius: 8, fontSize: 13, fontWeight: 600,
                cursor: aiLoading || disabled ? 'default' : 'pointer', border: 'none',
                background: aiLoading || disabled ? '#FFE0CC' : 'linear-gradient(135deg,#FF6B35,#FF8C00)',
                color: aiLoading || disabled ? '#FFB899' : '#fff',
                display: 'flex', alignItems: 'center', gap: 6,
              }}>
              {aiLoading ? (
                <>
                  <span style={{
                    width: 14, height: 14, borderRadius: '50%',
                    border: '2px solid #FFB899', borderTop: '2px solid #FF6B35',
                    animation: 'spin 1s linear infinite', display: 'inline-block',
                  }} />
                  Menganalisis...
                </>
              ) : (
                <>✦ {aiText ? 'Perbarui' : 'Generate'} Analisis</>
              )}
            </button>
          </div>
        </div>

        {aiError && <p style={{ color: '#DC2626', fontSize: 13, margin: '0 0 10px' }}>{aiError}</p>}

        {!aiText && !aiLoading && (
          <div style={{ textAlign: 'center', padding: '28px 0', border: '1px dashed #FFD4B8', borderRadius: 10, background: '#FFF8F5' }}>
            <p style={{ fontSize: 28, margin: '0 0 8px' }}>✦</p>
            <p style={{ fontSize: 14, color: '#999', margin: '0 0 4px' }}>Klik &quot;Generate Analisis&quot; untuk mendapatkan</p>
            <p style={{ fontSize: 13, color: '#FFB899', margin: 0 }}>{emptyHint}</p>
          </div>
        )}

        {aiText && (
          <div
            style={{ fontSize: 14, lineHeight: 1.7, color: '#374151', background: '#FFF8F5', borderRadius: 10, padding: '16px 20px', border: '1px solid #FFE0CC' }}
            dangerouslySetInnerHTML={{ __html: toHtml(aiText) }}
          />
        )}
      </div>

      <div style={{
        background: '#fff',
        border: '1px solid #FFE0CC',
        borderRadius: 12,
        marginBottom: 8,
        boxShadow: '0 2px 8px rgba(255,100,0,0.06)',
        overflow: 'hidden',
      }}>
        <div
          onClick={() => setChatOpen((open) => !open)}
          style={{
            display: 'flex', justifyContent: 'space-between', alignItems: 'center',
            padding: '16px 20px', cursor: 'pointer', userSelect: 'none',
            background: chatOpen ? '#FFF8F5' : '#fff',
            borderBottom: chatOpen ? '1px solid #FFE0CC' : 'none',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{
              width: 32, height: 32, borderRadius: 8,
              background: 'linear-gradient(135deg,#FF6B35,#FF8C00)',
              display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16,
            }}>💬</div>
            <div>
              <p style={{ margin: 0, fontWeight: 700, fontSize: 14, color: '#1A1A1A' }}>Tanya AI tentang data Affiliate</p>
              <p style={{ margin: 0, fontSize: 11, color: '#999' }}>
                {chatMessages.length > 0
                  ? `${Math.floor(chatMessages.length / 2)} pertanyaan dijawab`
                  : 'Klik untuk mulai tanya jawab berdasarkan metrik yang tampil'}
              </p>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {chatMessages.length > 0 && (
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); setChatMessages([]); setChatInput('') }}
                style={{ fontSize: 11, padding: '3px 10px', borderRadius: 6, border: '1px solid #FFD4B8', background: '#fff', color: '#FF6B35', cursor: 'pointer' }}
              >
                Reset chat
              </button>
            )}
            <span style={{
              fontSize: 18, color: '#FF6B35', fontWeight: 300,
              display: 'inline-block', transform: chatOpen ? 'rotate(180deg)' : 'rotate(0deg)',
            }}>⌄</span>
          </div>
        </div>

        {chatOpen && (
          <div>
            <div style={{ maxHeight: 360, overflowY: 'auto', padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: 12 }}>
              {chatMessages.length === 0 && (
                <div style={{ textAlign: 'center', padding: '16px 0' }}>
                  <p style={{ fontSize: 13, color: '#999', margin: '0 0 12px' }}>Contoh pertanyaan:</p>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
                    {sampleQuestions.map((q) => (
                      <button key={q} type="button" onClick={() => sendChat(q)}
                        style={{ fontSize: 12, padding: '6px 14px', borderRadius: 20, border: '1px solid #FFD4B8', background: '#FFF8F5', color: '#FF6B35', cursor: 'pointer' }}>
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {chatMessages.map((msg, i) => (
                <div key={`${msg.role}-${i}`} style={{ display: 'flex', justifyContent: msg.role === 'user' ? 'flex-end' : 'flex-start' }}>
                  {msg.role === 'assistant' && (
                    <div style={{
                      width: 28, height: 28, borderRadius: 6,
                      background: 'linear-gradient(135deg,#FF6B35,#FF8C00)',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      fontSize: 13, marginRight: 8, flexShrink: 0, alignSelf: 'flex-end',
                    }}>✦</div>
                  )}
                  <div
                    style={{
                      maxWidth: '75%', padding: '10px 14px',
                      borderRadius: msg.role === 'user' ? '12px 12px 2px 12px' : '12px 12px 12px 2px',
                      background: msg.role === 'user' ? 'linear-gradient(135deg,#FF6B35,#FF8C00)' : msg.error ? '#FEF2F2' : '#FFF8F5',
                      color: msg.role === 'user' ? '#fff' : msg.error ? '#991B1B' : '#374151',
                      fontSize: 13, lineHeight: 1.6,
                      border: msg.role === 'user' ? 'none' : '1px solid #FFE0CC',
                    }}
                    dangerouslySetInnerHTML={{ __html: msg.role === 'assistant' ? toChatHtml(msg.content) : msg.content }}
                  />
                </div>
              ))}

              {chatLoading && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <div style={{
                    width: 28, height: 28, borderRadius: 6,
                    background: 'linear-gradient(135deg,#FF6B35,#FF8C00)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13,
                  }}>✦</div>
                  <div style={{ padding: '10px 14px', borderRadius: '12px 12px 12px 2px', background: '#FFF8F5', border: '1px solid #FFE0CC', fontSize: 12, color: '#9CA3AF' }}>
                    Menjawab...
                  </div>
                </div>
              )}
              <div ref={chatEndRef} />
            </div>

            <form
              onSubmit={(e) => { e.preventDefault(); sendChat() }}
              style={{ display: 'flex', gap: 8, padding: '12px 16px', borderTop: '1px solid #FFE0CC' }}
            >
              <input
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Tanya tentang metrik affiliate yang sedang tampil..."
                disabled={chatLoading || disabled}
                style={{
                  flex: 1, border: '1px solid #FFD4B8', borderRadius: 8,
                  padding: '9px 12px', fontSize: 13, outline: 'none',
                }}
              />
              <button type="submit" disabled={chatLoading || disabled || !chatInput.trim()}
                style={{
                  border: 'none', borderRadius: 8, padding: '9px 16px', fontSize: 13, fontWeight: 600,
                  background: 'linear-gradient(135deg,#FF6B35,#FF8C00)', color: '#fff',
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
