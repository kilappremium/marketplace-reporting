'use client'

import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { dur, ease } from '../lib/motion'

export function useDelayedLoading(loading, { delay = 150, min = 300, keepContent = true } = {}) {
  const hadContent = useRef(false)
  const shownAt = useRef(0)
  const showRef = useRef(false)
  const [showSkeleton, setShowSkeleton] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [waiting, setWaiting] = useState(() => !!loading)

  useEffect(() => {
    let appear
    let hide
    if (loading) {
      if (hadContent.current && keepContent) {
        setRefreshing(true)
        setWaiting(false)
        return undefined
      }
      setRefreshing(false)
      setWaiting(true)
      appear = setTimeout(() => {
        showRef.current = true
        shownAt.current = Date.now()
        setShowSkeleton(true)
        setWaiting(false)
      }, delay)
    } else {
      hadContent.current = true
      setRefreshing(false)
      setWaiting(false)
      if (!showRef.current) {
        setShowSkeleton(false)
        return undefined
      }
      hide = setTimeout(() => {
        showRef.current = false
        setShowSkeleton(false)
      }, Math.max(0, min - (Date.now() - shownAt.current)))
    }
    return () => {
      clearTimeout(appear)
      clearTimeout(hide)
    }
  }, [delay, keepContent, loading, min])

  return { showSkeleton, waiting, refreshing }
}

export function DataReveal({
  loading = false,
  skeleton = null,
  children,
  className = '',
  keepContent = true,
}) {
  const reduced = useReducedMotion()
  const { showSkeleton, waiting, refreshing } = useDelayedLoading(loading, { keepContent })
  const holdSkeleton = (waiting || showSkeleton) && skeleton

  return (
    <AnimatePresence mode="popLayout" initial={false}>
      {holdSkeleton ? (
        <motion.div
          key="skeleton"
          className={className}
          style={{ visibility: showSkeleton || reduced ? 'visible' : 'hidden' }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduced ? 0.15 : dur.base, ease: ease.out }}
        >
          {skeleton}
        </motion.div>
      ) : (
        <motion.div
          key="content"
          className={`data-reveal${refreshing ? ' is-refreshing' : ''} ${className}`.trim()}
          initial={reduced ? false : { opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reduced ? 0.15 : dur.base, ease: ease.out }}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  )
}

export function KpiSkeleton({ count = 7 }) {
  return (
    <div className="kpi-grid kpi-grid-4" role="status" aria-live="polite" aria-label="Memuat ringkasan">
      {Array.from({ length: count }).map((_, index) => (
        <div key={index} className="dash-kpi kpi-tile skel-kpi" aria-hidden="true">
          <span className="skel skel-kpi-label" />
          <span className="skel skel-kpi-value" />
          <span className="skel skel-kpi-meta" />
        </div>
      ))}
    </div>
  )
}

export function PageSkeleton({ kpis = 7, chart = true, table = true }) {
  return (
    <div role="status" aria-live="polite">
      <p className="sr-only">Memuat data</p>
      <KpiSkeleton count={kpis} />
      {chart ? <div className="chart-skeleton skel-chart" /> : null}
      {table ? (
        <div className="table-skeleton skel-table" aria-hidden="true">
          {Array.from({ length: 6 }).map((_, row) => (
            <div key={row} className="table-skeleton-row" style={{ gridTemplateColumns: '1.4fr repeat(4, minmax(0, 1fr))' }}>
              {Array.from({ length: 5 }).map((__, col) => (
                <span key={col} className="table-skeleton-cell" />
              ))}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  )
}
