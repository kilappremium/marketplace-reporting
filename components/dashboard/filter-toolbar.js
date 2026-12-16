'use client'

import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { X } from 'lucide-react'
import { TabGroup, FilterPill, PRESSABLE_CLASS } from '../motion-ui'
import { spring } from '../../lib/motion'

export { FilterPill }

export function FilterToolbar({ children, className = '', stacked = false }) {
  return (
    <div className={`filter-toolbar${stacked ? ' is-stacked' : ''} ${className}`.trim()}>
      {children}
    </div>
  )
}

export function FilterToolbarRow({ children, className = '' }) {
  return (
    <div className={`filter-toolbar-row ${className}`.trim()}>
      {children}
    </div>
  )
}

export function FilterCluster({ label, children, className = '' }) {
  return (
    <div className={`filter-cluster ${className}`.trim()}>
      {label ? <span className="filter-cluster-label">{label}</span> : null}
      <div className="filter-cluster-body">{children}</div>
    </div>
  )
}

export function FilterSegGroup({ id, label, children, className = '' }) {
  return (
    <TabGroup id={id}>
      <div className={`filter-seg-group ${className}`.trim()} role="group" aria-label={label}>
        {children}
      </div>
    </TabGroup>
  )
}

export function ChannelSegment({ children, label = 'Channel', group = 'channel' }) {
  return (
    <TabGroup id={group}>
      <div className="channel-seg" role="group" aria-label={label}>
        {children}
      </div>
    </TabGroup>
  )
}

export function FilterChipBar({ children }) {
  return (
    <div className="filter-chip-bar">
      <AnimatePresence initial={false} mode="popLayout">
        {children}
      </AnimatePresence>
    </div>
  )
}

export function FilterChip({ id, label, onRemove }) {
  const reduced = useReducedMotion()
  return (
    <motion.span
      layout={!reduced}
      className="filter-chip"
      initial={reduced ? false : { opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
      transition={spring.snappy}
    >
      <span className="filter-chip-label">{label}</span>
      <button
        type="button"
        className={`filter-chip-x ${PRESSABLE_CLASS}`}
        aria-label={`Hapus filter ${label}`}
        onClick={onRemove}
      >
        <X size={12} strokeWidth={2.2} />
      </button>
    </motion.span>
  )
}

export function FilterInlineField({ id, label, children }) {
  return (
    <div className="filter-inline-field">
      {label ? (
        <label htmlFor={id} className="filter-date-prefix">{label}</label>
      ) : null}
      {children}
    </div>
  )
}
