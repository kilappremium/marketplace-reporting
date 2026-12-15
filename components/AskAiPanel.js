'use client'
import { useEffect, useRef } from 'react'
import { ChevronDown } from 'lucide-react'
import { analysisToHtml } from '../lib/ai/reportFormat'

function toChatHtml(text) {
  return String(text || '')
    .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
    .replace(/\n/g, '<br/>')
}

function chatCount(messages) {
  return (messages || []).filter((msg) => msg.role === 'user').length
}

export default function AskAiPanel({
  title,
  subtitle = '',
  extra = null,
  extraOpen = false,
  onToggleExtra,
  report = '',
  reportContent = null,
  generateLabel = '',
  children = null,
  reportLoading = false,
  reportError = '',
  onGenerate,
  generateDisabled = false,
  copied = false,
  onCopy,
  chatEnabled = false,
  chatPlaceholder = 'Tanya metrik',
  samples = [],
  chatOpen = false,
  onToggleChat,
  chatMessages = [],
  chatInput = '',
  onChatInput,
  onSendChat,
  onClearChat,
  chatLoading = false,
  className = '',
}) {
  const chatEndRef = useRef(null)
  const answered = chatCount(chatMessages)

  useEffect(() => {
    if (!chatOpen) return
    chatEndRef.current?.scrollIntoView({ block: 'nearest' })
  }, [chatMessages, chatLoading, chatOpen])

  return (
    <section className={`widget-card widget-card-static ask-ai ${className}`.trim()}>
      <header className="ask-ai-head">
        <div className="ask-ai-copy">
          <p className="ask-ai-title">{title}</p>
          {subtitle ? <p className="ask-ai-sub">{subtitle}</p> : null}
        </div>
        <div className="ask-ai-actions">
          {onCopy && report ? (
            <button type="button" className="ask-ai-btn" onClick={onCopy}>
              {copied ? 'Tersalin' : 'Salin'}
            </button>
          ) : null}
          {onToggleExtra ? (
            <button
              type="button"
              className={`ask-ai-btn ask-ai-icon${extraOpen ? ' is-on' : ''}`}
              onClick={onToggleExtra}
              aria-label={extraOpen ? 'Tutup opsi analisis' : 'Buka opsi analisis'}
              aria-expanded={extraOpen}
            >
              <ChevronDown size={16} strokeWidth={1.5} className={`ask-ai-chevron${extraOpen ? ' is-open' : ''}`} />
            </button>
          ) : null}
          {chatEnabled ? (
            <button
              type="button"
              className={`ask-ai-btn ask-ai-btn-ghost${chatOpen ? ' is-on' : ''}`}
              onClick={onToggleChat}
              aria-expanded={chatOpen}
            >
              Tanya
            </button>
          ) : null}
          <button
            type="button"
            className="ask-ai-btn ask-ai-btn-primary"
            onClick={onGenerate}
            disabled={reportLoading || generateDisabled}
          >
            {generateLabel || (reportLoading ? 'Menyusun' : report ? 'Perbarui' : 'Buat analisis')}
          </button>
        </div>
      </header>

      {extra && extraOpen ? <div className="ask-ai-extra">{extra}</div> : null}

      {children}

      {reportError ? <p className="ask-ai-error">{reportError}</p> : null}

      {report && reportContent ? (
        <div className="ask-ai-report ask-ai-markdown">{reportContent}</div>
      ) : report ? (
        <div
          className="ask-ai-report"
          dangerouslySetInnerHTML={{ __html: analysisToHtml(report) }}
        />
      ) : null}

      {chatEnabled && chatOpen ? (
        <div className="ask-ai-chat">
          {answered > 0 ? (
            <div className="ask-ai-chat-bar">
              <span className="ask-ai-chat-meta">{answered} pertanyaan</span>
              {onClearChat ? (
                <button type="button" className="ask-ai-text-btn" onClick={onClearChat}>
                  Hapus
                </button>
              ) : null}
            </div>
          ) : null}

          <div className="ask-ai-thread">
            {chatMessages.length === 0 && samples.length > 0 ? (
              <div className="ask-ai-samples">
                {samples.map((question) => (
                  <button
                    key={question}
                    type="button"
                    className="ask-ai-chip"
                    onClick={() => onSendChat?.(question)}
                  >
                    {question}
                  </button>
                ))}
              </div>
            ) : null}

            {chatMessages.map((msg, index) => (
              <div
                key={`${msg.role}-${index}`}
                className={`ask-ai-bubble${msg.role === 'user' ? ' is-user' : ' is-ai'}${msg.error ? ' is-error' : ''}`}
                dangerouslySetInnerHTML={{
                  __html: msg.role === 'assistant' ? toChatHtml(msg.content) : msg.content,
                }}
              />
            ))}

            {chatLoading ? <p className="ask-ai-pending">Menjawab</p> : null}
            <div ref={chatEndRef} />
          </div>

          <form
            className="ask-ai-form"
            onSubmit={(event) => {
              event.preventDefault()
              onSendChat?.()
            }}
          >
            <input
              value={chatInput}
              onChange={(event) => onChatInput?.(event.target.value)}
              placeholder={chatPlaceholder}
              disabled={chatLoading || generateDisabled}
              aria-label={chatPlaceholder}
            />
            <button type="submit" className="ask-ai-btn ask-ai-btn-primary" disabled={chatLoading || generateDisabled || !String(chatInput || '').trim()}>
              Kirim
            </button>
          </form>
        </div>
      ) : null}
    </section>
  )
}
