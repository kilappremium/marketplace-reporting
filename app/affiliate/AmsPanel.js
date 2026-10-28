'use client'
import { useEffect, useMemo, useState } from 'react'
import AmsAiPanel from './AmsAiPanel'
import { cachedQuery, peekQuery } from '../../lib/clientQueryCache'
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'

const CHANNELS = [
  { id: 'AllChannel', label: 'Semua' },
  { id: 'LiveStreaming', label: 'Shopee Live' },
  { id: 'ShopeeVideo', label: 'Shopee Video' },
  { id: 'SocialMedia', label: 'Media Sosial' },
  { id: 'MetaAds', label: 'Iklan Affiliate Meta' },
]

const COMPOSITION_COLORS = {
  LiveStreaming: '#EE4D2D',
  ShopeeVideo: '#2F6FED',
  SocialMedia: '#16A34A',
}

const ORDER_TYPES = [
  {
    id: 'ConfirmedOrder',
    label: 'Pesanan Dikonfirmasi',
    definition: 'Pesanan dikonfirmasi adalah pesanan non-COD yang telah dibayar atau pesanan COD yang siap dikirim (biasanya 30 menit setelah pesanan dibuat).',
  },
  {
    id: 'PlacedOrder',
    label: 'Pesanan Dibuat',
    definition: 'Pesanan dibuat adalah pesanan (COD dan non COD) yang telah berhasil dibuat oleh pembeli, termasuk pesanan yang sudah dibayar maupun belum dibayar.',
  },
]

function fmtIdDate(iso) {
  if (!iso) return ''
  const [y, m, d] = String(iso).split('-')
  return `${d}-${m}-${y}`
}

function fmtChartLabel(iso) {
  if (!iso) return ''
  const parts = String(iso).split('-')
  return `${parts[2]}-${parts[1]}`
}

function fmtWibDateTime(iso) {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date)
  const pick = (type) => parts.find((p) => p.type === type)?.value || ''
  return `${pick('day')}-${pick('month')}-${pick('year')} ${pick('hour')}:${pick('minute')}:${pick('second')} (GMT +07)`
}

function fmtNum(value) {
  if (value == null || value === '') return '-'
  return Number(value).toLocaleString('id-ID', { maximumFractionDigits: 0 })
}

function fmtRp(value) {
  if (value == null || value === '') return '-'
  return 'Rp ' + Number(value).toLocaleString('id-ID', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })
}

function fmtRoi(value) {
  if (value == null || value === '') return '-'
  return Number(value).toLocaleString('id-ID', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })
}

function fmtShare(share) {
  return ((Number(share) || 0) * 100).toLocaleString('id-ID', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }) + '%'
}

function CompositionTooltip({ active, payload }) {
  if (!active || !payload?.length) return null
  const row = payload[0]?.payload
  if (!row) return null
  return (
    <div style={{
      background: '#fff',
      border: '1px solid #E5E7EB',
      borderRadius: 8,
      padding: '8px 12px',
      fontSize: 12,
      boxShadow: '0 8px 20px rgba(16,24,40,0.08)',
    }}>
      <p style={{ margin: '0 0 4px', fontWeight: 700, color: '#111827' }}>{row.label}</p>
      <p style={{ margin: 0, color: '#4B5563' }}>{fmtRp(row.sales)} · {fmtShare(row.share)}</p>
    </div>
  )
}

function fmtAxis(n) {
  const v = Number(n) || 0
  if (Math.abs(v) >= 1e6) return (v / 1e6).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' jt'
  if (Math.abs(v) >= 1e3) return (v / 1e3).toLocaleString('id-ID', { maximumFractionDigits: 0 }) + ' rb'
  return v.toLocaleString('id-ID')
}

function growthPct(curr, prev) {
  if (!prev) return null
  return ((Number(curr) - Number(prev)) / Number(prev)) * 100
}

const PERIODS = [
  { id: 'today', label: 'Hari Ini' },
  { id: 'yesterday', label: 'Kemarin' },
  { id: '7d', label: '7 Hari Terakhir' },
  { id: '14d', label: '14 Hari Terakhir' },
  { id: 'month', label: 'Per Bulan' },
  { id: 'custom', label: 'Custom' },
]

