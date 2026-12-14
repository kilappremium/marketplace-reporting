'use client'

import { useState } from 'react'
import ChannelLogo from '../ChannelLogo'
import { DonutRing } from './donut-ring'

function holeRp(n) {
  const value = Number(n) || 0
  const abs = Math.abs(value)
  if (abs >= 1e9) {
    return `Rp ${(value / 1e9).toLocaleString('id-ID', { maximumFractionDigits: 2 })} M`
  }
  if (abs >= 1e6) {
    return `Rp ${(value / 1e6).toLocaleString('id-ID', { maximumFractionDigits: 1 })} jt`
  }
  return `Rp ${value.toLocaleString('id-ID')}`
}

export function GmvContribution({
  slices = [],
  items = [],
  totalLabel,
  emptyLabel = 'Belum ada kontribusi GMV.',
  selectedId = '',
  onSelect,
}) {
  const [active, setActive] = useState(null)
  const total = slices.reduce((sum, slice) => sum + (Number(slice.value) || 0), 0)
  const highlight = active || selectedId || null
  const activeSlice = highlight
    ? (slices.find((slice) => slice.id === highlight)
      || items.find((item) => item.id === highlight))
    : null
  const holeAmount = activeSlice
    ? Number(
      activeSlice.value
      ?? slices.find((slice) => slice.id === activeSlice.id)?.value
      ?? total
    ) || 0
    : total
  const holeValue = holeRp(holeAmount)

  if (!slices.length || total <= 0) {
    return <p className="chart-card-empty">{emptyLabel}</p>
  }

  return (
    <div className="gmv-contribution">
      <DonutRing
        slices={slices}
        highlight={highlight}
        label={`Kontribusi GMV: ${slices.map((slice) => `${slice.name} ${slice.shareLabel}`).join(', ')}`}
      >
        {activeSlice ? (
          <span className="gmv-donut-mark">
            <ChannelLogo channel={activeSlice.id} size={20} />
          </span>
        ) : null}
        <p className="gmv-donut-kicker">{activeSlice?.name || 'Total'}</p>
        <p className="gmv-donut-total kpi-number">{holeValue}</p>
        {activeSlice?.shareLabel ? (
          <p className="gmv-donut-share kpi-number">{activeSlice.shareLabel}</p>
        ) : null}
      </DonutRing>

      <ul className="gmv-breakdown">
        {items.map((item) => {
          const isActive = highlight === item.id
          return (
            <li key={item.id}>
              <button
                type="button"
                className={`gmv-breakdown-row${isActive ? ' is-active' : ''}`}
                aria-pressed={selectedId ? selectedId === item.id : undefined}
                onMouseEnter={() => setActive(item.id)}
                onMouseLeave={() => setActive(null)}
                onFocus={() => setActive(item.id)}
                onBlur={() => setActive(null)}
                onClick={() => {
                  if (!onSelect) return
                  onSelect(selectedId === item.id ? '' : item.id)
                }}
              >
                <span className="gmv-breakdown-channel">
                  <ChannelLogo channel={item.id} size={16} />
                  {item.name}
                </span>
                <span className="gmv-breakdown-metrics kpi-number">
                  <span className="gmv-breakdown-share">{item.shareLabel}</span>
                  <span className="gmv-breakdown-gmv">{item.gmvLabel}</span>
                </span>
                <span className="gmv-breakdown-track" aria-hidden="true">
                  <span
                    className="gmv-breakdown-fill"
                    style={{
                      width: `${total > 0 ? Math.min(100, ((Number(item.value) || 0) / total) * 100) : 0}%`,
                      background: item.color,
                    }}
                  />
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
