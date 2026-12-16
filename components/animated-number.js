'use client'

import { useEffect, useLayoutEffect, useRef } from 'react'
import { animate, useMotionValue, useReducedMotion } from 'motion/react'
import { counter, ease } from '../lib/motion'

const SNAP_EVENT = 'kilap:export-snap'

export function snapAnimatedNumbers() {
  if (typeof document === 'undefined') return
  document.documentElement.dataset.exporting = '1'
  window.dispatchEvent(new Event(SNAP_EVENT))
}

export function releaseAnimatedNumbers() {
  if (typeof document === 'undefined') return
  delete document.documentElement.dataset.exporting
}

function parseDisplay(value) {
  if (value == null || value === '') return null
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null
    const fractionDigits = Number.isInteger(value) ? 0 : 2
    return {
      prefix: '',
      number: value,
      suffix: '',
      fractionDigits,
      exact: value.toLocaleString('id-ID', {
        minimumFractionDigits: fractionDigits,
        maximumFractionDigits: fractionDigits,
      }),
    }
  }
  const text = String(value).trim()
  if (!text || text === '—' || text === '-') return null
  const match = text.match(/^(.*?)(-?\d{1,3}(?:\.\d{3})*(?:,\d+)?|-?\d+(?:,\d+)?)(.*)$/)
  if (!match) return { exact: text }
  const prefix = match[1]
  const numStr = match[2]
  const suffix = match[3]
  const fractionDigits = numStr.includes(',') ? numStr.split(',')[1].length : 0
  const number = Number(numStr.replace(/\./g, '').replace(',', '.'))
  if (!Number.isFinite(number)) return { exact: text }
  return { prefix, number, suffix, fractionDigits, exact: text }
}

function formatPart(n, fractionDigits) {
  return n.toLocaleString('id-ID', {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  })
}

function compose(parsed, n) {
  if (!parsed || parsed.number == null) return parsed?.exact || ''
  return `${parsed.prefix}${formatPart(n, parsed.fractionDigits)}${parsed.suffix}`
}

function shouldSnap() {
  if (typeof document === 'undefined') return true
  if (document.documentElement.dataset.exporting === '1') return true
  return false
}

export function AnimatedNumber({
  value,
  className = '',
  delay = 0,
  live = true,
}) {
  const reduced = useReducedMotion()
  const motionValue = useMotionValue(0)
  const seen = useRef(false)
  const textRef = useRef(null)
  const liveRef = useRef(null)
  const parsedRef = useRef(null)
  const parsed = parseDisplay(value)
  const exact = parsed?.exact ?? (value == null ? '' : String(value))
  const ch = Math.max(exact.length, 1)

  useLayoutEffect(() => {
    parsedRef.current = parsed
    const el = textRef.current
    if (!el) return undefined

    if (!parsed || parsed.number == null) {
      el.textContent = exact
      if (liveRef.current) liveRef.current.textContent = exact
      return undefined
    }

    if (reduced || shouldSnap()) {
      motionValue.set(parsed.number)
      el.textContent = parsed.exact
      if (liveRef.current) liveRef.current.textContent = parsed.exact
      seen.current = true
      return undefined
    }

    const isFirst = !seen.current
    const from = isFirst ? 0 : motionValue.get()
    seen.current = true
    motionValue.set(from)
    el.textContent = compose(parsed, from)
    const duration = isFirst ? counter.first : counter.next
    const controls = animate(motionValue, parsed.number, {
      duration,
      delay,
      ease: ease.out,
      onUpdate: (latest) => {
        if (textRef.current) textRef.current.textContent = compose(parsed, latest)
      },
      onComplete: () => {
        if (textRef.current) textRef.current.textContent = parsed.exact
        if (liveRef.current) liveRef.current.textContent = parsed.exact
      },
    })
    return () => controls.stop()
  }, [delay, exact, motionValue, reduced, value])

  useEffect(() => {
    function snap() {
      const current = parsedRef.current
      const el = textRef.current
      if (!el) return
      if (current?.number != null) motionValue.set(current.number)
      el.textContent = current?.exact ?? exact
      if (liveRef.current) liveRef.current.textContent = current?.exact ?? exact
    }
    window.addEventListener('beforeprint', snap)
    window.addEventListener(SNAP_EVENT, snap)
    return () => {
      window.removeEventListener('beforeprint', snap)
      window.removeEventListener(SNAP_EVENT, snap)
    }
  }, [exact, motionValue])

  return (
    <span className={`animated-number ${className}`.trim()}>
      <span
        ref={textRef}
        className="kpi-number"
        style={{ minWidth: `${ch}ch` }}
        aria-hidden={live ? 'true' : undefined}
      >
        {exact}
      </span>
      {live ? (
        <span ref={liveRef} className="sr-only" aria-live="polite">
          {exact}
        </span>
      ) : null}
    </span>
  )
}
