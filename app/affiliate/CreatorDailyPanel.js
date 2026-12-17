'use client'

import { Fragment, useEffect, useMemo, useState } from 'react'
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  CHART_AXIS,
  CHART_GRID,
  CHART_MARGIN,
  CHART_TICK,
  CHART_TOOLTIP_PROPS,
  ChartCard,
  chartLineProps,
  formatChartAxis,
} from '../../components/dashboard/chart-card'
import { DateField } from '../../components/penjualan/chrome'
import { formatCount, formatDateId, formatGrowth, formatPct, formatRp } from '../../lib/affiliate-shopee/format'
import { todayWib } from '../../lib/affiliate-shopee/parse'
import { startOfMonth } from '../../lib/affiliate-shopee/period'

function Badge({ children, tone = 'neutral' }) {
  const color = tone === 'paid'
    ? 'var(--chart-shopee)'
    : tone === 'kontrak'
      ? 'var(--text-primary)'
      : 'var(--text-secondary)'
  return (
    <span style={{
      display: 'inline-flex',
      alignItems: 'center',
      padding: '2px 8px',
      borderRadius: 8,
      fontSize: 11,
      fontWeight: 600,
      background: `color-mix(in srgb, ${color} 16%, transparent)`,
      color,
    }}
    >
      {children}
    </span>
  )
}

