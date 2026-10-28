'use client'
import { Fragment, useEffect, useMemo, useState } from 'react'
import AmsAiPanel from './AmsAiPanel'
import AmsNav from './AmsNav'
import { cachedFetchJson, peekQuery } from '../../lib/clientQueryCache'
import { shopeeVideoWatchUrl } from '../../lib/shopeeVideo'

const ORDER_TYPES = [
  { id: 'ConfirmedOrder', label: 'Pesanan Dikonfirmasi' },
  { id: 'PlacedOrder', label: 'Pesanan Dibuat' },
]

const ALL_CHANNELS = [
  { id: 'AllChannel', label: 'Semua' },
  { id: 'LiveStreaming', label: 'Shopee Live' },
  { id: 'ShopeeVideo', label: 'Shopee Video' },
  { id: 'SocialMedia', label: 'Media Sosial' },
  { id: 'MetaAds', label: 'Iklan Affiliate Meta' },
]

const CONTENT_CHANNELS = [
  { id: 'ShopeeVideo', label: 'Shopee Video' },
  { id: 'LiveStreaming', label: 'Shopee Live' },
]

const PERIODS = [
  { id: 'today', label: 'Hari Ini' },
  { id: 'yesterday', label: 'Kemarin' },
  { id: '7d', label: '7 Hari Terakhir' },
  { id: '14d', label: '14 Hari Terakhir' },
  { id: 'month', label: 'Per Bulan' },
  { id: 'custom', label: 'Custom' },
]

function fmtNum(value) {
  if (value == null || value === '' || value === '--') return '-'
  const n = Number(value)
  if (!Number.isFinite(n)) return String(value)
  return n.toLocaleString('id-ID', { maximumFractionDigits: 0 })
}

function fmtRp(value) {
  if (value == null || value === '' || value === '--') return '-'
  const n = Number(value)
  if (!Number.isFinite(n)) return String(value)
  return 'Rp ' + n.toLocaleString('id-ID', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })
}

function fmtRoi(value) {
  if (value == null || value === '' || value === '--') return '-'
  const n = Number(value)
  if (!Number.isFinite(n)) return String(value)
  return n.toLocaleString('id-ID', { minimumFractionDigits: 0, maximumFractionDigits: 2 })
}

function fmtDate(iso) {
  if (!iso) return ''
  const [y, m, d] = String(iso).split('-')
  return `${d}-${m}-${y}`
}

function fmtUnix(ts) {
  if (!ts) return '-'
  const date = new Date(Number(ts) * 1000)
  if (Number.isNaN(date.getTime())) return '-'
  return date.toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })
}

function fmtAmsDateTime(ts) {
  if (!ts) return '-'
  const date = new Date(Number(ts) * 1000)
  if (Number.isNaN(date.getTime())) return '-'
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date)
  const pick = (type) => parts.find((part) => part.type === type)?.value || ''
  return `${pick('day')}-${pick('month')}-${pick('year')} ${pick('hour')}:${pick('minute')}`
}

function contentWatchUrl(row) {
  if (row?.watch_url) return row.watch_url
  return shopeeVideoWatchUrl(row)
}

function contentCoverUrl(row) {
  if (row?.cover_url) return row.cover_url
  if (!row?.content_id || row.channel === 'LiveStreaming') return ''
  const params = new URLSearchParams({
    content_id: String(row.content_id),
    username: String(row.affiliate_username || ''),
  })
  return `/api/shopee-video-cover?${params.toString()}`
}

function affiliateProfileUrl(row) {
  const user = String(row?.affiliate_username || '').trim()
  if (!user) return ''
  return `https://shopee.co.id/${encodeURIComponent(user)}`
}

function avatarColor(name) {
  const colors = ['#EE4D2D', '#2F6FED', '#16A34A', '#D97706', '#7C3AED', '#0F766E']
  const value = String(name || '')
  let hash = 0
  for (let i = 0; i < value.length; i += 1) hash = (hash + value.charCodeAt(i)) % colors.length
  return colors[hash]
}

