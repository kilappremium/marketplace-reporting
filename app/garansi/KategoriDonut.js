'use client'

import { useState } from 'react'
import { DonutRing } from '../../components/dashboard/donut-ring'
import { GARANSI_KATEGORI } from '../../lib/garansi/constants'

// One fixed Amethyst step per category, so a category keeps its colour
// whatever the filters are. Anything outside the list is drawn neutral.
const KATEGORI_COLORS = [
  'var(--chart-cat-1)',
  'var(--chart-cat-2)',
  'var(--chart-cat-3)',
  'var(--chart-cat-4)',
  'var(--chart-cat-5)',
]
const NONE_ID = '__none__'

function formatShare(value, total) {
  if (!total) return '0%'
  return ((value / total) * 100).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + '%'
}

function formatCount(value) {
  return Number(value || 0).toLocaleString('id-ID')
}

function buildItems(counts) {
  const byName = new Map((counts || []).map((entry) => [entry.kategori || '', Number(entry.total) || 0]))
  const items = GARANSI_KATEGORI.map((name, index) => ({
    id: name,
    name,
    filter: name,
    value: byName.get(name) || 0,
    color: KATEGORI_COLORS[index % KATEGORI_COLORS.length],
  }))
  let other = 0
  for (const [name, value] of byName) {
    if (!GARANSI_KATEGORI.includes(name)) other += value
  }
  if (other > 0) {
    items.push({
      id: NONE_ID,
      name: 'Tanpa kategori',
      filter: null,
      value: other,
      color: 'var(--chart-cat-none)',
    })
  }
  return items
}

export default function KategoriDonut({ counts = [], selected = '', onSelect }) {
  const [active, setActive] = useState(null)
  const items = buildItems(counts)
  const total = items.reduce((sum, item) => sum + item.value, 0)

  if (total <= 0) return <div className="garansi-ratio-body" aria-hidden="true" />

  const highlight = active || selected || null
  const activeItem = highlight ? items.find((item) => item.id === highlight) : null
  const toggle = (item) => {
    if (!item || item.filter == null || !onSelect) return
    onSelect(selected === item.filter ? '' : item.filter)
  }

  return (
    <div className="gmv-contribution garansi-ratio-body">
      <DonutRing
        className="is-compact"
        slices={items}
        highlight={highlight}
        label={`Rasio kategori garansi: ${items.map((item) => `${item.name} ${formatShare(item.value, total)}`).join(', ')}`}
        onSliceEnter={setActive}
        onSliceLeave={() => setActive(null)}
        onSliceClick={(id) => toggle(items.find((item) => item.id === id))}
      >
        <p className="gmv-donut-kicker" title={activeItem?.name}>{activeItem?.name || 'Total catatan'}</p>
        <p className="gmv-donut-total kpi-number">{formatCount(activeItem ? activeItem.value : total)}</p>
        {activeItem ? (
          <p className="gmv-donut-share kpi-number">{formatShare(activeItem.value, total)}</p>
        ) : null}
      </DonutRing>

      <ul className="gmv-breakdown garansi-ratio-list">
        {items.map((item) => {
          const canFilter = item.filter != null
          return (
            <li key={item.id}>
              <button
                type="button"
                className={`gmv-breakdown-row${highlight === item.id ? ' is-active' : ''}`}
                aria-pressed={canFilter ? selected === item.filter : undefined}
                onMouseEnter={() => setActive(item.id)}
                onMouseLeave={() => setActive(null)}
                onFocus={() => setActive(item.id)}
                onBlur={() => setActive(null)}
                onClick={() => toggle(item)}
              >
                <span className="gmv-breakdown-channel">
                  <span className="garansi-ratio-dot" style={{ background: item.color }} aria-hidden="true" />
                  {item.name}
                </span>
                <span className="gmv-breakdown-metrics kpi-number">
                  <span className="gmv-breakdown-share">{formatShare(item.value, total)}</span>
                  <span className="gmv-breakdown-gmv">{formatCount(item.value)}</span>
                </span>
                <span className="gmv-breakdown-track" aria-hidden="true">
                  <span
                    className="gmv-breakdown-fill"
                    style={{ width: `${Math.min(100, (item.value / total) * 100)}%`, background: item.color }}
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
