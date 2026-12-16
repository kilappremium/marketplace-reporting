'use client'

import { useLayoutEffect, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { spring } from '../lib/motion'

export function useRankHighlight(ids) {
  const prev = useRef([])
  const [up, setUp] = useState(() => new Set())
  const key = Array.isArray(ids) ? ids.join('\0') : ''

  useLayoutEffect(() => {
    const list = key ? key.split('\0') : []
    const risen = new Set()
    list.forEach((id, index) => {
      const old = prev.current.indexOf(id)
      if (old > index) risen.add(id)
    })
    prev.current = list
    if (!risen.size) return undefined
    setUp(risen)
    const timer = setTimeout(() => setUp(new Set()), 800)
    return () => clearTimeout(timer)
  }, [key])

  return up
}

export function MotionRow({
  id,
  as = 'tr',
  className = '',
  risen = false,
  animateLayout = true,
  children,
  ...props
}) {
  const reduced = useReducedMotion()
  const Comp = as === 'div' ? motion.div : motion.tr
  const layout = !reduced && animateLayout
  return (
    <Comp
      layout={layout || undefined}
      layoutDependency={id}
      className={`${className}${risen ? ' is-rank-up' : ''}`.trim()}
      initial={reduced ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={reduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
      transition={layout ? spring.smooth : { duration: 0.2 }}
      {...props}
    >
      {children}
    </Comp>
  )
}
