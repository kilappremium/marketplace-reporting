'use client'

import { useEffect } from 'react'
import { usePathname } from 'next/navigation'
import { animate, motionValue, useReducedMotion } from 'motion/react'
import { spring } from '../lib/motion'

const DAMP = 0.35
const MAX = 40
const SETTLE_MS = 120
const EDGE = 1

function canScrollX(el) {
  return el.scrollWidth > el.clientWidth + EDGE
}

function canScrollY(el) {
  return el.scrollHeight > el.clientHeight + EDGE
}

function atStart(value) {
  return value <= EDGE
}

function atEnd(value, max) {
  return value >= max - EDGE
}

function pull(current, delta, start, end, enabled) {
  if (!enabled) return { next: 0, used: false }
  const pulling = (start && delta < 0) || (end && delta > 0)
  if (current === 0 && !pulling) return { next: 0, used: false }
  let next = current - delta * DAMP
  if (next > MAX) next = MAX
  if (next < -MAX) next = -MAX
  if (current !== 0 && !pulling && ((current > 0 && next < 0) || (current < 0 && next > 0))) {
    next = 0
  }
  return { next, used: true }
}

export function attachElasticOverscroll(el) {
  if (!el || el.dataset.elastic === '1') return () => {}
  el.dataset.elastic = '1'

  const x = motionValue(0)
  const y = motionValue(0)
  let settleX = null
  let settleY = null
  let wheelTimer = 0
  let lastTouch = null

  function apply() {
    const tx = x.get()
    const ty = y.get()
    el.style.transform = tx || ty ? `translate3d(${tx}px, ${ty}px, 0)` : ''
    el.style.willChange = tx || ty ? 'transform' : ''
  }

  const unsubX = x.on('change', apply)
  const unsubY = y.on('change', apply)

  function stopSettle() {
    settleX?.stop()
    settleY?.stop()
    settleX = null
    settleY = null
  }

  function settle() {
    stopSettle()
    settleX = animate(x, 0, spring.bouncy)
    settleY = animate(y, 0, spring.bouncy)
  }

  function scheduleSettle() {
    window.clearTimeout(wheelTimer)
    wheelTimer = window.setTimeout(settle, SETTLE_MS)
  }

  function rubber(dx, dy) {
    const nextX = pull(
      x.get(),
      dx,
      atStart(el.scrollLeft),
      atEnd(el.scrollLeft, el.scrollWidth - el.clientWidth),
      canScrollX(el),
    )
    const nextY = pull(
      y.get(),
      dy,
      atStart(el.scrollTop),
      atEnd(el.scrollTop, el.scrollHeight - el.clientHeight),
      canScrollY(el),
    )
    if (!nextX.used && !nextY.used) return false
    stopSettle()
    if (nextX.used) x.set(nextX.next)
    if (nextY.used) y.set(nextY.next)
    return true
  }

  function onWheel(event) {
    if (event.ctrlKey) return
    const used = rubber(event.deltaX, event.deltaY)
    if (used) event.preventDefault()
    if (used || x.get() || y.get()) scheduleSettle()
  }

  function onTouchStart(event) {
    const touch = event.touches[0]
    if (!touch) return
    lastTouch = { x: touch.clientX, y: touch.clientY }
    stopSettle()
  }

  function onTouchMove(event) {
    const touch = event.touches[0]
    if (!touch || !lastTouch) return
    const dx = lastTouch.x - touch.clientX
    const dy = lastTouch.y - touch.clientY
    lastTouch = { x: touch.clientX, y: touch.clientY }
    if (rubber(dx, dy)) event.preventDefault()
  }

  function onTouchEnd() {
    lastTouch = null
    settle()
  }

  el.addEventListener('wheel', onWheel, { passive: false })
  el.addEventListener('touchstart', onTouchStart, { passive: true })
  el.addEventListener('touchmove', onTouchMove, { passive: false })
  el.addEventListener('touchend', onTouchEnd)
  el.addEventListener('touchcancel', onTouchEnd)

  return () => {
    window.clearTimeout(wheelTimer)
    stopSettle()
    unsubX()
    unsubY()
    el.removeEventListener('wheel', onWheel)
    el.removeEventListener('touchstart', onTouchStart)
    el.removeEventListener('touchmove', onTouchMove)
    el.removeEventListener('touchend', onTouchEnd)
    el.removeEventListener('touchcancel', onTouchEnd)
    el.style.transform = ''
    el.style.willChange = ''
    delete el.dataset.elastic
  }
}

export function useElasticOverscroll(ref) {
  const reduced = useReducedMotion()
  useEffect(() => {
    if (reduced) return undefined
    return attachElasticOverscroll(ref.current)
  }, [ref, reduced])
}

export function ElasticOverscrollRoot() {
  const pathname = usePathname()
  const reduced = useReducedMotion()

  useEffect(() => {
    if (reduced) return undefined
    const stops = new Map()

    function bind() {
      const nodes = new Set(document.querySelectorAll('.table-scroll, .sidebar-nav'))
      for (const [el, stop] of stops) {
        if (!nodes.has(el) || !el.isConnected) {
          stop()
          stops.delete(el)
        }
      }
      nodes.forEach((el) => {
        if (stops.has(el)) return
        stops.set(el, attachElasticOverscroll(el))
      })
    }

    bind()
    let frame = window.requestAnimationFrame(bind)
    const observer = new MutationObserver(() => {
      window.cancelAnimationFrame(frame)
      frame = window.requestAnimationFrame(bind)
    })
    observer.observe(document.body, { childList: true, subtree: true })
    return () => {
      observer.disconnect()
      window.cancelAnimationFrame(frame)
      stops.forEach((stop) => stop())
    }
  }, [pathname, reduced])

  return null
}