function VideoThumb({ row }) {
  const live = row.channel === 'LiveStreaming'
  const coverSrc = contentCoverUrl(row)
  const [failed, setFailed] = useState(live || !coverSrc)
  const wrap = {
    width: 48,
    height: 72,
    borderRadius: 8,
    overflow: 'hidden',
    position: 'relative',
    flexShrink: 0,
    background: live ? '#FEE2E2' : '#FFF1EC',
    border: `1px solid ${live ? '#FECACA' : '#FFD8C8'}`,
  }

  if (failed) {
    return (
      <div style={{
        ...wrap,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: '#EE4D2D',
        fontSize: 14,
      }}>
        {live ? '●' : '▶'}
      </div>
    )
  }

  return (
    <div style={wrap}>
      <img
        src={coverSrc}
        alt=""
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
      />
      <div style={{
        position: 'absolute',
        inset: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'linear-gradient(180deg, transparent 45%, rgba(0,0,0,.38))',
        color: '#fff',
        fontSize: 11,
        pointerEvents: 'none',
        textShadow: '0 1px 2px rgba(0,0,0,.45)',
      }}>
        ▶
      </div>
    </div>
  )
}

function renderContentCell(row) {
  const live = row.channel === 'LiveStreaming'
  const url = contentWatchUrl(row)
  const thumb = <VideoThumb row={row} />
  return (
    <div style={{ display: 'flex', gap: 10, minWidth: 260, alignItems: 'flex-start' }}>
      {url ? (
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          onClick={(event) => event.stopPropagation()}
          title={live ? 'Buka live' : 'Buka video'}
          style={{ display: 'block', flexShrink: 0 }}
        >
          {thumb}
        </a>
      ) : thumb}
      <div>
        <div style={{ fontWeight: 600, lineHeight: 1.35, color: '#111827' }}>
          {row.content_title || '-'}
        </div>
        <div style={{
          marginTop: 4,
          display: 'inline-flex',
          alignItems: 'center',
          gap: 4,
          background: live ? '#FEF2F2' : '#FFF7ED',
          color: live ? '#B91C1C' : '#C2410C',
          borderRadius: 999,
          padding: '2px 8px',
          fontSize: 11,
          fontWeight: 600,
        }}>
          {live ? 'Shopee Live' : 'Shopee Video'}
        </div>
        <div style={{ marginTop: 4, fontSize: 11, color: '#9CA3AF' }}>
          {live ? 'Dimulai pada' : 'Diposting pada'}: {fmtAmsDateTime(row.post_time)}
        </div>
      </div>
    </div>
  )
}

function renderAffiliateInfo(row) {
  const name = row.affiliate_name || '-'
  const user = row.affiliate_username || ''
  const profile = affiliateProfileUrl(row)
  const body = (
    <div style={{ display: 'flex', gap: 10, alignItems: 'center', minWidth: 160 }}>
      <div style={{
        width: 36,
        height: 36,
        borderRadius: '50%',
        background: avatarColor(name),
        color: '#fff',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: 14,
        fontWeight: 700,
        flexShrink: 0,
      }}>
        {String(name).charAt(0).toUpperCase()}
      </div>
      <div>
        <div style={{ fontWeight: 600, color: '#111827', lineHeight: 1.3 }}>{name}</div>
        {user ? (
          <div style={{ fontSize: 12, color: '#6B7280', marginTop: 2 }}>{user}</div>
        ) : null}
      </div>
    </div>
  )
  if (!profile) return body
  return (
    <a href={profile} target="_blank" rel="noreferrer" style={{ textDecoration: 'none' }}>
      {body}
    </a>
  )
}

function renderContentAction(row) {
  const url = contentWatchUrl(row)
  if (!url) return '-'
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      onClick={(event) => event.stopPropagation()}
      style={{
        color: '#2F6FED',
        fontWeight: 600,
        fontSize: 13,
        textDecoration: 'none',
        whiteSpace: 'nowrap',
      }}
    >
      {row.channel === 'LiveStreaming' ? 'Lihat Live' : 'Lihat Video'}
    </a>
  )
}

function channelLabel(id) {
  return [...ALL_CHANNELS, ...CONTENT_CHANNELS].find((c) => c.id === id)?.label || id || '-'
}

function parseSortValue(row, key) {
  const value = row?.[key]
  if (value == null || value === '' || value === '--') return null
  const n = Number(value)
  return Number.isFinite(n) ? n : String(value).toLowerCase()
}

function sortRows(rows, sortKey, dir) {
  if (!sortKey) return rows
  const copy = [...rows]
  copy.sort((a, b) => {
    const av = parseSortValue(a, sortKey)
    const bv = parseSortValue(b, sortKey)
    if (av == null && bv == null) return 0
    if (av == null) return 1
    if (bv == null) return -1
    if (typeof av === 'number' && typeof bv === 'number') {
      return dir === 'asc' ? av - bv : bv - av
    }
    return dir === 'asc' ? String(av).localeCompare(String(bv)) : String(bv).localeCompare(String(av))
  })
  return copy
}

