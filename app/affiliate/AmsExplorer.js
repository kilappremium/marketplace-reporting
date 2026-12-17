'use client'
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import AmsAiPanel from './AmsAiPanel'
import { reportAnalysisFormat } from '../../lib/ai/reportFormat'
import AmsNav from './AmsNav'
import ContentDetailModal from './ContentDetailModal'
import CreatorDailyPanel from './CreatorDailyPanel'
import { cachedFetchJson, invalidateQueries, peekQuery } from '../../lib/clientQueryCache'
import { shopeeVideoWatchUrl } from '../../lib/shopeeVideo'
import { useAmsFilters } from './useAmsFilters'
import { KpiStage } from '../../components/ui'
import { ExportMenu } from '../../components/ExportButtons'
import { SearchField, SortMark, PaginationBar, TableScroll, TableSkeleton } from '../../components/dashboard/data-table'
import { DataReveal } from '../../components/data-reveal'
import { MotionRow, useRankHighlight } from '../../components/motion-row'
import { ChannelSegment, FilterPill, FilterToolbar, FilterToolbarRow } from '../../components/dashboard/filter-toolbar'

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
  { id: 'Facebook', label: 'Facebook' },
  { id: 'Instagram', label: 'Instagram' },
]

function isSocialContent(channel) {
  return channel === 'Instagram' || channel === 'Facebook'
}

const PAGE_SIZE = 20

function visiblePages(current, last) {
  if (last < 1) return []
  if (last <= 10) return Array.from({ length: last }, (_, i) => i + 1)
  const keep = new Set([1, 2, last - 1, last, current - 1, current, current + 1])
  const nums = [...keep].filter((n) => n >= 1 && n <= last).sort((a, b) => a - b)
  const items = []
  for (const n of nums) {
    if (items.length) {
      const prev = items[items.length - 1]
      if (typeof prev === 'number' && n - prev > 1) items.push('…')
    }
    items.push(n)
  }
  return items
}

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
  const colors = ['var(--brand)']
  const value = String(name || '')
  let hash = 0
  for (let i = 0; i < value.length; i += 1) hash = (hash + value.charCodeAt(i)) % colors.length
  return colors[hash]
}

function paidCreatorOptions(rows) {
  const map = new Map()
  for (const row of rows || []) {
    const username = String(row.username || '').trim()
    if (!username) continue
    const jenis = String(row.jenis || '').toLowerCase().includes('kontrak') ? 'Kontrak' : 'Paid'
    const prev = map.get(username)
    if (!prev) map.set(username, { username, labels: [jenis], channel: row.channel || '' })
    else {
      if (!prev.labels.includes(jenis)) prev.labels.push(jenis)
      if (!prev.channel && row.channel) prev.channel = row.channel
    }
  }
  return [...map.values()].sort((a, b) => a.username.localeCompare(b.username, 'id', { sensitivity: 'base' }))
}

function VideoThumb({ row }) {
  const live = row.channel === 'LiveStreaming'
  const social = isSocialContent(row.channel)
  const coverSrc = contentCoverUrl(row)
  const [failed, setFailed] = useState(live || social || !coverSrc)
  const wrap = {
    width: 48,
    height: 72,
    borderRadius: 8,
    overflow: 'hidden',
    position: 'relative',
    flexShrink: 0,
    background: live ? 'var(--status-negative-bg)' : '#FFF1EC',
    border: `1px solid ${live ? '#F5D0D4' : '#FFD8C8'}`,
  }

  if (failed) {
    return (
      <div style={{
        ...wrap,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: 'var(--text-muted)',
        fontSize: 14,
      }}>
        {row.channel === 'Instagram' ? 'IG' : row.channel === 'Facebook' ? 'f' : live ? '●' : '▶'}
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
        color: '#FFFFFF',
        fontSize: 11,
        pointerEvents: 'none',
        textShadow: '0 1px 2px rgba(0,0,0,.45)',
      }}>
        ▶
      </div>
    </div>
  )
}

function contentBadge(channel) {
  if (channel === 'LiveStreaming') return { bg: 'var(--status-negative-bg)', color: 'var(--status-negative)', label: 'Shopee Live' }
  if (channel === 'Instagram') return { bg: '#FDF2F8', color: '#BE185D', label: 'Instagram' }
  if (channel === 'Facebook') return { bg: '#EFF6FF', color: '#1D4ED8', label: 'Facebook' }
  return { bg: '#FFF7ED', color: 'var(--text-secondary)', label: 'Shopee Video' }
}

