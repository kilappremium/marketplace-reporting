'use client'

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { ease } from '../lib/motion'

const ParticleContext = createContext(null)
const COLORS = ['var(--brand)', 'var(--foreground)', '#EBE4BE']
const MAX_BURSTS = 3

function pointOf(target) {
  if (!target) return null
  if (typeof target.getBoundingClientRect === 'function') {
    const box = target.getBoundingClientRect()
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 }
  }
  if (Number.isFinite(target.x) && Number.isFinite(target.y)) {
    return { x: target.x, y: target.y }
  }
  return null
}

function makeBurst(origin) {
  const count = 12 + Math.floor(Math.random() * 5)
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    x: origin.x,
    y: origin.y,
    particles: Array.from({ length: count }, (_, index) => {
      const angle = Math.random() * Math.PI * 2
      const dist = 24 + Math.random() * 32
      const size = 4 + Math.random() * 2
      return {
        id: index,
        kind: index % 3 === 0 ? 'star' : 'dot',
        color: COLORS[index % COLORS.length],
        size,
        dx: Math.cos(angle) * dist,
        dy: Math.sin(angle) * dist + (18 + Math.random() * 14),
        duration: 0.6 + Math.random() * 0.2,
      }
    }),
  }
}

export function useParticleBurst() {
  return useContext(ParticleContext) || { burst() {} }
}

export function ParticleProvider({ children }) {
  const reduced = useReducedMotion()
  const [mounted, setMounted] = useState(false)
  const [bursts, setBursts] = useState([])
  const timers = useRef(new Map())

  useEffect(() => {
    setMounted(true)
    const timersMap = timers.current
    return () => {
      timersMap.forEach((timer) => window.clearTimeout(timer))
      timersMap.clear()
    }
  }, [])

  const dismiss = useCallback((id) => {
    const timer = timers.current.get(id)
    if (timer) window.clearTimeout(timer)
    timers.current.delete(id)
    setBursts((prev) => prev.filter((item) => item.id !== id))
  }, [])

  const burst = useCallback((target) => {
    if (reduced) return
    const origin = pointOf(target)
    if (!origin || typeof document === 'undefined') return
    const next = makeBurst(origin)
    setBursts((prev) => [...prev, next].slice(-MAX_BURSTS))
    const longest = Math.max(...next.particles.map((item) => item.duration))
    timers.current.set(next.id, window.setTimeout(() => dismiss(next.id), longest * 1000 + 40))
  }, [dismiss, reduced])

  return (
    <ParticleContext.Provider value={{ burst }}>
      {children}
      {mounted ? createPortal(
        <div className="particle-layer" aria-hidden="true">
          <AnimatePresence>
            {bursts.map((item) => (
              <span key={item.id} className="particle-burst">
                {item.particles.map((dot) => (
                  <motion.span
                    key={dot.id}
                    className={`particle is-${dot.kind}`}
                    style={{
                      width: dot.size,
                      height: dot.size,
                      background: dot.color,
                      left: item.x - dot.size / 2,
                      top: item.y - dot.size / 2,
                    }}
                    initial={{ x: 0, y: 0, opacity: 1, scale: 1 }}
                    animate={{ x: dot.dx, y: dot.dy, opacity: 0, scale: 0.4 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: dot.duration, ease: ease.out }}
                  />
                ))}
              </span>
            ))}
          </AnimatePresence>
        </div>,
        document.body,
      ) : null}
    </ParticleContext.Provider>
  )
}