const CONFIG = {
  product: {
    title: 'Performa Produk',
    hint: 'Cari nama produk atau Item ID. Klik judul kolom untuk mengurutkan.',
    placeholder: 'Cari produk atau Item ID…',
    channels: ALL_CHANNELS,
    defaultChannel: 'AllChannel',
    showOrderType: true,
    columns: [
      { key: 'item_name', label: 'Produk', sticky: true, render: renderProductCell },
      { key: 'item_id', label: 'Item ID' },
      { key: 'sales', label: 'Penjualan', align: 'right', format: fmtRp },
      { key: 'items_sold', label: 'Terjual', align: 'right', format: fmtNum },
      { key: 'orders', label: 'Pesanan', align: 'right', format: fmtNum },
      { key: 'clicks', label: 'Klik', align: 'right', format: fmtNum },
      { key: 'est_commission', label: 'Est. Komisi', align: 'right', format: fmtRp },
      { key: 'roi', label: 'ROI', align: 'right', format: fmtRoi },
      { key: 'total_buyers', label: 'Pembeli', align: 'right', format: fmtNum },
      { key: 'new_buyers', label: 'Pembeli Baru', align: 'right', format: fmtNum },
    ],
  },
  affiliate: {
    title: 'Performa Affiliate',
    hint: 'Cari nama, username, atau Affiliate ID. Klik judul kolom untuk mengurutkan.',
    placeholder: 'Cari nama, username, atau Affiliate ID…',
    channels: ALL_CHANNELS,
    defaultChannel: 'AllChannel',
    showOrderType: true,
    columns: [
      { key: 'affiliate_name', label: 'Affiliate', sticky: true },
      { key: 'affiliate_username', label: 'Username' },
      { key: 'affiliate_id', label: 'ID' },
      { key: 'sales', label: 'Penjualan', align: 'right', format: fmtRp },
      { key: 'items_sold', label: 'Terjual', align: 'right', format: fmtNum },
      { key: 'orders', label: 'Pesanan', align: 'right', format: fmtNum },
      { key: 'clicks', label: 'Klik', align: 'right', format: fmtNum },
      { key: 'est_commission', label: 'Est. Komisi', align: 'right', format: fmtRp },
      { key: 'roi', label: 'ROI', align: 'right', format: fmtRoi },
      { key: 'total_buyers', label: 'Pembeli', align: 'right', format: fmtNum },
      { key: 'new_buyers', label: 'Pembeli Baru', align: 'right', format: fmtNum },
    ],
  },
  content: {
    title: 'Performa Konten',
    hint: 'Lihat Video membuka Shopee Video atau Shopee Live. Facebook dan Instagram tidak tersedia di API konten.',
    placeholder: 'Cari judul, affiliate, atau ID…',
    channels: CONTENT_CHANNELS,
    defaultChannel: 'ShopeeVideo',
    showOrderType: true,
    columns: [
      { key: 'content_title', label: 'Info Konten', sticky: true, render: renderContentCell },
      { key: 'affiliate_name', label: 'Informasi Affiliate', wrap: true, render: renderAffiliateInfo },
      { key: 'products', label: 'Produk', align: 'right', format: fmtNum },
      { key: 'views', label: 'Dilihat', align: 'right', format: fmtNum },
      { key: 'likes', label: 'Suka', align: 'right', format: fmtNum },
      { key: 'comments', label: 'Komentar', align: 'right', format: fmtNum },
      { key: 'sales', label: 'Penjualan', align: 'right', format: fmtRp },
      { key: 'orders', label: 'Pesanan', align: 'right', format: fmtNum },
      { key: 'items_sold', label: 'Produk Terjual', align: 'right', format: fmtNum },
      { key: 'aksi', label: 'Aksi', render: renderContentAction },
    ],
  },
  commission: {
    title: 'Performa Komisi',
    hint: 'Cari nomor pesanan, nama produk, atau Item ID. Klik baris untuk melihat rincian item.',
    placeholder: 'Cari nomor pesanan, produk, atau Item ID…',
    channels: [],
    defaultChannel: 'AllChannel',
    showOrderType: false,
    showCommissionFilters: true,
    columns: [
      { key: 'order_sn', label: 'Pesanan', sticky: true },
      { key: 'place_order_time', label: 'Waktu Pesan' },
      { key: 'affiliate_name', label: 'Affiliate' },
      { key: 'affiliate_username', label: 'Username' },
      { key: 'channel', label: 'Channel' },
      { key: 'order_status', label: 'Status' },
      { key: 'verified_status', label: 'Verifikasi' },
      { key: 'item_summary', label: 'Produk' },
      { key: 'order_brand_commission', label: 'Komisi Pesanan', align: 'right', format: fmtRp },
    ],
  },
}

