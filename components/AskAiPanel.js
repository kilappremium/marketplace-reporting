'use client'
import { useEffect, useRef, useState } from 'react'
import { motion } from 'motion/react'
import { Check, ChevronDown, Copy, Loader2, Sparkles } from 'lucide-react'
import { analysisToHtml } from '../lib/ai/reportFormat'
import { pressProps, spring } from '../lib/motion'
import { MorphIcon, PRESSABLE_CLASS } from './motion-ui'
import { useParticleBurst } from './particle-burst'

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
  hideGenerate = false,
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
  const generateRef = useRef(null)
  const prevLoading = useRef(false)
  const successTimer = useRef(null)
  const [succeeded, setSucceeded] = useState(false)
  const { burst } = useParticleBurst()
  const answered = chatCount(chatMessages)
  const generateBusy = reportLoading || generateDisabled

  useEffect(() => {
    if (!chatOpen) return
    chatEndRef.current?.scrollIntoView({ block: 'nearest' })
  }, [chatMessages, chatLoading, chatOpen])

  useEffect(() => {
    if (!prevLoading.current && reportLoading) burst(generateRef.current)
    if (prevLoading.current && !reportLoading && !reportError && report) {
      setSucceeded(true)
      clearTimeout(successTimer.current)
      successTimer.current = setTimeout(() => setSucceeded(false), 1500)
    }
    if (reportLoading) setSucceeded(false)
    prevLoading.current = reportLoading
    return () => clearTimeout(successTimer.current)
  }, [burst, reportLoading, reportError, report])

  const generateIcon = reportLoading ? Loader2 : succeeded ? Check : Sparkles
  const generateIconKey = reportLoading ? 'spin' : succeeded ? 'ok' : 'idle'
  const generateText = generateLabel || (reportLoading ? 'Mengantre…' : succeeded ? 'Selesai' : report ? 'Perbarui' : 'Buat analisis')

  return (
    <section className={`widget-card widget-card-static ask-ai ${className}`.trim()}>
      <header className="ask-ai-head">
        <div className="ask-ai-copy">
          <p className="ask-ai-title text-panel-title">{title}</p>
          {subtitle ? <p className="ask-ai-sub">{subtitle}</p> : null}
        </div>
        <div className="ask-ai-actions">
          {onCopy && report ? (
            <motion.button type="button" className={`ask-ai-btn ${PRESSABLE_CLASS}`} onClick={onCopy} {...pressProps('button')}>
              <MorphIcon icon={copied ? Check : Copy} iconKey={copied ? 'copied' : 'copy'} size={14} />
              {copied ? 'Tersalin' : 'Salin'}
            </motion.button>
          ) : null}
          {onToggleExtra ? (
            <motion.button
              type="button"
              className={`ask-ai-btn ask-ai-icon ${PRESSABLE_CLASS}${extraOpen ? ' is-on' : ''}`}
              onClick={onToggleExtra}
              aria-label={extraOpen ? 'Tutup opsi analisis' : 'Buka opsi analisis'}
              aria-expanded={extraOpen}
              {...pressProps('icon')}
            >
              <motion.span
                className="ask-ai-chevron"
                animate={{ rotate: extraOpen ? 180 : 0 }}
                transition={spring.snappy}
              >
                <ChevronDown size={16} strokeWidth={1.5} />
              </motion.span>
            </motion.button>
          ) : null}
          {chatEnabled && !hideGenerate ? (
            <motion.button
              type="button"
              className={`ask-ai-btn ask-ai-btn-tonal ${PRESSABLE_CLASS}${chatOpen ? ' is-on' : ''}`}
              onClick={onToggleChat}
              aria-expanded={chatOpen}
              {...pressProps('button')}
            >
              <Sparkles size={14} strokeWidth={2} />
              Tanya
            </motion.button>
          ) : null}
          {hideGenerate ? null : (
            <motion.button
              ref={generateRef}
              type="button"
              layout
              className={`ask-ai-btn ask-ai-btn-primary ${PRESSABLE_CLASS}`}
              onClick={onGenerate}
              disabled={generateBusy}
              whileTap={generateBusy ? undefined : { scale: 0.97, transition: spring.snappy }}
              transition={{ layout: spring.smooth, default: spring.bouncy }}
            >
              <MorphIcon
                icon={generateIcon}
                iconKey={generateIconKey}
                size={14}
                spin={reportLoading}
              />
              {generateText}
            </motion.button>
          )}
        </div>
      </header>

      {extra && extraOpen ? <div className="ask-ai-extra">{extra}</div> : null}

      {children}

      {reportError ? <p className="ask-ai-error">{reportError}</p> : null}

      {reportLoading && !report ? (
        <div className="ask-ai-report" role="status" aria-live="polite" aria-label="Menyusun analisis">
          <span className="skel skel-line" />
          <span className="skel skel-line" />
          <span className="skel skel-line short" />
        </div>
      ) : report && reportContent ? (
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
