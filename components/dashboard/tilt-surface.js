'use client'

import { useCallback, useRef } from 'react'

const FINE = '(hover: hover) and (pointer: fine)'
const REDUCE = '(prefers-reduced-motion: reduce)'

function canTilt() {
  if (typeof window === 'undefined') return false
  return window.matchMedia(FINE).matches && !window.matchMedia(REDUCE).matches
}

export function useTiltHandlers() {
  const ref = useRef(null)

  const reset = useCallback(() => {
    const el = ref.current
    if (!el) return
    el.style.setProperty('--tilt-x', '0')
    el.style.setProperty('--tilt-y', '0')
    el.style.willChange = 'auto'
  }, [])

  const onPointerEnter = useCallback((event) => {
    if (event.pointerType === 'touch' || !canTilt()) return
    if (ref.current) ref.current.style.willChange = 'transform'
  }, [])

  const onPointerMove = useCallback((event) => {
    const el = ref.current
    if (!el || event.pointerType === 'touch' || !canTilt()) return
    const box = el.getBoundingClientRect()
    if (!box.width || !box.height) return
    const px = (event.clientX - box.left) / box.width
    const py = (event.clientY - box.top) / box.height
    el.style.setProperty('--tilt-x', ((0.5 - py) * 7).toFixed(2))
    el.style.setProperty('--tilt-y', ((px - 0.5) * 9).toFixed(2))
  }, [])

  const onPointerLeave = useCallback(() => {
    reset()
  }, [reset])

  return {
    ref,
    onPointerEnter,
    onPointerMove,
    onPointerLeave,
    onPointerCancel: onPointerLeave,
  }
}

export function TiltGrid({ className = '', children, style }) {
  return (
    <div className={`tilt-grid ${className}`.trim()} style={style}>
      {children}
    </div>
  )
}