function normalizeRows(type, list) {
  if (type !== 'commission') return list
  return list.map((order) => {
    const items = Array.isArray(order.items) ? order.items : []
    const names = items.map((item) => item.item_name).filter(Boolean)
    return {
      ...order,
      item_summary: names.length <= 1
        ? (names[0] || '-')
        : `${names[0]} +${names.length - 1} produk`,
      _items: items,
    }
  })
}

function ProductThumb({ url, alt }) {
  const [failed, setFailed] = useState(!url)
  if (failed) {
    return (
      <div style={{
        width: 48,
        height: 48,
        borderRadius: 8,
        background: '#F3E8E1',
        color: '#C4B5A8',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: 11,
        fontWeight: 700,
        flexShrink: 0,
      }}>
        —
      </div>
    )
  }
  return (
    <img
      src={url}
      alt={alt || ''}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      style={{
        width: 48,
        height: 48,
        borderRadius: 8,
        objectFit: 'cover',
        background: '#F3E8E1',
        flexShrink: 0,
        border: '1px solid #F0E4DC',
      }}
    />
  )
}

function renderProductCell(row) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 220 }}>
      <ProductThumb url={row.image_url} alt={row.item_name} />
      <span style={{ lineHeight: 1.35 }}>{row.item_name || '-'}</span>
    </div>
  )
}

function serializeExplorerRows(type, rows) {
  return rows.slice(0, 12).map((row, idx) => {
    if (type === 'product') {
      return `${idx + 1}. ${row.item_name || row.item_id} | penjualan ${fmtRp(row.sales)} | terjual ${fmtNum(row.items_sold)} | pesanan ${fmtNum(row.orders)} | klik ${fmtNum(row.clicks)} | komisi ${fmtRp(row.est_commission)} | ROI ${fmtRoi(row.roi)}`
    }
    if (type === 'affiliate') {
      return `${idx + 1}. ${row.affiliate_name || '-'} (@${row.affiliate_username || '-'}) | penjualan ${fmtRp(row.sales)} | pesanan ${fmtNum(row.orders)} | klik ${fmtNum(row.clicks)} | komisi ${fmtRp(row.est_commission)} | ROI ${fmtRoi(row.roi)}`
    }
    if (type === 'content') {
      return `${idx + 1}. ${row.content_title || row.content_id} | ${channelLabel(row.channel)} | ${row.affiliate_name || '-'} | dilihat ${fmtNum(row.views)} | penjualan ${fmtRp(row.sales)} | pesanan ${fmtNum(row.orders)}`
    }
    return `${idx + 1}. ${row.order_sn || '-'} | ${row.affiliate_name || '-'} | ${row.channel || '-'} | ${row.order_status || '-'} | ${row.verified_status || '-'} | komisi ${fmtRp(row.order_brand_commission)} | ${row.item_summary || '-'}`
  }).join('\n')
}

function explorerQuestions(type) {
  if (type === 'product') {
    return [
      'Produk mana yang ROI-nya paling bagus?',
      'Produk mana yang kliknya banyak tapi penjualannya kecil?',
      'Produk mana yang perlu dinaikkan komisi affiliate?',
    ]
  }
  if (type === 'affiliate') {
    return [
      'Affiliate mana yang paling efisien?',
      'Siapa yang GMV-nya besar tapi ROI-nya rendah?',
      'Siapa yang layak diajak kerja sama lebih dalam?',
    ]
  }
  if (type === 'content') {
    return [
      'Konten mana yang paling menghasilkan penjualan?',
      'Apakah tayangan tinggi selalu berbanding lurus dengan GMV?',
      'Rekomendasi jenis konten yang perlu didorong',
    ]
  }
  return [
    'Channel pesanan mana yang paling banyak komisi?',
    'Ada pola pesanan Invalid atau Unverified?',
    'Affiliate mana yang komisi pesanannya paling besar di halaman ini?',
  ]
}

