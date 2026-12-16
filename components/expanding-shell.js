'use client'

import { useEffect, useId, useRef } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { spring } from '../lib/motion'

export function ExpandingShell({
  open,
  onClose,
  layoutId,
  trigger,
  children,
  className = '',
  panelClassName = '',
  align = 'end',
}) {
  const reduced = useReducedMotion()
  const autoId = useId()
  const id = layoutId || `expand-${autoId}`
  const rootRef = useRef(null)
  const firstRef = useRef(null)

  useEffect(() => {
    if (!open) return undefined
    const onPointer = (event) => {
      if (!rootRef.current?.contains(event.target)) onClose?.()
    }
    const onKey = (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        onClose?.()
      }
    }
    const listen = window.setTimeout(() => {
      document.addEventListener('pointerdown', onPointer)
      document.addEventListener('keydown', onKey)
    }, 0)
    const focus = window.requestAnimationFrame(() => {
      firstRef.current?.focus?.()
    })
    return () => {
      window.clearTimeout(listen)
      window.cancelAnimationFrame(focus)
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open, onClose])

  return (
    <div ref={rootRef} className={`expanding-shell ${className}`.trim()}>
      <AnimatePresence initial={false} mode="popLayout">
        {!open ? (
          <motion.div
            key="trigger"
            layoutId={reduced ? undefined : id}
            className="expanding-trigger"
            style={{ borderRadius: 8 }}
            transition={spring.smooth}
          >
            {trigger}
          </motion.div>
        ) : (
          <motion.div
            key="panel"
            layoutId={reduced ? undefined : id}
            className={`expanding-panel is-${align} ${panelClassName}`.trim()}
            style={{ borderRadius: 16 }}
            transition={spring.smooth}
            role="presentation"
          >
            {typeof children === 'function' ? children(firstRef) : children}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

export function ExpandingItem({ index = 0, children, className = '', ...props }) {
  const reduced = useReducedMotion()
  return (
    <motion.div
      className={className}
      initial={reduced ? false : { opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.08 + index * 0.03, duration: 0.2 }}
      {...props}
    >
      {children}
    </motion.div>
  )
}
