'use client'
import { useEffect, useMemo, useState } from 'react'
import dynamic from 'next/dynamic'
import AmsAiPanel from './AmsAiPanel'
import { reportAnalysisFormat } from '../../lib/ai/reportFormat'
import { cachedQuery, peekQuery } from '../../lib/clientQueryCache'
import ExportButtons, { SUMMARY_COLUMNS, summaryRow } from '../../components/ExportButtons'
import { DataReveal, KpiStage, LoadingState } from '../../components/ui'
import { ChartSkeleton } from '../../components/dashboard/chart-card'
import { rangeDayCount } from '../../lib/marketplace/pengunjungPeriode'
import { useAmsFilters } from './useAmsFilters'
const AmsTrendChart = dynamic(
  () => import('./AmsCharts').then((mod) => mod.AmsTrendChart),
  { ssr: false, loading: () => <ChartSkeleton minHeight={320} /> },
)
const AmsCompositionPie = dynamic(
  () => import('./AmsCharts').then((mod) => mod.AmsCompositionPie),
  { ssr: false, loading: () => <ChartSkeleton minHeight={208} /> },
)

const CHANNELS = [
  { id: 'AllChannel', label: 'Semua' },
  { id: 'LiveStreaming', label: 'Shopee Live' },
  { id: 'ShopeeVideo', label: 'Shopee Video' },
  { id: 'SocialMedia', label: 'Media Sosial' },
  { id: 'MetaAds', label: 'Iklan Affiliate Meta' },
]