function renderContentCell(row) {
  const live = row.channel === 'LiveStreaming'
  const url = contentWatchUrl(row)
  const thumb = <VideoThumb row={row} />
  const badge = contentBadge(row.channel)
  const posted = fmtAmsDateTime(row.post_time)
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
        <div style={{ fontWeight: 600, lineHeight: 1.35, color: 'var(--text-primary)' }}>
          {row.content_title || '-'}
        </div>
        <div style={{
          marginTop: 4,
          display: 'inline-flex',
          alignItems: 'center',
          gap: 4,
          background: badge.bg,
          color: badge.color,
          borderRadius: 8,
          padding: '2px 8px',
          fontSize: 11,
          fontWeight: 600,
        }}>
          {badge.label}
        </div>
        <div style={{ marginTop: 4, fontSize: 11, color: 'var(--text-muted)' }}>
          {live ? 'Dimulai pada' : 'Diposting pada'}: {posted === '-' ? (row.posted_at || '-') : posted}
        </div>
      </div>
    </div>
  )
}

function renderAffiliateInfo(row) {
  const name = row.affiliate_name || '-'
  const user = row.affiliate_username || ''
  const profile = affiliateProfileUrl(row)
  const nameNode = (
    <div style={{ fontWeight: 600, color: 'var(--text-primary)', lineHeight: 1.3 }}>{name}</div>
  )
  return (
    <div style={{ display: 'flex', gap: 10, alignItems: 'center', minWidth: 160 }}>
      <div style={{
        width: 36,
        height: 36,
        borderRadius: '50%',
        background: avatarColor(name),
        color: 'var(--primary-foreground)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: 14,
        fontWeight: 600,
        flexShrink: 0,
      }}>
        {String(name).charAt(0).toUpperCase()}
      </div>
      <div>
        {profile ? (
          <a href={profile} target="_blank" rel="noreferrer" onClick={(event) => event.stopPropagation()} style={{ textDecoration: 'none' }}>
            {nameNode}
          </a>
        ) : nameNode}
        {user ? (
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>{user}</div>
        ) : null}
        {Number(row.ams_social_sales) > 0 ? (
          <div style={{ fontSize: 11, color: 'var(--status-positive)', marginTop: 3 }}>
            AMS Media Sosial kreator: {fmtRp(row.ams_social_sales)}
            {Number(row.ams_social_orders) ? ` · ${fmtNum(row.ams_social_orders)} pesanan` : ''}
          </div>
        ) : null}
        {row._onDetail ? (
          <button
            type="button"
            onClick={(event) => {
              event.preventDefault()
              event.stopPropagation()
              row._onDetail()
            }}
            style={{
              marginTop: 6,
              border: 'none',
              background: 'none',
              padding: 0,
              color: 'var(--accent-hover)',
              fontSize: 12,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Lihat Rincian
          </button>
        ) : null}
      </div>
    </div>
  )
}

const actionLink = {
  color: 'var(--accent-hover)',
  fontWeight: 600,
  fontSize: 13,
  textDecoration: 'none',
  whiteSpace: 'nowrap',
  background: 'none',
  border: 'none',
  padding: 0,
  cursor: 'pointer',
  fontFamily: 'inherit',
  textAlign: 'left',
}

function renderContentAction(row) {
  const url = contentWatchUrl(row)
  const profile = affiliateProfileUrl(row)
  return (
    <div
      style={{ display: 'flex', flexDirection: 'column', gap: 5, alignItems: 'flex-start' }}
      onClick={(event) => event.stopPropagation()}
    >
      {profile ? (
        <a href={profile} target="_blank" rel="noreferrer" style={actionLink}>Kerja Sama</a>
      ) : null}
      {row._onDetail ? (
        <button type="button" onClick={row._onDetail} style={actionLink}>Lihat Rincian</button>
      ) : null}
      {url ? (
        <a href={url} target="_blank" rel="noreferrer" style={actionLink}>
          {row.channel === 'LiveStreaming' ? 'Lihat Live' : isSocialContent(row.channel) ? 'Lihat Iklan' : 'Lihat Video'}
        </a>
      ) : null}
    </div>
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
    title: 'Performa produk',
    hint: 'Cari nama produk atau Item ID. Klik judul kolom untuk mengurutkan.',
    placeholder: 'Cari produk atau Item ID',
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
    title: 'Performa affiliate',
    hint: 'Pilih kreator Paid/Kontrak, atau cari nama, username, atau Affiliate ID.',
    placeholder: 'Cari nama, username, atau Affiliate ID',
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
    title: 'Performa konten',
    hint: 'Shopee Video dan Live dari API AMS. Instagram/Facebook: copy tabel AMS, tempel di kotak, tanpa tombol export.',
    placeholder: 'Cari judul, affiliate, atau ID',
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
    title: 'Performa komisi',
    hint: 'Cari nomor pesanan, nama produk, atau Item ID. Klik baris untuk melihat rincian item.',
    placeholder: 'Cari nomor pesanan, produk, atau Item ID',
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
      <div className="product-thumb" style={{
        width: 48,
        height: 48,
        borderRadius: 8,
        color: 'var(--text-muted)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: 11,
        fontWeight: 600,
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
      className="product-thumb"
      style={{
        width: 48,
        height: 48,
        borderRadius: 8,
        objectFit: 'cover',
        flexShrink: 0,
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
  const {
    period, channel, orderType, customStart, customEnd, patch, hydrated, query: filterQuery,
  } = useAmsFilters({ page: type })
  const setPeriod = (value) => patch({ period: value })
  const setChannel = (value) => patch({ channel: value })
  const setOrderType = (value) => patch({ orderType: value })
  const setCustomStart = (value) => patch({ customStart: value })
  const setCustomEnd = (value) => patch({ customEnd: value })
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
  const [uploading, setUploading] = useState(false)
  const [importMsg, setImportMsg] = useState('')
  const [reloadTick, setReloadTick] = useState(0)
  const [pasteText, setPasteText] = useState('')
  const [detailIndex, setDetailIndex] = useState(-1)
  const [paidCreators, setPaidCreators] = useState([])
  const [paidReady, setPaidReady] = useState(false)
  const [detailCreator, setDetailCreator] = useState(null)
  const fileRef = useRef(null)

  useEffect(() => {
    if (type !== 'affiliate') return undefined
    let cancelled = false
    fetch('/api/affiliate-shopee/sheets?sheet=paid_deal', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : { rows: [] }))
      .then((json) => {
        if (!cancelled) {
          setPaidCreators(paidCreatorOptions(json.rows))
          setPaidReady(true)
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPaidCreators([])
          setPaidReady(true)
        }
      })
    return () => { cancelled = true }
  }, [type])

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
    setDetailIndex(-1)
  }, [period, channel, orderType, customStart, customEnd, verifiedStatus, orderStatus])

  useEffect(() => {
    if (type !== 'content' || !isSocialContent(channel)) return
    if (!['month', 'custom'].includes(period)) {
      const months = data?.months_available || []
      const last = months[months.length - 1]
      setPeriod('month')
      if (last) setCustomStart(`${last}-01`)
      return
    }
    if (period !== 'month') return
    const months = data?.months_available || []
    if (!months.length || (data?.total_count || 0) > 0) return
    const last = months[months.length - 1]
    setCustomStart(`${last}-01`)
  }, [type, channel, period, data])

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
        type,
        period,
        channel,
        orderType,
        page: type === 'affiliate' ? '1' : String(page),
      })
      if (type === 'affiliate') params.set('allPages', '1')
      if (period === 'month' && customStart) params.set('dateStart', `${customStart.slice(0, 7)}-01`)
      if (period === 'custom' && customStart && customEnd) {
        const start = customStart <= customEnd ? customStart : customEnd
        const end = customStart <= customEnd ? customEnd : customStart
        params.set('dateStart', start)
        params.set('dateEnd', end)
      }
      if (search && type !== 'affiliate') params.set('search', search)
      if (verifiedStatus) params.set('verifiedStatus', verifiedStatus)
      if (orderStatus) params.set('orderStatus', orderStatus)
      const social = type === 'content' && isSocialContent(channel)
      const url = social
        ? `/api/ams-social-content?${params.toString()}`
        : `/api/shopee-ams-list?${params.toString()}`
      const cached = social ? null : peekQuery(`fetch:${url}`)
      if (cached) {
        setData(cached)
        setLoading(false)
      } else {
        setData(null)
        setLoading(true)
      }
      try {
        const json = await cachedFetchJson(url, { ttl: social ? 0 : 90_000 })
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
  }, [type, period, channel, orderType, customStart, customEnd, page, search, verifiedStatus, orderStatus, reloadTick, hydrated])

  const allRows = useMemo(() => {
    const ams = sortRows(normalizeRows(type, data?.list || []), sortKey, sortDir)
    if (type !== 'affiliate' || !paidReady) return ams
    if (!paidCreators.length) return []
    const byUser = new Map()
    for (const row of ams) {
      const key = String(row.affiliate_username || '').replace(/^@+/, '').toLowerCase()
      if (key) byUser.set(key, row)
    }
    let list = paidCreators.map((paid) => {
      const amsRow = byUser.get(paid.username.toLowerCase()) || {}
      return {
        ...amsRow,
        affiliate_username: amsRow.affiliate_username || paid.username,
        affiliate_name: amsRow.affiliate_name || paid.username,
        sales: amsRow.sales ?? 0,
        items_sold: amsRow.items_sold ?? 0,
        orders: amsRow.orders ?? 0,
        clicks: amsRow.clicks ?? 0,
        est_commission: amsRow.est_commission ?? 0,
        _paid: paid,
      }
    })
    if (search) {
      const q = search.toLowerCase()
      list = list.filter((row) => (
        String(row.affiliate_username || '').toLowerCase().includes(q)
        || String(row.affiliate_name || '').toLowerCase().includes(q)
        || String(row.affiliate_id || '').includes(search)
      ))
    }
    return sortRows(list, sortKey, sortDir)
  }, [data, type, sortKey, sortDir, paidCreators, paidReady, search])
  const total = type === 'affiliate' ? allRows.length : (Number(data?.total_count) || 0)
  const rows = type === 'affiliate'
    ? allRows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
    : allRows
  const rowIds = rows.map((row, idx) => String(row.id || row.content_id || row.item_id || row.affiliate_id || row.order_sn || idx))
  const risen = useRankHighlight(rowIds)

  async function uploadSocialExcel(file) {
    if (!file) return
    setUploading(true)
    setImportMsg('')
    setError('')
    try {
      const body = new FormData()
      body.append('file', file)
      body.append('channel', channel)
      const res = await fetch('/api/ams-social-content', { method: 'POST', body })
      const json = await res.json()
      if (json.error) throw new Error(json.error)
      const extra = json.content_count
        ? ` AMS ${json.months?.[0] || ''} punya ${json.content_count} konten — tempel halaman berikutnya kalau masih kurang.`
        : ''
      setImportMsg(`Berhasil masuk ${json.imported} konten ${channel}.${extra}`)
      if (json.months?.[0]) {
        setPeriod('month')
        setCustomStart(`${json.months[0]}-01`)
      }
      setReloadTick((n) => n + 1)
    } catch (err) {
      setImportMsg(err.message || 'Gagal unggah Excel.')
    }
    setUploading(false)
    if (fileRef.current) fileRef.current.value = ''
  }

  function importMonth() {
    if (period === 'month' && customStart) return customStart.slice(0, 7)
    return String(data?.last_report_date || data?.dateStart || '').slice(0, 7)
  }

  async function importAffiliates({ file, paste } = {}) {
    const month = importMonth()
    if (!month) {
      setImportMsg('Pilih periode bulan dulu.')
      return
    }
    if (!file && !String(paste || '').trim()) {
      setImportMsg('Tempel tabel AMS atau pilih file Excel.')
      return
    }
    setUploading(true)
    setImportMsg('')
    setError('')
    try {
      const body = new FormData()
      body.append('month', month)
      body.append('orderType', orderType)
      if (file) body.append('file', file)
      if (paste) body.append('paste', paste)
      const res = await fetch('/api/shopee-ams-list', { method: 'POST', body })
      const json = await res.json()
      if (json.error) throw new Error(json.error)
      setImportMsg(json.summary || `Masuk ${json.imported} kreator.`)
      setPasteText('')
      invalidateQueries('fetch:/api/shopee-ams-list')
      setPeriod('month')
      setCustomStart(`${month}-01`)
      setPage(1)
      setReloadTick((n) => n + 1)
    } catch (err) {
      setImportMsg(err.message || 'Gagal import.')
    }
    setUploading(false)
    if (fileRef.current) fileRef.current.value = ''
  }

  async function pasteSocialTable() {
    const text = pasteText.trim()
    if (!text) {
      setImportMsg('Tempel tabel AMS dulu, lalu klik Masukkan.')
      return
    }
    setUploading(true)
    setImportMsg('')
    setError('')
    try {
      const body = new FormData()
      body.append('paste', text)
      body.append('channel', channel)
      const res = await fetch('/api/ams-social-content', { method: 'POST', body })
      const json = await res.json()
      if (json.error) throw new Error(json.error)
      const extra = json.content_count
        ? ` AMS ${json.months?.[0] || ''} punya ${json.content_count} konten — tempel halaman berikutnya kalau masih kurang.`
        : ''
      setImportMsg(`Berhasil masuk ${json.imported} konten ${channel}.${extra}`)
      setPasteText('')
      if (json.months?.[0]) {
        setPeriod('month')
        setCustomStart(`${json.months[0]}-01`)
      }
      setReloadTick((n) => n + 1)
    } catch (err) {
      setImportMsg(err.message || 'Gagal membaca tempelan AMS.')
    }
    setUploading(false)
  }

  function toggleSort(key) {
    if (sortKey === key) setSortDir((dir) => (dir === 'desc' ? 'asc' : 'desc'))
    else {
      setSortKey(key)
      setSortDir('desc')
    }
  }

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const from = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1
  const to = Math.min(page * PAGE_SIZE, total)
  const pages = total ? visiblePages(page, pageCount) : []
  const social = type === 'content' && isSocialContent(channel)
  const panelRange = useMemo(() => {
    if (period === 'custom' && customStart && customEnd) {
      return {
        start: customStart <= customEnd ? customStart : customEnd,
        end: customStart <= customEnd ? customEnd : customStart,
      }
    }
    if (period === 'month' && customStart) {
      const start = `${customStart.slice(0, 7)}-01`
      const [y, m] = start.split('-').map(Number)
      const last = new Date(Date.UTC(y, m, 0)).getUTCDate()
      return { start, end: `${customStart.slice(0, 7)}-${String(last).padStart(2, '0')}` }
    }
    return null
  }, [period, customStart, customEnd])

  function exportHref(format) {
    const params = new URLSearchParams({
      type,
      period,
      channel,
      orderType,
      export: format,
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
    return social
      ? `/api/ams-social-content?${params.toString()}`
      : `/api/shopee-ams-list?${params.toString()}`
  }

  return (
    <div className="ds-page" style={{ width: '100%' }}>
      <AmsNav query={filterQuery} />

      <FilterToolbar stacked>
        <FilterToolbarRow>
        <div className="filter-toolbar-zone">
        {type === 'affiliate' && paidCreators.length ? (
          <label style={fieldStyle()}>
            <span style={labelStyle}>Kreator</span>
            <select
              value={paidCreators.some((row) => row.username === query) ? query : ''}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Filter kreator Paid atau Kontrak"
              style={inputStyle}
            >
              <option value="">Semua kreator</option>
              {paidCreators.map((row) => (
                <option key={row.username} value={row.username}>
                  {row.username} · {row.labels.join(' · ')}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <SearchField
          value={query}
          placeholder={config.placeholder}
          onChange={(e) => setQuery(e.target.value)}
          onClear={() => setQuery('')}
        />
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
                const month = (data?.last_report_date || data?.dateStart || '').slice(0, 7)
                setCustomStart(month ? `${month}-01` : '')
              }
            }}
            style={inputStyle}
          >
            {(type === 'content' && isSocialContent(channel)
              ? PERIODS.filter((item) => item.id === 'month' || item.id === 'custom')
              : PERIODS
            ).map((item) => (
              <option key={item.id} value={item.id}>{item.label}</option>
            ))}
          </select>
        </label>
        {period === 'month' && !(type === 'content' && isSocialContent(channel) && (data?.months_available || []).length) && (
          <label style={fieldStyle()}>
            <span style={labelStyle}>Bulan</span>
            <input
              type="month"
              value={(customStart || data?.dateStart || '').slice(0, 7)}
              min={data?.archive_earliest || undefined}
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
          <div className="filter-toolbar-actions">
            {data?.dateStart ? (
              <span className="filter-toolbar-meta">
                {fmtDate(data.dateStart)} — {fmtDate(data.dateEnd)}
                {total ? ` · ${total.toLocaleString('id-ID')} data` : ''}
                {data?.source === 'archive' ? ' · arsip lokal' : ''}
              </span>
            ) : null}
            <ExportMenu excelHref={exportHref('xlsx')} csvHref={exportHref('csv')} mdHref={exportHref('md')} />
          </div>
        </FilterToolbarRow>
        {config.channels.length > 0 ? (
          <FilterToolbarRow>
            <ChannelSegment label="Channel AMS" group="ams-channel">
              {config.channels.map((item) => (
                <FilterPill
                  key={item.id}
                  active={channel === item.id}
                  onClick={() => setChannel(item.id)}
                >
                  {item.label}
                </FilterPill>
              ))}
            </ChannelSegment>
          </FilterToolbarRow>
        ) : null}
      </FilterToolbar>

      <AmsAiPanel
        title={`Analisis ${config.title}`}
        subtitle={[data?.periodLabel, `${fmtDate(data?.dateStart)} – ${fmtDate(data?.dateEnd)}`, `${total.toLocaleString('id-ID')} baris`].filter(Boolean).join(' · ')}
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

${reportAnalysisFormat({
  reportName: config.title,
  highlight: 'Cakup baris terkuat dan terlemah pada tabel ini, plus total periode.',
  issue: 'Temuan harus berasal dari baris yang tampil. Jangan menyimpulkan data di luar halaman ini.',
  note: 'Ini membaca data halaman yang sedang tampil, bukan seluruh arsip.',
})}`
        }}
      />

      <p style={{
        margin: '0 0 12px',
        padding: '10px 12px',
        background: 'var(--accent-soft)',
        border: '1px solid var(--border-default)',
        borderRadius: 10,
        fontSize: 13,
        color: 'var(--text-primary)',
        lineHeight: 1.55,
      }}>
        Shopee API hanya 3 bulan. Export Excel di halaman ini mengambil arsip lokal kalau bulan itu sudah lewat.
        {data?.source === 'archive' ? ' Data di bawah dari arsip.' : ''}
        {data?.source === 'archive-empty'
          ? ' Bulan ini belum terarsip, jadi daftar tidak bisa ditarik ulang dari Shopee.'
          : ''}
      </p>
      {channel === 'MetaAds' && type !== 'content' && (
        <p style={{ margin: '-4px 0 12px', fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.45 }}>
          Filter <b>Iklan Affiliate Meta</b> mengikuti tab AMS Seller Centre.
          Open API saat ini belum mengirim daftar produk/affiliate khusus channel ini, jadi tabel bisa kosong.
        </p>
      )}
      {type === 'content' && (
        <p style={{ margin: '-4px 0 12px', fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.45 }}>
          Shopee Video/Live dari API AMS.
          Instagram/Facebook: AMS tidak punya tombol export. Di Seller Centre buka
          Performa konten → tab ini → blok tabel (termasuk “Diposting pada”) → <kbd className="keycap">Ctrl+C</kbd>
          → tempel di kotak bawah. Bisa diulang tiap halaman.
        </p>
      )}
      {type === 'affiliate' ? (
        <div style={{ margin: '-4px 0 12px' }}>
          <p style={{ margin: '0 0 8px', fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.45 }}>
            Import Excel atau tempel tabel Performa affiliate AMS. Kreator yang sudah ada ditimpa, bukan ditambah baris baru.
          </p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }}>
            <input
              ref={fileRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              hidden
              onChange={(e) => importAffiliates({ file: e.target.files?.[0] })}
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileRef.current?.click()}
              className="btn-primary"
              style={{ padding: '8px 14px', fontSize: 12 }}
            >
              {uploading ? 'Mengunggah…' : 'Import Excel'}
            </button>
            {importMsg ? <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{importMsg}</span> : null}
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
            <textarea
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder="Tempel copy tabel Performa affiliate AMS di sini (Ctrl+V)."
              rows={4}
              style={{
                flex: 1,
                minHeight: 88,
                border: '1px solid var(--border-default)',
                borderRadius: 10,
                padding: '10px 12px',
                fontSize: 12,
                fontFamily: 'inherit',
                resize: 'vertical',
                color: 'var(--text-primary)',
              }}
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => importAffiliates({ paste: pasteText })}
              className="btn-primary"
              style={{ padding: '10px 14px', fontSize: 12, whiteSpace: 'nowrap' }}
            >
              {uploading ? 'Memasukkan…' : 'Masukkan'}
            </button>
          </div>
        </div>
      ) : null}
      {type === 'content' && isSocialContent(channel) && (
        <div style={{ margin: '-4px 0 12px' }}>
        <div style={{
          display: 'flex',
          gap: 8,
          flexWrap: 'wrap',
          alignItems: 'center',
          marginBottom: 8,
        }}>
          <input
            ref={fileRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            hidden
            onChange={(e) => uploadSocialExcel(e.target.files?.[0])}
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileRef.current?.click()}
            className="btn-primary"
            style={{ padding: '8px 14px', fontSize: 12 }}
          >
            {uploading ? 'Mengunggah…' : `Unggah Excel ${channel}`}
          </button>
          <a
            href="/api/ams-social-content?template=1"
            style={{ fontSize: 12, color: 'var(--text-secondary)', fontWeight: 600 }}
          >
            Unduh template
          </a>
          {importMsg ? <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{importMsg}</span> : null}
          {data?.ams_content_count > 0 && (data?.ams_imported || 0) < data.ams_content_count ? (
            <span style={{ fontSize: 12, color: 'var(--text-primary)' }}>
              {data.ams_imported}/{data.ams_content_count} konten AMS sudah masuk. Tempel halaman berikutnya.
            </span>
          ) : null}
          {(data?.months_available || []).length > 0 && (
            <span style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Periode tracker:</span>
              {data.months_available.map((month) => (
                <button
                  key={month}
                  type="button"
                  onClick={() => {
                    setPeriod('month')
                    setCustomStart(`${month}-01`)
                    setPage(1)
                  }}
                  style={{
                    border: customStart?.slice(0, 7) === month && period === 'month' ? '1px solid var(--accent-primary)' : '1px solid var(--border-default)',
                    background: customStart?.slice(0, 7) === month && period === 'month' ? 'var(--accent-soft)' : 'var(--bg-surface)',
                    color: 'var(--text-primary)',
                    borderRadius: 10,
                    padding: '4px 10px',
                    fontSize: 11,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {month}
                </button>
              ))}
            </span>
          )}
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
          <textarea
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            placeholder={`Tempel copy dari AMS ${channel} di sini (Ctrl+V). Sertakan teks “Diposting pada”.`}
            rows={4}
            style={{
              flex: 1,
              minHeight: 88,
              border: '1px solid var(--border-default)',
              borderRadius: 10,
              padding: '10px 12px',
              fontSize: 12,
              fontFamily: 'inherit',
              resize: 'vertical',
              color: 'var(--text-primary)',
            }}
          />
          <button
            type="button"
            disabled={uploading}
            onClick={pasteSocialTable}
            className="btn-primary"
            style={{ padding: '10px 14px', fontSize: 12, whiteSpace: 'nowrap' }}
          >
            {uploading ? 'Memasukkan…' : 'Masukkan'}
          </button>
        </div>
        </div>
      )}
      {type === 'content' && data?.totals && (
        <KpiStage
          lead={{ label: 'Penjualan', value: fmtRp(data.totals.sales) }}
          items={[
            { label: 'Dilihat', value: fmtNum(data.totals.views) },
            { label: 'Suka', value: fmtNum(data.totals.likes) },
            { label: 'Komentar', value: fmtNum(data.totals.comments) },
            { label: 'Pesanan', value: fmtNum(data.totals.orders) },
            { label: 'Produk Terjual', value: fmtNum(data.totals.items_sold) },
          ]}
        />
      )}

      <div className="glass-box" style={{ overflow: 'hidden' }}>
        <TableScroll>
          <DataReveal
            loading={loading}
            keepContent={Boolean(data) && !error}
            skeleton={<TableSkeleton cols={config.columns.length} rows={8} />}
          >
          <table className="data-table" style={{ minWidth: 980 }}>
            <thead>
              <tr>
                {config.columns.map((col) => (
                  <th
                    key={col.key}
                    onClick={() => toggleSort(col.key)}
                    className={[
                      col.align === 'right' ? 'is-num' : '',
                      col.sticky ? 'is-sticky' : '',
                    ].filter(Boolean).join(' ') || undefined}
                    style={{
                      textAlign: col.align || 'left',
                      cursor: 'pointer',
                      position: col.sticky ? 'sticky' : undefined,
                      left: col.sticky ? 0 : undefined,
                      zIndex: col.sticky ? 2 : 1,
                    }}
                  >
                    <span className="th-sort">
                      {col.label}
                      <SortMark active={sortKey === col.key} dir={sortDir} />
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {error && (
                <tr>
                  <td colSpan={config.columns.length} style={{ ...emptyCell, color: 'var(--status-negative)' }}>
                    <div className="widget-retry-row" style={{ justifyContent: 'center' }}>
                      <span>{error}</span>
                      <button type="button" className="widget-retry" onClick={() => setReloadTick((n) => n + 1)}>
                        Coba lagi
                      </button>
                    </div>
                  </td>
                </tr>
              )}
              {!error && rows.length === 0 && (
                <tr>
                  <td colSpan={config.columns.length} style={emptyCell}>
                    {type === 'content' && isSocialContent(channel)
                      ? `Belum ada data ${channel} di filter ini. Copy tabel AMS, tempel di kotak atas, lalu Masukkan.`
                      : type === 'affiliate' && paidReady && !paidCreators.length
                        ? 'Belum ada kreator Paid/Kontrak di Data Paid. Tambahkan di sheet Data Paid dulu.'
                        : type === 'affiliate' && (loading || !paidReady)
                          ? 'Memuat kreator Paid/Kontrak…'
                          : 'Tidak ada data untuk filter ini. Coba ubah periode, channel, atau kata kunci.'}
                  </td>
                </tr>
              )}
              {!error && rows.map((row, idx) => {
                const id = rowIds[idx]
                const opened = openRow === id
                const view = type === 'content' ? { ...row, _onDetail: () => setDetailIndex(idx) } : row
                return (
                  <Fragment key={id}>
                    <MotionRow
                      id={id}
                      risen={risen.has(id)}
                      animateLayout={rows.length <= 100}
                      onClick={() => type === 'commission' && setOpenRow(opened ? '' : id)}
                      style={{
                        background: idx % 2 ? 'var(--bg-elevated)' : 'var(--bg-surface)',
                        cursor: type === 'commission' ? 'pointer' : 'default',
                      }}
                    >
                      {config.columns.map((col) => (
                        <td
                          key={col.key}
                          style={{
                            padding: '12px 14px',
                            fontSize: 13,
                            color: 'var(--text-primary)',
                            textAlign: col.align || 'left',
                            borderBottom: '1px solid #F6EEE9',
                            whiteSpace: col.sticky || col.wrap ? 'normal' : 'nowrap',
                            maxWidth: col.sticky ? 380 : undefined,
                            position: col.sticky ? 'sticky' : undefined,
                            left: col.sticky ? 0 : undefined,
                            background: idx % 2 ? 'var(--bg-elevated)' : 'var(--bg-surface)',
                            fontWeight: col.sticky ? 600 : 400,
                          }}
                        >
                          {type === 'affiliate' && col.key === 'affiliate_username' ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation()
                                setDetailCreator({
                                  username: row.affiliate_username || row._paid?.username || '',
                                  affiliateId: row.affiliate_id || '',
                                  channel: row._paid?.channel || '',
                                  jenis: (row._paid?.labels || []).includes('Kontrak') ? 'Kontrak' : 'Paid',
                                  labels: row._paid?.labels || [],
                                })
                              }}
                              style={{
                                display: 'inline-flex',
                                flexDirection: 'column',
                                alignItems: 'flex-start',
                                gap: 4,
                                padding: 0,
                                border: 0,
                                background: 'transparent',
                                cursor: 'pointer',
                                textAlign: 'left',
                                color: 'var(--text-primary)',
                                font: 'inherit',
                                fontWeight: 600,
                              }}
                            >
                              <span style={{ textDecoration: 'underline', textUnderlineOffset: 2 }}>
                                {row.affiliate_username || '—'}
                              </span>
                              <span style={{ display: 'inline-flex', flexWrap: 'wrap', gap: 4 }}>
                                {(row._paid?.labels || []).map((label) => (
                                  <span
                                    key={label}
                                    style={{
                                      fontSize: 10,
                                      fontWeight: 700,
                                      letterSpacing: '0.04em',
                                      padding: '2px 6px',
                                      borderRadius: 999,
                                      background: label === 'Kontrak' ? 'color-mix(in srgb, var(--chart-cat-3) 16%, transparent)' : 'color-mix(in srgb, var(--chart-shopee) 16%, transparent)',
                                      color: label === 'Kontrak' ? 'var(--chart-cat-3)' : 'var(--chart-shopee)',
                                    }}
                                  >
                                    {label === 'Kontrak' ? 'CONTRACT' : 'PAID'}
                                  </span>
                                ))}
                                {row._paid?.channel ? (
                                  <span
                                    style={{
                                      fontSize: 10,
                                      fontWeight: 600,
                                      padding: '2px 6px',
                                      borderRadius: 999,
                                      background: 'var(--bg-elevated)',
                                      color: 'var(--text-muted)',
                                      border: '1px solid var(--border-subtle)',
                                    }}
                                  >
                                    {String(row._paid.channel)}
                                  </span>
                                ) : null}
                              </span>
                            </button>
                          ) : (
                            cellValue(view, col)
                          )}
                        </td>
                      ))}
                    </MotionRow>
                    {type === 'commission' && opened && (
                      <tr>
                        <td colSpan={config.columns.length} style={{ padding: 0, background: 'var(--bg-elevated)' }}>
                          <div style={{ padding: '12px 16px 16px' }}>
                            {(row._items || []).length === 0 ? (
                              <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)' }}>Tidak ada rincian item.</p>
                            ) : (
                              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                                <thead>
                                  <tr>
                                    {['Produk', 'Qty', 'Nilai', 'Komisi', 'Rate Affiliate', 'Fee Seller'].map((h) => (
                                      <th key={h} style={{ textAlign: 'left', fontSize: 11, color: 'var(--text-muted)', padding: '6px 8px' }}>{h}</th>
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
          </DataReveal>
        </TableScroll>

        <PaginationBar>
          <span>
            {loading ? 'Memuat…' : total ? `Menampilkan ${from.toLocaleString('id-ID')}–${to.toLocaleString('id-ID')} dari ${total.toLocaleString('id-ID')}` : 'Tidak ada baris'}
          </span>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <button type="button" className="page-btn" disabled={page <= 1 || loading} onClick={() => setPage((n) => Math.max(1, n - 1))}>
              Sebelumnya
            </button>
            {pages.map((item, idx) => (
              item === '…' ? (
                <span key={`e-${idx}`} style={{ fontSize: 12, color: 'var(--text-muted)', padding: '0 2px' }}>…</span>
              ) : (
                <button
                  key={item}
                  type="button"
                  className={`page-btn${item === page ? ' is-active' : ''}`}
                  disabled={loading}
                  onClick={() => setPage(item)}
                >
                  {item}
                </button>
              )
            ))}
            <button
              type="button"
              className="page-btn"
              disabled={page >= pageCount || (type !== 'affiliate' && !data?.has_more) || loading}
              onClick={() => setPage((n) => Math.min(pageCount, n + 1))}
            >
              Berikutnya
            </button>
          </div>
        </PaginationBar>
      </div>

      {type === 'content' && detailIndex >= 0 ? (
        <ContentDetailModal
          rows={rows}
          index={detailIndex}
          onClose={() => setDetailIndex(-1)}
          onIndex={setDetailIndex}
        />
      ) : null}

      {detailCreator ? (
        <CreatorDailyPanel
          creator={detailCreator}
          range={panelRange}
          onClose={() => setDetailCreator(null)}
        />
      ) : null}
    </div>
  )
}

const emptyCell = {
  padding: '48px 16px',
  textAlign: 'center',
  color: 'var(--text-muted)',
  fontSize: 13,
}

const detailCell = {
  padding: '6px 8px',
  fontSize: 12,
  color: 'var(--text-primary)',
}

function fieldStyle(extra = {}) {
  return {
    display: 'inline-flex',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minWidth: 0,
    ...extra,
  }
}

const labelStyle = { fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }
const inputStyle = {}
