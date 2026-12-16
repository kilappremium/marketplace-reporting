'use client'

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, animate, useMotionValue, useReducedMotion } from 'motion/react'
import { spring } from '../lib/motion'

const UndoContext = createContext(null)

export function useUndo() {
  return useContext(UndoContext) || { push() {}, undo() {}, dismiss() {}, items: [] }
}

export function UndoProvider({ children }) {
  const [items, setItems] = useState([])
  const itemsRef = useRef(items)
  itemsRef.current = items

  const dismiss = useCallback((id) => {
    setItems((prev) => prev.filter((item) => item.id !== id))
  }, [])

  const undo = useCallback((id) => {
    const list = itemsRef.current
    const target = id
      ? list.find((item) => item.id === id)
      : list[list.length - 1]
    if (!target) return
    setItems((prev) => prev.filter((item) => item.id !== target.id))
    target.restore?.()
  }, [])

  const push = useCallback((entry) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    setItems((prev) => [...prev, { id, label: 'Aksi dibatalkan', ...entry }].slice(-3))
    return id
  }, [])

  useEffect(() => {
    function onKey(event) {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'z' || event.shiftKey) return
      const tag = String(event.target?.tagName || '')
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || event.target?.isContentEditable) return
      if (!itemsRef.current.length) return
      event.preventDefault()
      undo()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [undo])

  return (
    <UndoContext.Provider value={{ push, undo, dismiss, items }}>
      {children}
      <UndoToasts items={items} onUndo={undo} onDismiss={dismiss} />
    </UndoContext.Provider>
  )
}

function UndoToasts({ items, onUndo, onDismiss }) {
  return (
    <div className="undo-toast-stack" aria-live="polite">
      <AnimatePresence initial={false}>
        {items.map((item, index) => (
          <UndoToastCard
            key={item.id}
            item={item}
            depth={items.length - 1 - index}
            onUndo={() => onUndo(item.id)}
            onDismiss={() => onDismiss(item.id)}
          />
        ))}
      </AnimatePresence>
    </div>
  )
}

function UndoToastCard({ item, depth, onUndo, onDismiss }) {
  const reduced = useReducedMotion()
  const progress = useMotionValue(1)
  const controls = useRef(null)
  const dismissRef = useRef(onDismiss)
  dismissRef.current = onDismiss

  useEffect(() => {
    if (reduced) {
      const timer = window.setTimeout(() => dismissRef.current(), 5000)
      return () => window.clearTimeout(timer)
    }
    progress.set(1)
    controls.current = animate(progress, 0, {
      duration: 5,
      ease: 'linear',
      onComplete: () => dismissRef.current(),
    })
    return () => controls.current?.stop()
  }, [item.id, progress, reduced])

  function resume() {
    if (reduced) return
    const from = progress.get()
    controls.current?.stop()
    controls.current = animate(progress, 0, {
      duration: Math.max(0.05, from * 5),
      ease: 'linear',
      onComplete: () => dismissRef.current(),
    })
  }

  return (
    <motion.div
      layout
      className="undo-toast"
      style={{ zIndex: 20 - depth }}
      initial={reduced ? false : { opacity: 0, y: 16, scale: 0.96 }}
      animate={{ opacity: 1, y: depth * 8, scale: 1 - depth * 0.04 }}
      exit={reduced ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.96 }}
      transition={spring.snappy}
      onMouseEnter={() => controls.current?.stop()}
      onMouseLeave={resume}
    >
      <p className="undo-toast-copy">{item.label}</p>
      <button type="button" className="undo-toast-action" onClick={onUndo}>
        Urungkan
      </button>
      <motion.span className="undo-toast-progress" style={{ scaleX: progress }} />
    </motion.div>
  )
}