const COMPOSITION_COLORS = {
  LiveStreaming: 'var(--chart-shopee)',
  ShopeeVideo: 'var(--chart-brand)',
  SocialMedia: 'var(--chart-website)',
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

export default function AmsPanel({ refreshKey }) {
  const {
    period, channel, orderType, customStart, customEnd, patch, hydrated,
  } = useAmsFilters({ page: 'dashboard' })
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retryTick, setRetryTick] = useState(0)
  const filterKey = `${period}|${channel}|${orderType}|${customStart}|${customEnd}|${refreshKey || 0}|${retryTick}`

  useEffect(() => {
    if (!hydrated) return
    let cancelled = false
    async function load() {
      if (period === 'custom' && (!customStart || !customEnd)) {
        setLoading(false)
        return
      }
      if (period === 'month' && !customStart) {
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
        setData({ ...cached, filterKey })
        setLoading(false)
      } else {
        setData(null)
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
        setData({ ...json, filterKey })
      } catch (err) {
        if (!cancelled) setError(err.message || 'Gagal memuat dashboard AMS')
      }
      if (!cancelled) setLoading(false)
    }
    load()
    return () => { cancelled = true }
  }, [period, channel, orderType, customStart, customEnd, refreshKey, hydrated, filterKey])

  const metrics = data?.metrics || {}
  const previous = data?.previous || {}
  const compareDays = rangeDayCount(data?.dateStart, data?.dateEnd)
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
          background: var(--bg-surface);
          border: 1px solid var(--border-default);
          border-radius: 10px;
          padding: 8px 12px;
          min-width: 180px;
        }
        .ams-field-label {
          font-size: 11px;
          color: var(--text-muted);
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
          color: var(--text-primary);
          outline: none;
        }
        .ams-info {
          position: relative;
          display: inline-flex;
        }
        .ams-info-btn {
          width: 16px;
          height: 16px;
          border-radius: 50%;
          border: 1px solid var(--border-default);
          background: var(--bg-surface);
          color: var(--text-muted);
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
          background: var(--bg-surface);
          border: 1px solid var(--border-default);
          border-radius: 10px;
          box-shadow: 0 8px 24px rgba(16,24,40,0.12);
          padding: 12px 16px;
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
          color: var(--text-secondary);
        }
        .ams-info-pop p:last-child { margin-bottom: 0; }
        .ams-info-pop strong { color: var(--text-primary); display: block; margin-bottom: 2px; }
        .ams-dates {
          font-size: 12px;
          color: var(--text-secondary);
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
          background: var(--border-default);
          padding: 4px;
          border-radius: 10px;
          flex-wrap: wrap;
        }
        .ams-tab {
          border: none;
          background: transparent;
          cursor: pointer;
          font-size: 13px;
          padding: 8px 16px;
          border-radius: 8px;
          color: var(--accent-primary);
          font-weight: 500;
        }
        .ams-tab.active {
          background: var(--bg-surface);
          color: var(--accent-primary);
          font-weight: 600;
          box-shadow: 0 1px 2px rgba(37,10,51,0.06);
        }
        .ams-grid {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 16px;
          margin-bottom: 16px;
        }
        .ams-panel {
          padding: 16px 20px;
          margin-bottom: 16px;
        }
        @media (max-width: 1279px) {
          .ams-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        }
        @media (max-width: 767px) {
          .ams-grid { grid-template-columns: minmax(0, 1fr); }
        }
      `}</style>

      <div className="ams-head">
        <div>
          <p style={{ margin: 0, fontSize: 'clamp(22px, 2vw, 28px)', fontWeight: 600, letterSpacing: '-0.02em', color: 'var(--text-primary)', lineHeight: 1.2 }}>Metrik utama</p>
          <p style={{ margin: '4px 0 0', fontSize: 14, lineHeight: 1.5, color: 'var(--text-secondary)' }}>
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
            <select value={orderType} onChange={(e) => patch({ orderType: e.target.value })}>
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
                const month = (data?.last_report_date || data?.dateStart || '').slice(0, 7)
                patch((prev) => ({
                  ...prev,
                  period: next,
                  customStart: next === 'custom'
                    ? (prev.customStart || data?.dateStart || '')
                    : next === 'month'
                      ? (month ? `${month}-01` : prev.customStart)
                      : prev.customStart,
                  customEnd: next === 'custom'
                    ? (prev.customEnd || data?.dateEnd || prev.customEnd || '')
                    : prev.customEnd,
                }))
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
                min={data?.archive_earliest || undefined}
                max={(data?.last_report_date || '').slice(0, 7) || undefined}
                onChange={(e) => patch({ customStart: e.target.value ? `${e.target.value}-01` : '' })}
              />
            </label>
          )}
          {period === 'custom' && (
            <label className="ams-field">
              <span className="ams-field-label">Rentang tanggal</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <input type="date" value={customStart} max={customEnd || data?.last_report_date || undefined} onChange={(e) => patch({ customStart: e.target.value })} />
                <span style={{ color: 'var(--accent-primary)' }}>-</span>
                <input type="date" value={customEnd} min={customStart || undefined} max={data?.last_report_date || undefined} onChange={(e) => patch({ customEnd: e.target.value })} />
              </div>
            </label>
          )}
        </div>
      </div>

      <p style={{
        margin: '0 0 14px',
        fontSize: 12,
        color: 'var(--accent-primary)',
        lineHeight: 1.45,
      }}>
        AMS API 3 bulan terakhir
        {data?.source === 'archive' ? ' · arsip lokal' : ''}
        {data?.source === 'archive-empty' ? ' · bulan ini tidak ada di arsip' : ''}
      </p>

      <div className="ams-tabs">
        <div className="ams-tablist">
          {CHANNELS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`ams-tab${channel === item.id ? ' active' : ''}`}
              onClick={() => patch({ channel: item.id })}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ fontSize: 12, color: 'var(--accent-primary)' }}>
            Terakhir diperbarui: {fmtWibDateTime(data?.last_sync_at) || (data?.last_report_date ? `${fmtIdDate(data.last_report_date)} (GMT +07)` : '-')}
          </span>
        </div>
      </div>

      {error && (
        <div className="widget-retry-row">
          <p style={{ margin: 0, color: 'var(--status-negative)', fontSize: 13 }}>{error}</p>
          <button type="button" className="widget-retry" onClick={() => setRetryTick((n) => n + 1)}>
            Coba lagi
          </button>
        </div>
      )}
      {channel === 'MetaAds' && data && data.channel_supported === false && (
        <p style={{
          margin: '0 0 12px',
          padding: '10px 12px',
          background: 'var(--bg-elevated)',
          border: '1px solid var(--border-default)',
          borderRadius: 10,
          fontSize: 13,
          color: 'var(--text-secondary)',
          lineHeight: 1.5,
        }}>
          Tab <b>Iklan Affiliate Meta</b> sudah mengikuti AMS Seller Centre.
          Open API AMS saat ini belum mengirim channel ini, jadi metrik di sini tetap 0
          sampai Shopee menambahkan datanya ke API. Campaign Meta Ads tetap bisa dikelola di
          Seller Centre → Affiliate Marketing Solution → Affiliate Ads.
        </p>
      )}

      <AmsAiPanel
        title="Analisis affiliate"
        subtitle={[data?.periodLabel, CHANNELS.find((c) => c.id === channel)?.label].filter(Boolean).join(' · ')}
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

${reportAnalysisFormat({
  reportName: 'Affiliate Shopee',
  highlight: 'Cakup penjualan, komisi, ROI, pembeli baru, dan komposisi channel bila ada.',
  issue: 'Bandingkan channel atau metrik yang tidak seimbang. Jangan membulatkan angka menjadi JT atau RB.',
})}`
        }}
      />

      <DataReveal
        loading={loading}
        keepContent={Boolean(data) && data.filterKey === filterKey}
        skeleton={<LoadingState label="Memuat metrik AMS..." />}
      >
        <>
          <div style={{ opacity: loading ? 0.65 : 1 }}>
            <KpiStage
              days={compareDays}
              lead={cards[0]}
              items={cards.slice(1)}
            />
          </div>

          <AmsTrendChart
            data={chartData}
            empty={chartData.length === 0}
            legend={(
              <ExportButtons
                filename={`ams-rekap-${data?.dateStart || ''}-${data?.dateEnd || ''}`}
                sheets={[
                  {
                    name: 'Ringkasan',
                    columns: SUMMARY_COLUMNS,
                    rows: cards.map((card) => summaryRow(
                      card.label,
                      metrics[card.key],
                      previous[card.key],
                      card.growth,
                    )),
                  },
                  {
                    name: 'Harian',
                    columns: [
                      { key: 'tanggal', label: 'Tanggal' },
                      { key: 'sales', label: 'Penjualan' },
                      { key: 'items', label: 'Produk terjual' },
                      { key: 'orders', label: 'Pesanan' },
                      { key: 'clicks', label: 'Klik' },
                      { key: 'commission', label: 'Estimasi komisi' },
                      { key: 'roi', label: 'ROI' },
                      { key: 'buyers', label: 'Total pembeli' },
                      { key: 'newBuyers', label: 'Pembeli baru' },
                    ],
                    rows: data?.daily || [],
                  },
                  {
                    name: 'Komposisi',
                    columns: [
                      { key: 'label', label: 'Channel' },
                      { key: 'sales', label: 'Penjualan' },
                      { key: 'items', label: 'Produk terjual' },
                      { key: 'orders', label: 'Pesanan' },
                      { key: 'clicks', label: 'Klik' },
                      { key: 'commission', label: 'Estimasi komisi' },
                      { key: 'roi', label: 'ROI' },
                      { key: 'buyers', label: 'Total pembeli' },
                      { key: 'newBuyers', label: 'Pembeli baru' },
                      { key: 'share', label: 'Share %', value: (row) => Number((((Number(row.share) || 0) * 100).toFixed(2))) },
                    ],
                    rows: composition,
                  },
                ]}
                disabled={loading || !data}
              />
            )}
          />

          {channel === 'AllChannel' && (
          <div className="ams-panel">
            <p style={{ margin: '0 0 16px', fontSize: 15, fontWeight: 600, color: 'var(--text-primary)' }}>
              Komposisi Platform
            </p>
            {composition.every((row) => !row.sales) ? (
              <p style={{ margin: 0, color: 'var(--accent-primary)', fontSize: 13 }}>
                Komposisi channel belum tersedia untuk filter ini.
              </p>
            ) : (
              <div style={{
                display: 'flex',
                alignItems: 'center',
                gap: 28,
                flexWrap: 'wrap',
              }}>
                <div className="ams-composition-chart">
                  <AmsCompositionPie composition={composition} colors={COMPOSITION_COLORS} />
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
                    <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 500 }}>Penjualan</span>
                    <span style={{
                      fontSize: 13,
                      fontWeight: 600,
                      color: 'var(--text-primary)',
                      fontVariantNumeric: 'tabular-nums',
                      lineHeight: 1.3,
                    }}>
                      {fmtRp(composition.reduce((sum, row) => sum + (Number(row.sales) || 0), 0))}
                    </span>
                  </div>
                </div>
                <div className="ams-composition-legend" style={{ flex: 1, display: 'grid', gap: 12 }}>
                  {composition.map((row) => (
                    <div key={row.id} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <span style={{
                        width: 10,
                        height: 10,
                        borderRadius: '50%',
                        background: COMPOSITION_COLORS[row.id] || 'var(--accent-hover)',
                        flexShrink: 0,
                      }} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <p style={{ margin: 0, fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)' }}>{row.label}</p>
                        <p style={{ margin: 0, fontSize: 12, color: 'var(--accent-primary)', fontVariantNumeric: 'tabular-nums' }}>
                          {fmtRp(row.sales)}
                        </p>
                      </div>
                      <span style={{
                        fontSize: 13,
                        fontWeight: 600,
                        color: 'var(--text-primary)',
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
        </>
      </DataReveal>
    </div>
  )
}