export default function CreatorDailyPanel({ creator, range, channel, orderType, onClose }) {
  const today = todayWib()
  const monthStart = startOfMonth(today)
  const [from, setFrom] = useState(range?.start || monthStart)
  const [to, setTo] = useState(range?.end || today)
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [openDay, setOpenDay] = useState('')
  const [feeDraft, setFeeDraft] = useState('')
  const [feeNote, setFeeNote] = useState('')

  useEffect(() => {
    let cancelled = false
    async function load() {
      setLoading(true)
      setError('')
      const params = new URLSearchParams({
        username: creator.username || '',
        creator_id: creator.affiliate_id || '',
        start_date: from,
        end_date: to,
        channel: channel || 'AllChannel',
        orderType: orderType || 'ConfirmedOrder',
      })
      try {
        const res = await fetch(`/api/shopee-ams-creator?${params}`, { cache: 'no-store' })
        const json = await res.json()
        if (cancelled) return
        if (json.error) throw new Error(json.error)
        setData(json)
        setFeeDraft(json.creator?.fee ? String(json.creator.fee) : '')
      } catch (err) {
        if (!cancelled) {
          setError(err.message || 'Gagal memuat rincian kreator.')
          setData(null)
        }
      }
      if (!cancelled) setLoading(false)
    }
    load()
    return () => { cancelled = true }
  }, [creator.username, creator.affiliate_id, from, to, channel, orderType])

  const daily = data?.daily || []
  const totals = data?.totals || {}
  const progress = data?.progress || {}
  const contents = data?.contentsByDate || {}
  const chartRows = useMemo(
    () => daily.map((row) => ({
      label: String(row.tanggal).slice(8),
      gmv: row.gmv,
      target: progress.dailyTarget || 0,
    })),
    [daily, progress.dailyTarget],
  )

  async function saveFee(event) {
    event.preventDefault()
    setFeeNote('')
    const res = await fetch('/api/shopee-ams-creator', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: creator.username, fee: Number(feeDraft) }),
    })
    const json = await res.json()
    if (json.error) setFeeNote(json.error)
    else setFeeNote('Fee tersimpan.')
  }

  return (
    <div
      className="overlay-enter"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 80,
        background: 'rgba(17, 24, 39, 0.45)',
        display: 'flex',
        justifyContent: 'flex-end',
      }}
    >
      <aside
        onClick={(event) => event.stopPropagation()}
        style={{
          width: 'min(720px, 100%)',
          height: '100%',
          background: 'var(--bg-surface)',
          overflow: 'auto',
          padding: 20,
          boxShadow: '-16px 0 40px rgba(0,0,0,.2)',
        }}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup"
          style={{
            float: 'right',
            border: 'none',
            background: 'transparent',
            color: 'var(--text-secondary)',
            fontSize: 22,
            cursor: 'pointer',
            lineHeight: 1,
          }}
        >
          ×
        </button>
        <h2 className="text-page-title" style={{ margin: '0 48px 8px 0' }}>
          {data?.creator?.name || creator.name || creator.username}
        </h2>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
          <Badge tone={(data?.creator?.jenis || creator.jenis) === 'Kontrak' ? 'kontrak' : 'paid'}>
            {data?.creator?.jenis || creator.jenis || 'Paid'}
          </Badge>
          {data?.creator?.channel || creator.channel
            ? <Badge>{data?.creator?.channel || creator.channel}</Badge>
            : <Badge>Channel N/A</Badge>}
          <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
            {formatDateId(from)} – {formatDateId(to)}
          </span>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 16 }}>
          <DateField id="cd-from" label="Dari" value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} />
          <span style={{ color: 'var(--text-muted)' }}>—</span>
          <DateField id="cd-to" label="Sampai" value={to} min={from} max={today} onChange={(e) => e.target.value && setTo(e.target.value)} />
          <button type="button" className="filter-toolbar-ghost" onClick={() => { setFrom(monthStart); setTo(today) }}>
            Bulan ini
          </button>
        </div>

        {error ? <p style={{ color: 'var(--status-negative)', fontSize: 13 }}>{error}</p> : null}
        {loading ? <p className="aff-empty">Memuat rincian harian</p> : null}
        {!loading && !error && !daily.length ? (
          <p className="aff-empty">Belum ada data di periode ini</p>
        ) : null}

        {!loading && data ? (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 12, marginBottom: 16 }}>
              {[
                ['GMV', formatRp(totals.gmv)],
                ['Order', formatCount(totals.orders)],
                ['Item terjual', formatCount(totals.items_sold)],
                ['Klik', formatCount(totals.clicks)],
                ['Komisi', formatRp(totals.commission)],
              ].map(([label, value]) => (
                <article key={label} className="widget-card" style={{ padding: 12 }}>
                  <p style={{ margin: 0, fontSize: 12, color: 'var(--text-secondary)' }}>{label}</p>
                  <p style={{ margin: '4px 0 0', fontSize: 16, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{value}</p>
                </article>
              ))}
            </div>

            <section className="widget-card" style={{ padding: 16, marginBottom: 16 }}>
              <p style={{ margin: 0, fontSize: 12, color: 'var(--text-secondary)' }}>KPI bulanan Rp 30.000.000</p>
              <p style={{ margin: '6px 0 0', fontSize: 18, fontWeight: 600 }}>
                {formatPct(progress.pct)} tercapai
              </p>
              <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-secondary)' }}>
                Sisa {formatRp(progress.remaining)}
                {progress.runRate != null
                  ? ` · butuh ${formatRp(progress.runRate)}/hari sisa bulan ini`
                  : ' · run-rate N/A (bukan bulan berjalan)'}
              </p>
            </section>

            <form onSubmit={saveFee} style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'end', marginBottom: 16 }}>
              <label className="aff-field" style={{ minWidth: 160 }}>
                Fee kreator
                <input value={feeDraft} onChange={(e) => setFeeDraft(e.target.value)} type="number" min="0" step="1000" />
              </label>
              <button type="submit" className="aff-save" style={{ marginTop: 0 }}>Simpan fee</button>
              <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                ROI {data.roi != null ? `${data.roi.toFixed(1)}x` : 'N/A – isi fee'}
              </span>
              {feeNote ? <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{feeNote}</span> : null}
            </form>

            <ChartCard
              title="GMV harian"
              subtitle={`Garis putus = target harian ${formatRp(progress.dailyTarget)}`}
              empty={!chartRows.length}
              emptyLabel="Belum ada data grafik"
              minHeight={220}
            >
              <ResponsiveContainer width="100%" height={220}>
                <LineChart data={chartRows} margin={CHART_MARGIN}>
                  <CartesianGrid {...CHART_GRID} />
                  <XAxis dataKey="label" tick={CHART_TICK} {...CHART_AXIS} />
                  <YAxis tickFormatter={formatChartAxis} tick={CHART_TICK} {...CHART_AXIS} width={56} />
                  <Tooltip {...CHART_TOOLTIP_PROPS} formatter={(value) => formatRp(value)} />
                  <Line {...chartLineProps(0)} dataKey="gmv" name="GMV" stroke="var(--chart-shopee)" />
                  <ReferenceLine
                    y={progress.dailyTarget || 0}
                    stroke="color-mix(in srgb, var(--text-primary) 32%, transparent)"
                    strokeDasharray="4 4"
                  />
                </LineChart>
              </ResponsiveContainer>
            </ChartCard>

            <div className="aff-sheet-scroller" style={{ maxHeight: 420, marginTop: 16 }}>
              <table className="aff-sheet-table">
                <thead>
                  <tr>
                    {['Tanggal', 'GMV', 'Order', 'Item', 'Klik', 'CVR', 'Komisi', 'Channel', 'Δ hari'].map((label) => (
                      <th key={label}>{label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {daily.map((row) => {
                    const posts = contents[row.tanggal] || []
                    const opened = openDay === row.tanggal
                    return (
                      <Fragment key={row.tanggal}>
                        <tr>
                          <td>
                            {posts.length ? (
                              <button
                                type="button"
                                className="aff-sort-btn"
                                onClick={() => setOpenDay(opened ? '' : row.tanggal)}
                              >
                                {formatDateId(row.tanggal)}
                              </button>
                            ) : formatDateId(row.tanggal)}
                          </td>
                          <td>{formatRp(row.gmv)}</td>
                          <td>{formatCount(row.orders)}</td>
                          <td>{formatCount(row.items_sold)}</td>
                          <td>{formatCount(row.clicks)}</td>
                          <td>{formatPct(row.cvr)}</td>
                          <td>{formatRp(row.commission)}</td>
                          <td style={{ color: 'var(--text-secondary)' }}>N/A</td>
                          <td>{row.delta == null ? '—' : formatGrowth(row.delta)}</td>
                        </tr>
                        {opened ? (
                          <tr>
                            <td colSpan={9} style={{ whiteSpace: 'normal' }}>
                              {posts.map((item) => (
                                <div key={item.content_id || item.content_title} style={{ fontSize: 12, padding: '4px 0' }}>
                                  {item.channel || 'Konten'} · {item.content_title || '—'} · {formatRp(item.sales)}
                                </div>
                              ))}
                            </td>
                          </tr>
                        ) : null}
                      </Fragment>
                    )
                  })}
                  <tr>
                    <td>Total</td>
                    <td>{formatRp(totals.gmv)}</td>
                    <td>{formatCount(totals.orders)}</td>
                    <td>{formatCount(totals.items_sold)}</td>
                    <td>{formatCount(totals.clicks)}</td>
                    <td>{totals.clicks ? formatPct(totals.orders / totals.clicks) : '—'}</td>
                    <td>{formatRp(totals.commission)}</td>
                    <td>—</td>
                    <td>—</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p style={{ margin: '12px 0 0', fontSize: 12, color: 'var(--text-secondary)' }}>
              Split channel harian N/A – data belum tersedia. Expand tanggal hanya untuk konten yang diposting hari itu.
            </p>
          </>
        ) : null}
      </aside>
    </div>
  )
}
