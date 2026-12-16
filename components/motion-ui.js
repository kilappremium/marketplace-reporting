'use client'

import { createContext, useContext, useEffect, useRef } from 'react'
import { AnimatePresence, LayoutGroup, motion } from 'motion/react'
import { cn } from '../lib/utils'
import { pressProps, spring } from '../lib/motion'

export const PRESSABLE_CLASS = 'pressable'

const TabGroupContext = createContext(null)

export function useTabGroup() {
  return useContext(TabGroupContext)
}

export function TabGroup({ id, children }) {
  return (
    <TabGroupContext.Provider value={id}>
      <LayoutGroup id={id}>{children}</LayoutGroup>
    </TabGroupContext.Provider>
  )
}

export function MorphIcon({
  icon: Icon,
  iconKey,
  size = 14,
  strokeWidth = 2,
  className,
  spin = false,
}) {
  return (
    <span
      className={cn('morph-icon', className)}
      style={{ width: size, height: size }}
    >
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={iconKey || Icon?.displayName || Icon?.name || 'icon'}
          className={spin ? 'morph-icon-spin' : undefined}
          initial={{ scale: 0.5, rotate: 90, opacity: 0, filter: 'blur(2px)' }}
          animate={{ scale: 1, rotate: 0, opacity: 1, filter: 'blur(0px)' }}
          exit={{ scale: 0.5, rotate: -90, opacity: 0, filter: 'blur(2px)' }}
          transition={{ duration: 0.2 }}
        >
          {Icon ? <Icon size={size} strokeWidth={strokeWidth} aria-hidden="true" /> : null}
        </motion.span>
      </AnimatePresence>
    </span>
  )
}

export function FilterPill({ active, group, className, children, disabled, ...props }) {
  const ctxGroup = useTabGroup()
  const tabGroup = group ?? ctxGroup
  const ref = useRef(null)

  useEffect(() => {
    if (!active || !ref.current) return
    const scroller = ref.current.closest('.filter-seg-group, .channel-seg')
    if (!scroller) return
    const overflowX = getComputedStyle(scroller).overflowX
    if (overflowX !== 'auto' && overflowX !== 'scroll') return
    ref.current.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' })
  }, [active])

  return (
    <motion.button
      ref={ref}
      type="button"
      className={cn(
        'filter-seg',
        PRESSABLE_CLASS,
        active && 'is-active',
        tabGroup && 'has-tab-indicator',
        className,
      )}
      aria-pressed={!!active}
      disabled={disabled}
      {...(disabled ? {} : pressProps('button'))}
      {...props}
    >
      {tabGroup && active ? (
        <motion.span
          layoutId={`tab-${tabGroup}`}
          className="filter-seg-indicator"
          transition={spring.snappy}
        />
      ) : null}
      <span className="filter-seg-label">{children}</span>
    </motion.button>
  )
}

export function NavActiveBar({ show }) {
  if (!show) return null
  return (
    <motion.span
      layoutId="sidebar-active"
      className="nav-active-bar"
      transition={spring.snappy}
    />
  )
}