function vsLabel(period) {
  if (period === 'today' || period === 'day') return 'vs Kemarin'
  if (period === 'yesterday') return 'vs hari sebelumnya'
  if (period === '14d') return 'vs 14 hari sebelumnya'
  if (period === 'month') return 'vs bulan sebelumnya'
  if (period === 'custom') return 'vs periode sebelumnya'
  return 'vs 7 hari sebelumnya'
}

function MetricCard({ label, value, hint, growth }) {
  const up = growth != null && growth >= 0
  return (
    <div className="ams-card">
      <p className="ams-card-label">{label}</p>
      <p className="ams-card-value">{value}</p>
      <div className="ams-card-foot">
        <span>{hint}</span>
        {growth != null && Number.isFinite(growth) ? (
          <span className={up ? 'ams-up' : 'ams-down'}>
            {up ? '▲' : '▼'} {Math.abs(growth).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%
          </span>
        ) : (
          <span />
        )}
      </div>
    </div>
  )
}

export default function AmsPanel({ refreshKey, onSync, syncing, connected }) {
  const [period, setPeriod] = useState('7d')
  const [channel, setChannel] = useState('AllChannel')
  const [orderType, setOrderType] = useState('ConfirmedOrder')
  const [customStart, setCustomStart] = useState('')
  const [customEnd, setCustomEnd] = useState('')
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    async function load() {
      if (period === 'custom' && (!customStart || !customEnd)) {
        setLoading(false)
        return
      }
      setError('')
      const params = new URLSearchParams({
        period,
        channel,
        orderType,
      })
      if (period === 'month' && customStart) {
        params.set('dateStart', `${customStart.slice(0, 7)}-01`)
      }
      if (period === 'custom' && customStart && customEnd) {
        const start = customStart <= customEnd ? customStart : customEnd
        const end = customStart <= customEnd ? customEnd : customStart
        params.set('dateStart', start)
        params.set('dateEnd', end)
      }
      const url = `/api/shopee-ams-overview?${params.toString()}`
      const cacheKey = `ams-overview:${refreshKey || 0}:${url}`
      const cached = peekQuery(cacheKey)
      if (cached) {
        setData(cached)
        setLoading(false)
      } else {
        setLoading(true)
      }
      try {
        const json = await cachedQuery(cacheKey, async () => {
          const res = await fetch(url)
          const body = await res.json()
          if (body.error) throw new Error(body.error)
          return body
        }, { ttl: 90_000 })
        if (cancelled) return
        setData(json)
      } catch (err) {
        if (!cancelled) setError(err.message || 'Gagal memuat dashboard AMS')
      }
      if (!cancelled) setLoading(false)
    }
    load()
    return () => { cancelled = true }
  }, [period, channel, orderType, customStart, customEnd, refreshKey])

  const metrics = data?.metrics || {}
  const previous = data?.previous || {}
  const compareHint = vsLabel(period)
  const cards = [
    { key: 'sales', label: 'Penjualan', value: fmtRp(metrics.sales), growth: growthPct(metrics.sales, previous.sales) },
    { key: 'items', label: 'Produk Terjual', value: fmtNum(metrics.items), growth: growthPct(metrics.items, previous.items) },
    { key: 'orders', label: 'Pesanan', value: fmtNum(metrics.orders), growth: growthPct(metrics.orders, previous.orders) },
    { key: 'clicks', label: 'Klik', value: fmtNum(metrics.clicks), growth: growthPct(metrics.clicks, previous.clicks) },
    { key: 'commission', label: 'Estimasi Komisi', value: fmtRp(metrics.commission), growth: growthPct(metrics.commission, previous.commission) },
    { key: 'roi', label: 'ROI', value: fmtRoi(metrics.roi), growth: growthPct(metrics.roi, previous.roi) },
    { key: 'buyers', label: 'Total Pembeli', value: fmtNum(metrics.buyers), growth: growthPct(metrics.buyers, previous.buyers) },
    { key: 'newBuyers', label: 'Pembeli Baru', value: fmtNum(metrics.newBuyers), growth: growthPct(metrics.newBuyers, previous.newBuyers) },
  ]

  const chartData = useMemo(() => (
    (data?.daily || []).map((row) => ({
      label: fmtChartLabel(row.tanggal),
      sales: Number(row.sales) || 0,
    }))
  ), [data])

  const composition = data?.composition || []

  return (
    <div>
      <style>{`
        .ams-head {
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
          gap: 16px;
          flex-wrap: wrap;
          margin-bottom: 16px;
        }
        .ams-filters {
          display: flex;
          gap: 10px;
          flex-wrap: wrap;
          align-items: stretch;
        }
        .ams-field {
          display: flex;
          flex-direction: column;
          gap: 4px;
          background: #fff;
          border: 1px solid #E6E8EC;
          border-radius: 10px;
          padding: 8px 12px;
          min-width: 180px;
        }
        .ams-field-label {
          font-size: 11px;
          color: #8B919A;
          font-weight: 500;
          display: inline-flex;
          align-items: center;
          gap: 6px;
        }
        .ams-field select, .ams-field input {
          border: none;
          background: transparent;
          font-size: 13px;
          font-weight: 600;
          color: #111827;
          outline: none;
        }
        .ams-info {
          position: relative;
          display: inline-flex;
        }
        .ams-info-btn {
          width: 15px;
          height: 15px;
          border-radius: 50%;
          border: 1px solid #C5CAD3;
          background: #fff;
          color: #8B919A;
          font-size: 10px;
          line-height: 1;
          cursor: help;
          padding: 0;
        }
        .ams-info-pop {
          display: none;
          position: absolute;
          top: 22px;
          right: 0;
          width: 340px;
          background: #fff;
          border: 1px solid #E5E7EB;
          border-radius: 10px;
          box-shadow: 0 8px 24px rgba(16,24,40,0.12);
          padding: 12px 14px;
          z-index: 20;
        }
        .ams-info:hover .ams-info-pop,
        .ams-info:focus-within .ams-info-pop {
          display: block;
        }
        .ams-info-pop p {
          margin: 0 0 10px;
          font-size: 12px;
          line-height: 1.55;
          color: #374151;
        }
        .ams-info-pop p:last-child { margin-bottom: 0; }
        .ams-info-pop strong { color: #111827; display: block; margin-bottom: 2px; }
        .ams-dates {
          font-size: 12px;
          color: #4B5563;
          font-weight: 500;
        }
        .ams-tabs {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 12px;
          flex-wrap: wrap;
          margin-bottom: 16px;
        }
        .ams-tablist {
          display: flex;
          gap: 6px;
          background: #EEF0F3;
          padding: 4px;
          border-radius: 10px;
          flex-wrap: wrap;
        }
        .ams-tab {
          border: none;
          background: transparent;
          cursor: pointer;
          font-size: 13px;
          padding: 7px 14px;
          border-radius: 8px;
          color: #6B7280;
          font-weight: 500;
        }
        .ams-tab.active {
          background: #fff;
          color: #EE4D2D;
          font-weight: 700;
          box-shadow: 0 1px 3px rgba(17,24,39,0.06);
        }
        .ams-grid {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 14px;
          margin-bottom: 18px;
        }
        .ams-card {
          background: #fff;
          border: 1px solid #EEF1F4;
          border-radius: 14px;
          padding: 16px 18px 14px;
          box-shadow: 0 1px 2px rgba(16,24,40,0.04);
          min-height: 118px;
        }
        .ams-card-label {
          margin: 0 0 8px;
          font-size: 13px;
          color: #6B7280;
          font-weight: 500;
        }
        .ams-card-value {
          margin: 0;
          font-size: 22px;
          font-weight: 700;
          color: #111827;
          line-height: 1.25;
          letter-spacing: -0.02em;
          font-variant-numeric: tabular-nums;
        }
        .ams-card-foot {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 8px;
          margin-top: 12px;
          font-size: 12px;
          color: #9CA3AF;
        }
        .ams-up { color: #16A34A; font-weight: 700; white-space: nowrap; }
        .ams-down { color: #DC2626; font-weight: 700; white-space: nowrap; }
        .ams-panel {
          background: #fff;
          border: 1px solid #EEF1F4;
          border-radius: 14px;
          padding: 18px 20px;
          margin-bottom: 16px;
          box-shadow: 0 1px 2px rgba(16,24,40,0.04);
        }
        @media (max-width: 1100px) {
          .ams-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        }
        @media (max-width: 640px) {
          .ams-grid { grid-template-columns: 1fr; }
        }
      `}</style>

      <div className="ams-head">
        <div>
          <p style={{ margin: 0, fontSize: 24, fontWeight: 700, color: '#111827' }}>Metrik Utama</p>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: '#9CA3AF' }}>
            Performa Affiliate Marketing sesuai Seller Centre AMS
          </p>
        </div>
        <div className="ams-filters">
          <div className="ams-field">
            <div className="ams-field-label">
              Tipe Pesanan
              <div className="ams-info">
                <button type="button" className="ams-info-btn" aria-label="Definisi tipe pesanan">i</button>
                <div className="ams-info-pop">
                  {ORDER_TYPES.map((item) => (
                    <p key={item.id}><strong>{item.label}</strong><br />{item.definition}</p>
                  ))}
                </div>
              </div>
            </div>
            <select value={orderType} onChange={(e) => setOrderType(e.target.value)}>
              {ORDER_TYPES.map((item) => (
                <option key={item.id} value={item.id}>{item.label}</option>
              ))}
            </select>
          </div>
          <label className="ams-field">
            <span className="ams-field-label">Periode Data</span>
            <select
              value={period}
              onChange={(e) => {
                const next = e.target.value
                setPeriod(next)
                if (next === 'custom') {
                  setCustomStart((prev) => prev || data?.dateStart || '')
                  setCustomEnd((prev) => prev || data?.dateEnd || customEnd || '')
                }
                if (next === 'month') {
                  const month = (data?.dateStart || data?.last_report_date || '').slice(0, 7)
                  setCustomStart((prev) => prev || (month ? `${month}-01` : ''))
                }
              }}
            >
              {PERIODS.map((item) => (
                <option key={item.id} value={item.id}>{item.label}</option>
              ))}
            </select>
            {data?.dateStart && data?.dateEnd && period !== 'custom' && (
              <span className="ams-dates">
                {data.dateStart === data.dateEnd
                  ? `${fmtIdDate(data.dateStart)} (GMT +07)`
                  : `${fmtIdDate(data.dateStart)} - ${fmtIdDate(data.dateEnd)} (GMT +07)`}
              </span>
            )}
          </label>
          {period === 'month' && (
            <label className="ams-field">
              <span className="ams-field-label">Bulan</span>
              <input
                type="month"
                value={(customStart || data?.dateStart || '').slice(0, 7)}
                max={(data?.last_report_date || '').slice(0, 7) || undefined}
                onChange={(e) => setCustomStart(e.target.value ? `${e.target.value}-01` : '')}
              />
            </label>
          )}
          {period === 'custom' && (
            <label className="ams-field">
              <span className="ams-field-label">Rentang tanggal</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <input type="date" value={customStart} max={customEnd || data?.last_report_date || undefined} onChange={(e) => setCustomStart(e.target.value)} />
                <span style={{ color: '#9CA3AF' }}>-</span>
                <input type="date" value={customEnd} min={customStart || undefined} max={data?.last_report_date || undefined} onChange={(e) => setCustomEnd(e.target.value)} />
              </div>
            </label>
          )}
        </div>
      </div>

      <div className="ams-tabs">
        <div className="ams-tablist">
          {CHANNELS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`ams-tab${channel === item.id ? ' active' : ''}`}
              onClick={() => setChannel(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {connected && (
            <button type="button" onClick={onSync} disabled={syncing}
              style={{
                border: '1px solid #E5E7EB',
                background: '#fff',
                color: '#4B5563',
                fontSize: 12,
                fontWeight: 600,
                borderRadius: 8,
                padding: '6px 12px',
                cursor: syncing ? 'default' : 'pointer',
              }}>
              {syncing ? 'Memperbarui...' : 'Perbarui'}
            </button>
          )}
          <span style={{ fontSize: 12, color: '#9CA3AF' }}>
            Terakhir diperbarui: {fmtWibDateTime(data?.last_sync_at) || (data?.last_report_date ? `${fmtIdDate(data.last_report_date)} (GMT +07)` : '-')}
          </span>
        </div>
      </div>

      {error && (
        <p style={{ color: '#DC2626', fontSize: 13, margin: '0 0 12px' }}>{error}</p>
      )}
      {channel === 'MetaAds' && data && data.channel_supported === false && (
        <p style={{
          margin: '0 0 12px',
          padding: '10px 12px',
          background: '#F8FAFC',
          border: '1px solid #E5E7EB',
          borderRadius: 10,
          fontSize: 13,
          color: '#4B5563',
          lineHeight: 1.5,
        }}>
          Tab <b>Iklan Affiliate Meta</b> sudah mengikuti AMS Seller Centre.
          Open API AMS saat ini belum mengirim channel ini, jadi metrik di sini tetap 0
          sampai Shopee menambahkan datanya ke API. Campaign Meta Ads tetap bisa dikelola di
          Seller Centre → Affiliate Marketing Solution → Affiliate Ads.
        </p>
      )}

      {loading && !data ? (
        <p style={{ color: '#9CA3AF', fontSize: 14 }}>Memuat metrik AMS...</p>
      ) : (
        <>
          <div className="ams-grid" style={{ opacity: loading ? 0.65 : 1 }}>
            {cards.map((card) => (
              <MetricCard
                key={card.key}
                label={card.label}
                value={card.value}
                hint={compareHint}
                growth={card.growth}
              />
            ))}
          </div>

          <div className="ams-panel">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <p style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#111827' }}>Penjualan Tren</p>
              <span style={{ fontSize: 12, color: '#2F6FED' }}>● Penjualan (Rp)</span>
            </div>
            {chartData.length === 0 ? (
              <p style={{ color: '#9CA3AF', fontSize: 13 }}>Belum ada tren penjualan untuk filter ini.</p>
            ) : (
              <ResponsiveContainer width="100%" height={280}>
                <AreaChart data={chartData} margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
                  <defs>
                    <linearGradient id="amsSalesFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#2F6FED" stopOpacity={0.28} />
                      <stop offset="100%" stopColor="#2F6FED" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="4 4" stroke="#EEF1F4" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#9CA3AF' }} tickLine={false} axisLine={false} />
                  <YAxis tickFormatter={fmtAxis} tick={{ fontSize: 11, fill: '#9CA3AF' }} tickLine={false} axisLine={false} width={58} />
                  <Tooltip
                    formatter={(v) => [fmtRp(v), 'Penjualan']}
                    contentStyle={{ fontSize: 12, borderRadius: 8, border: '1px solid #E5E7EB' }}
                  />
                  <Area type="monotone" dataKey="sales" stroke="#2F6FED" strokeWidth={2.5} fill="url(#amsSalesFill)" />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>

          {channel === 'AllChannel' && (
          <div className="ams-panel">
            <p style={{ margin: '0 0 16px', fontSize: 15, fontWeight: 700, color: '#111827' }}>
              Komposisi Platform
            </p>
            {composition.every((row) => !row.sales) ? (
              <p style={{ margin: 0, color: '#9CA3AF', fontSize: 13 }}>
                Komposisi channel belum tersedia untuk filter ini.
              </p>
            ) : (
              <div style={{
                display: 'flex',
                alignItems: 'center',
                gap: 28,
                flexWrap: 'wrap',
              }}>
                <div style={{ position: 'relative', width: 260, height: 260, flex: '0 0 auto' }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={composition}
                        dataKey="sales"
                        nameKey="label"
                        cx="50%"
                        cy="50%"
                        innerRadius={68}
                        outerRadius={104}
                        paddingAngle={2}
                        stroke="#fff"
                        strokeWidth={2}
                      >
                        {composition.map((row) => (
                          <Cell key={row.id} fill={COMPOSITION_COLORS[row.id] || '#2F6FED'} />
                        ))}
                      </Pie>
                      <Tooltip content={<CompositionTooltip />} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div style={{
                    position: 'absolute',
                    inset: 0,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    pointerEvents: 'none',
                    textAlign: 'center',
                    padding: 16,
                  }}>
                    <span style={{ fontSize: 11, color: '#8B919A', fontWeight: 500 }}>Penjualan</span>
                    <span style={{
                      fontSize: 13,
                      fontWeight: 700,
                      color: '#111827',
                      fontVariantNumeric: 'tabular-nums',
                      lineHeight: 1.3,
                    }}>
                      {fmtRp(composition.reduce((sum, row) => sum + (Number(row.sales) || 0), 0))}
                    </span>
                  </div>
                </div>
                <div style={{ flex: 1, minWidth: 240, display: 'grid', gap: 12 }}>
                  {composition.map((row) => (
                    <div key={row.id} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <span style={{
                        width: 10,
                        height: 10,
                        borderRadius: '50%',
                        background: COMPOSITION_COLORS[row.id] || '#2F6FED',
                        flexShrink: 0,
                      }} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <p style={{ margin: 0, fontSize: 13, fontWeight: 600, color: '#374151' }}>{row.label}</p>
                        <p style={{ margin: 0, fontSize: 12, color: '#6B7280', fontVariantNumeric: 'tabular-nums' }}>
                          {fmtRp(row.sales)}
                        </p>
                      </div>
                      <span style={{
                        fontSize: 13,
                        fontWeight: 700,
                        color: '#111827',
                        fontVariantNumeric: 'tabular-nums',
                      }}>
                        {fmtShare(row.share)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
          )}

          <AmsAiPanel
            title="Ringkasan AI — Metrik Utama AMS"
            subtitle={`Analisis dari kartu metrik ${data?.periodLabel || ''} · ${CHANNELS.find((c) => c.id === channel)?.label || channel}`}
            emptyHint="laporan performa affiliate, komposisi channel, ROI, dan rekomendasi dari AI"
            disabled={loading && !data}
            contextKey={`${period}-${channel}-${orderType}-${data?.dateStart || ''}-${data?.dateEnd || ''}`}
            sampleQuestions={[
              'Channel mana yang paling efisien ROI-nya?',
              'Apakah estimasi komisi sudah sebanding dengan penjualan?',
              'Kenapa pembeli baru penting di periode ini?',
              'Rekomendasi budget komisi untuk 7 hari ke depan',
            ]}
            buildPrompt={(mode) => {
              if (!data?.metrics) return ''
              const channelLabel = CHANNELS.find((c) => c.id === channel)?.label || channel
              const orderLabel = ORDER_TYPES.find((item) => item.id === orderType)?.label || orderType
              const metricLines = cards.map((card) => `- ${card.label}: ${card.value}`).join('\n')
              const compositionLines = channel === 'AllChannel'
                ? composition.map((row) => (
                  `- ${row.label}: ${fmtRp(row.sales)} (${fmtShare(row.share)})`
                )).join('\n')
                : ''
              const dailyLines = (data.daily || []).slice(-10).map((row) => (
                `- ${row.tanggal}: ${fmtRp(row.sales)}`
              )).join('\n')
              const base = `Kamu adalah analis affiliate AMS Shopee untuk brand Kilap Premium.
Gunakan HANYA angka di bawah. Jangan mengarang metrik. Jangan membulatkan menjadi JT/RB. Tulis angka persis.
Bahasa Indonesia. Gunakan **bold** untuk angka penting.

Periode: ${data.periodLabel || period} (${data.dateStart || '-'} s/d ${data.dateEnd || '-'})
Channel: ${channelLabel}
Tipe pesanan: ${orderLabel}

METRIK UTAMA:
${metricLines}

${compositionLines ? `KOMPOSISI CHANNEL:\n${compositionLines}` : ''}

TREN HARIAN:
${dailyLines || 'Tidak ada.'}`
              if (mode === 'chat') {
                return `${base}

Jawab pertanyaan user berdasarkan data di atas. Jika ditanya di luar data, katakan data tersebut tidak tersedia.`
              }
              return `${base}

Buat laporan singkat berisi:
1. Ringkasan performa AMS
2. Temuan penting (ROI, komisi vs penjualan, channel terkuat/lemah, pembeli baru)
3. 3 rekomendasi konkret untuk tim affiliate
Maksimal 4 paragraf.`
            }}
          />
        </>
      )}
    </div>
  )
}