function cellValue(row, col) {
  if (col.render) return col.render(row)
  if (col.format) return col.format(row[col.key], row)
  const value = row[col.key]
  if (value == null || value === '') return '-'
  return String(value)
}

export default function AmsExplorer({ type }) {
  const config = CONFIG[type]
  const [period, setPeriod] = useState('7d')
  const [channel, setChannel] = useState(config.defaultChannel)
  const [orderType, setOrderType] = useState('ConfirmedOrder')
  const [customStart, setCustomStart] = useState('')
  const [customEnd, setCustomEnd] = useState('')
  const [query, setQuery] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [verifiedStatus, setVerifiedStatus] = useState('')
  const [orderStatus, setOrderStatus] = useState('')
  const [sortKey, setSortKey] = useState(type === 'commission' ? '' : 'sales')
  const [sortDir, setSortDir] = useState('desc')
  const [openRow, setOpenRow] = useState('')
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    const timer = setTimeout(() => {
      const next = query.trim()
      setSearch((prev) => {
        if (prev !== next) setPage(1)
        return next
      })
    }, 350)
    return () => clearTimeout(timer)
  }, [query])

  useEffect(() => {
    setPage(1)
  }, [period, channel, orderType, customStart, customEnd, verifiedStatus, orderStatus])

  useEffect(() => {
    let cancelled = false
    async function load() {
      if (period === 'custom' && (!customStart || !customEnd)) {
        setLoading(false)
        return
      }
      setError('')
      const params = new URLSearchParams({
        type,
        period,
        channel,
        orderType,
        page: String(page),
      })
      if (period === 'month' && customStart) params.set('dateStart', `${customStart.slice(0, 7)}-01`)
      if (period === 'custom' && customStart && customEnd) {
        const start = customStart <= customEnd ? customStart : customEnd
        const end = customStart <= customEnd ? customEnd : customStart
        params.set('dateStart', start)
        params.set('dateEnd', end)
      }
      if (search) params.set('search', search)
      if (verifiedStatus) params.set('verifiedStatus', verifiedStatus)
      if (orderStatus) params.set('orderStatus', orderStatus)
      const url = `/api/shopee-ams-list?${params.toString()}`
      const cached = peekQuery(`fetch:${url}`)
      if (cached) {
        setData(cached)
        setLoading(false)
      } else {
        setLoading(true)
      }
      try {
        const json = await cachedFetchJson(url, { ttl: 90_000 })
        if (cancelled) return
        if (json.error) throw new Error(json.error)
        setData(json)
      } catch (err) {
        if (!cancelled) {
          setError(err.message || 'Gagal memuat data')
          if (!cached) setData(null)
        }
      }
      if (!cancelled) setLoading(false)
    }
    load()
    return () => { cancelled = true }
  }, [type, period, channel, orderType, customStart, customEnd, page, search, verifiedStatus, orderStatus])

  const rows = useMemo(
    () => sortRows(normalizeRows(type, data?.list || []), sortKey, sortDir),
    [data, type, sortKey, sortDir],
  )

  function toggleSort(key) {
    if (sortKey === key) setSortDir((dir) => (dir === 'desc' ? 'asc' : 'desc'))
    else {
      setSortKey(key)
      setSortDir('desc')
    }
  }

  const total = Number(data?.total_count) || 0
  const from = total === 0 ? 0 : (page - 1) * 20 + 1
  const to = Math.min(page * 20, total)

  return (
    <div style={{
      maxWidth: 1280,
      margin: '0 auto',
      padding: '4px 4px 40px',
      fontFamily: 'sans-serif',
    }}>
      <AmsNav />

      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        gap: 16,
        flexWrap: 'wrap',
        marginBottom: 14,
        alignItems: 'flex-end',
      }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 800, color: '#111827' }}>{config.title}</h1>
          <p style={{ margin: '6px 0 0', fontSize: 13, color: '#6B7280' }}>{config.hint}</p>
        </div>
        {data?.dateStart && (
          <div style={{
            fontSize: 12,
            color: '#6B7280',
            background: '#fff',
            border: '1px solid #F0E4DC',
            borderRadius: 10,
            padding: '8px 12px',
          }}>
            {fmtDate(data.dateStart)} — {fmtDate(data.dateEnd)}
            {total ? ` · ${total.toLocaleString('id-ID')} data` : ''}
          </div>
        )}
      </div>

      <div style={{
        display: 'flex',
        gap: 10,
        flexWrap: 'wrap',
        marginBottom: 12,
        alignItems: 'stretch',
      }}>
        <label style={fieldStyle({ flex: '1 1 280px', minWidth: 240 })}>
          <span style={labelStyle}>Cari</span>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={config.placeholder}
            style={inputStyle}
          />
        </label>
        <label style={fieldStyle()}>
          <span style={labelStyle}>Periode</span>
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
            style={inputStyle}
          >
            {PERIODS.map((item) => (
              <option key={item.id} value={item.id}>{item.label}</option>
            ))}
          </select>
        </label>
        {period === 'month' && (
          <label style={fieldStyle()}>
            <span style={labelStyle}>Bulan</span>
            <input
              type="month"
              value={(customStart || data?.dateStart || '').slice(0, 7)}
              max={(data?.last_report_date || '').slice(0, 7) || undefined}
              onChange={(e) => setCustomStart(e.target.value ? `${e.target.value}-01` : '')}
              style={inputStyle}
            />
          </label>
        )}
        {period === 'custom' && (
          <>
            <label style={fieldStyle()}>
              <span style={labelStyle}>Dari</span>
              <input
                type="date"
                value={customStart}
                max={customEnd || data?.last_report_date || undefined}
                onChange={(e) => setCustomStart(e.target.value)}
                style={inputStyle}
              />
            </label>
            <label style={fieldStyle()}>
              <span style={labelStyle}>Sampai</span>
              <input
                type="date"
                value={customEnd}
                min={customStart || undefined}
                max={data?.last_report_date || undefined}
                onChange={(e) => setCustomEnd(e.target.value)}
                style={inputStyle}
              />
            </label>
          </>
        )}
        {config.showOrderType && (
          <label style={fieldStyle()}>
            <span style={labelStyle}>Tipe Pesanan</span>
            <select value={orderType} onChange={(e) => setOrderType(e.target.value)} style={inputStyle}>
              {ORDER_TYPES.map((item) => (
                <option key={item.id} value={item.id}>{item.label}</option>
              ))}
            </select>
          </label>
        )}
        {config.showCommissionFilters && (
          <>
            <label style={fieldStyle()}>
              <span style={labelStyle}>Status Pesanan</span>
              <select value={orderStatus} onChange={(e) => setOrderStatus(e.target.value)} style={inputStyle}>
                <option value="">Semua</option>
                <option value="Unpaid">Belum Bayar</option>
                <option value="Pending">Pending</option>
                <option value="Completed">Selesai</option>
                <option value="Cancelled">Dibatalkan</option>
              </select>
            </label>
            <label style={fieldStyle()}>
              <span style={labelStyle}>Verifikasi</span>
              <select value={verifiedStatus} onChange={(e) => setVerifiedStatus(e.target.value)} style={inputStyle}>
                <option value="">Semua</option>
                <option value="Unverified">Belum diverifikasi</option>
                <option value="Valid">Valid</option>
                <option value="Invalid">Tidak valid</option>
              </select>
            </label>
          </>
        )}
      </div>

      {config.channels.length > 0 && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
          {config.channels.map((item) => {
            const active = channel === item.id
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setChannel(item.id)}
                style={{
                  border: active ? '1px solid #EE4D2D' : '1px solid #E5E7EB',
                  background: active ? '#FFF4F0' : '#fff',
                  color: active ? '#EE4D2D' : '#4B5563',
                  borderRadius: 20,
                  padding: '7px 14px',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {item.label}
              </button>
            )
          })}
        </div>
      )}
      {channel === 'MetaAds' && type !== 'content' && (
        <p style={{ margin: '-4px 0 12px', fontSize: 12, color: '#6B7280', lineHeight: 1.45 }}>
          Filter <b>Iklan Affiliate Meta</b> mengikuti tab AMS Seller Centre.
          Open API saat ini belum mengirim daftar produk/affiliate khusus channel ini, jadi tabel bisa kosong.
        </p>
      )}
      {type === 'content' && (
        <p style={{ margin: '-4px 0 12px', fontSize: 12, color: '#6B7280', lineHeight: 1.45 }}>
          Shopee Video menampilkan thumbnail dan bisa dibuka lewat <b>Lihat Video</b>.
          Shopee Live dibuka lewat <b>Lihat Live</b>.
          Postingan Facebook/Instagram tampil di Seller Centre, tapi Open API AMS tidak mengirim daftar konten itu.
          Penjualan dari media sosial tetap ada di <b>Metrik Utama → Media Sosial</b> dan channel pesanan di <b>Performa Komisi</b>.
        </p>
      )}

      <div style={{
        background: '#fff',
        border: '1px solid #F0E4DC',
        borderRadius: 14,
        overflow: 'hidden',
      }}>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 980 }}>
            <thead>
              <tr>
                {config.columns.map((col) => (
                  <th
                    key={col.key}
                    onClick={() => toggleSort(col.key)}
                    style={{
                      textAlign: col.align || 'left',
                      fontSize: 11,
                      fontWeight: 700,
                      color: '#6B7280',
                      padding: '12px 14px',
                      borderBottom: '1px solid #F3E8E1',
                      background: '#FFF8F5',
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                      position: col.sticky ? 'sticky' : undefined,
                      left: col.sticky ? 0 : undefined,
                      zIndex: col.sticky ? 2 : 1,
                    }}
                  >
                    {col.label}
                    {sortKey === col.key ? (sortDir === 'desc' ? ' ↓' : ' ↑') : ''}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading && (
                <tr>
                  <td colSpan={config.columns.length} style={emptyCell}>Memuat data AMS…</td>
                </tr>
              )}
              {!loading && error && (
                <tr>
                  <td colSpan={config.columns.length} style={{ ...emptyCell, color: '#991B1B' }}>{error}</td>
                </tr>
              )}
              {!loading && !error && rows.length === 0 && (
                <tr>
                  <td colSpan={config.columns.length} style={emptyCell}>
                    Tidak ada data untuk filter ini. Coba ubah periode, channel, atau kata kunci.
                  </td>
                </tr>
              )}
              {!loading && !error && rows.map((row, idx) => {
                const id = String(row.item_id || row.affiliate_id || row.content_id || row.order_sn || idx)
                const opened = openRow === id
                return (
                  <Fragment key={id}>
                    <tr
                      onClick={() => type === 'commission' && setOpenRow(opened ? '' : id)}
                      style={{
                        background: idx % 2 ? '#FFFBFA' : '#fff',
                        cursor: type === 'commission' ? 'pointer' : 'default',
                      }}
                    >
                      {config.columns.map((col) => (
                        <td
                          key={col.key}
                          style={{
                            padding: '12px 14px',
                            fontSize: 13,
                            color: '#111827',
                            textAlign: col.align || 'left',
                            borderBottom: '1px solid #F6EEE9',
                            whiteSpace: col.sticky || col.wrap ? 'normal' : 'nowrap',
                            maxWidth: col.sticky ? 380 : undefined,
                            position: col.sticky ? 'sticky' : undefined,
                            left: col.sticky ? 0 : undefined,
                            background: idx % 2 ? '#FFFBFA' : '#fff',
                            fontWeight: col.sticky ? 600 : 400,
                          }}
                        >
                          {cellValue(row, col)}
                        </td>
                      ))}
                    </tr>
                    {type === 'commission' && opened && (
                      <tr>
                        <td colSpan={config.columns.length} style={{ padding: 0, background: '#F8FAFC' }}>
                          <div style={{ padding: '12px 16px 16px' }}>
                            {(row._items || []).length === 0 ? (
                              <p style={{ margin: 0, fontSize: 12, color: '#6B7280' }}>Tidak ada rincian item.</p>
                            ) : (
                              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                                <thead>
                                  <tr>
                                    {['Produk', 'Qty', 'Nilai', 'Komisi', 'Rate Affiliate', 'Fee Seller'].map((h) => (
                                      <th key={h} style={{ textAlign: 'left', fontSize: 11, color: '#6B7280', padding: '6px 8px' }}>{h}</th>
                                    ))}
                                  </tr>
                                </thead>
                                <tbody>
                                  {row._items.map((item, itemIdx) => (
                                    <tr key={`${id}-${item.item_id || itemIdx}`}>
                                      <td style={detailCell}>{item.item_name || item.item_id || '-'}</td>
                                      <td style={detailCell}>{fmtNum(item.qty)}</td>
                                      <td style={detailCell}>{fmtRp(item.purchase_value)}</td>
                                      <td style={detailCell}>{fmtRp(item.item_brand_commission)}</td>
                                      <td style={detailCell}>{item.item_brand_commission_rate_to_affiliate || '-'}</td>
                                      <td style={detailCell}>{fmtRp(item.seller_service_fee)}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
        </div>

        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 12,
          flexWrap: 'wrap',
          padding: '12px 16px',
          borderTop: '1px solid #F3E8E1',
        }}>
          <span style={{ fontSize: 12, color: '#6B7280' }}>
            {loading ? 'Memuat…' : total ? `Menampilkan ${from.toLocaleString('id-ID')}–${to.toLocaleString('id-ID')} dari ${total.toLocaleString('id-ID')}` : 'Tidak ada baris'}
          </span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" disabled={page <= 1 || loading} onClick={() => setPage((n) => Math.max(1, n - 1))} style={pageBtn}>
              Sebelumnya
            </button>
            <span style={{ fontSize: 12, color: '#4B5563', padding: '8px 4px' }}>Halaman {page}</span>
            <button type="button" disabled={!data?.has_more || loading} onClick={() => setPage((n) => n + 1)} style={pageBtn}>
              Berikutnya
            </button>
          </div>
        </div>
      </div>

      <AmsAiPanel
        title={`Ringkasan AI — ${config.title}`}
        subtitle={`${data?.periodLabel || ''} · ${fmtDate(data?.dateStart)} – ${fmtDate(data?.dateEnd)} · ${total.toLocaleString('id-ID')} data`}
        emptyHint={`laporan ${config.title.toLowerCase()}, temuan dari tabel, dan rekomendasi dari AI`}
        disabled={loading || !rows.length}
        contextKey={`${type}-${period}-${channel}-${orderType}-${page}-${search}-${verifiedStatus}-${orderStatus}-${data?.dateStart || ''}`}
        sampleQuestions={explorerQuestions(type)}
        buildPrompt={(mode) => {
          if (!rows.length) return ''
          const orderLabel = ORDER_TYPES.find((item) => item.id === orderType)?.label || orderType
          const channelName = [...ALL_CHANNELS, ...CONTENT_CHANNELS].find((item) => item.id === channel)?.label || channel
          const base = `Kamu adalah analis affiliate AMS Shopee untuk brand Kilap Premium.
Gunakan HANYA data di bawah. Jangan mengarang. Jangan membulatkan menjadi JT/RB.
Bahasa Indonesia. Gunakan **bold** untuk angka penting.

Laporan: ${config.title}
Periode: ${data?.periodLabel || period} (${data?.dateStart || '-'} s/d ${data?.dateEnd || '-'})
Channel: ${type === 'commission' ? 'semua channel pesanan' : channelName}
Tipe pesanan: ${type === 'commission' ? '-' : orderLabel}
${search ? `Filter cari: ${search}\n` : ''}Total data: ${total}
Halaman ini: ${rows.length} baris

DATA HALAMAN:
${serializeExplorerRows(type, rows)}`
          if (mode === 'chat') {
            return `${base}

Jawab pertanyaan user berdasarkan data di atas. Jika ditanya di luar data halaman ini, katakan data tersebut tidak tampil di halaman saat ini.`
          }
          return `${base}

Buat laporan singkat berisi:
1. Ringkasan performa
2. Temuan dari baris teratas/terlemah
3. 3 rekomendasi konkret
Maksimal 4 paragraf.`
        }}
      />
    </div>
  )
}

const emptyCell = {
  padding: '48px 16px',
  textAlign: 'center',
  color: '#6B7280',
  fontSize: 13,
}

const detailCell = {
  padding: '6px 8px',
  fontSize: 12,
  color: '#111827',
}

const pageBtn = {
  border: '1px solid #E5E7EB',
  background: '#fff',
  borderRadius: 8,
  padding: '7px 12px',
  fontSize: 12,
  fontWeight: 600,
  color: '#374151',
  cursor: 'pointer',
}

function fieldStyle(extra = {}) {
  return {
    display: 'flex',
    flexDirection: 'column',
    gap: 4,
    background: '#fff',
    border: '1px solid #E6E8EC',
    borderRadius: 10,
    padding: '8px 12px',
    minWidth: 170,
    ...extra,
  }
}

const labelStyle = { fontSize: 11, color: '#8B919A', fontWeight: 500 }
const inputStyle = {
  border: 'none',
  background: 'transparent',
  fontSize: 13,
  fontWeight: 600,
  color: '#111827',
  outline: 'none',
  width: '100%',
}
