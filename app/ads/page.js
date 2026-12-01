'use client'
import { useState, useEffect, useRef } from 'react'
import dynamic from 'next/dynamic'
import { supabase } from '../../lib/supabase'
import { downloadTemplate, parseExcel } from '../../lib/excelTemplate'
import { previousComparisonRange, rangeDayCount } from '../../lib/marketplace/pengunjungPeriode'
import ExportButtons from '../../components/ExportButtons'
import { KpiStage, LoadingState, tdStyle, thStyle, ui } from '../../components/ui'
import { FilterInlineField, FilterToolbar, FilterToolbarRow } from '../../components/dashboard/filter-toolbar'
import { toastClass } from '../../components/dashboard/toast'
import { ChartSkeleton, useChartSeries } from '../../components/dashboard/chart-card'
import {
  ChevronDown, Eye, Link2, Megaphone, MessageCircle, MousePointerClick, Plus, Receipt, ShoppingBag, ShoppingCart, Sparkles, TriangleAlert, TrendingUp, Upload, Wallet,
} from 'lucide-react'
import { analysisToHtml, reportAnalysisFormat } from '../../lib/ai/reportFormat'
import ChannelLogo from '../../components/ChannelLogo'
import { fetchAdsTables, peekAdsTables } from '../../lib/adsTablesQuery'
const AdsTrendChart = dynamic(
  () => import('./AdsTrendChart'),
  { ssr: false, loading: () => <ChartSkeleton minHeight={280} /> },
)

function localIsoDate(d) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function addDaysIso(iso, days) {
  const [y, m, d] = String(iso).split('-').map(Number)
  return localIsoDate(new Date(y, m - 1, d + days))
}

function getWeekRange(weeksAgo = 0) {
  const now = new Date()
  const day = now.getDay() || 7
  const monday = new Date(now)
  monday.setDate(now.getDate() - day + 1 - weeksAgo * 7)
  monday.setHours(0,0,0,0)
  const sunday = new Date(monday)
  sunday.setDate(monday.getDate() + 6)
  return {
    from: localIsoDate(monday),
    to: localIsoDate(sunday),
  }
}

function buildGrafikHarian(rawData, start, end) {
  const dates = []
  let cur = start
  while (cur && end && cur <= end) {
    dates.push(cur)
    cur = addDaysIso(cur, 1)
  }

  return dates.map(tgl => {
    const rows = (rawData || []).filter(r => r.tanggal === tgl)
    const gmv     = rows.reduce((a,b) => a + (Number(b.omzet)||0), 0)
    const biaya   = rows.reduce((a,b) => a + (Number(b.biaya_iklan)||0), 0)
    const roas    = biaya > 0 ? gmv / biaya : 0
    return {
      label:  tgl.slice(5),
      gmv,
      biaya,
      roas: Number(roas.toFixed(2)),
    }
  })
}

// ─── Format helpers ───────────────────────────────────────
const fmt    = n => (n == null || n === '') ? '-' : Number(n).toLocaleString('id-ID')
const fmtRp  = n => (n == null || n === '') ? '-' : 'Rp ' + Number(n).toLocaleString('id-ID')
const fmtPct = n => (n == null || n === '') ? '-' : Number(n).toFixed(2) + '%'
const fmtX   = n => (n == null || n === '') ? '-' : Number(n).toFixed(2) + 'x'
const sum    = (arr, f) => arr.reduce((a, b) => a + (Number(b[f]) || 0), 0)
const avg    = (arr, f) => arr.length ? (sum(arr, f) / arr.length).toFixed(2) : 0

// ─── Metrik per platform ──────────────────────────────────
const SHOPEE_FIELDS = [
  { section: 'Awareness',             fields: [
    { label: 'Impresi',        name: 'impresi',        type: 'number' },
    { label: 'CPM (Rp)',       name: 'cpm',            type: 'number', auto: true },
  ]},
  { section: 'Interest & Consideration', fields: [
    { label: 'Klik',           name: 'klik',           type: 'number' },
    { label: 'CTR % (auto)',   name: 'ctr',            type: 'number', auto: true },
    { label: 'CPC (auto)',     name: 'cpc',            type: 'number', auto: true },
  ]},
  { section: 'Intent',                fields: [
    { label: 'ATC',            name: 'atc',            type: 'number' },
    { label: 'Rasio ATC % (auto)', name: 'rasio_atc', type: 'number', auto: true },
  ]},
  { section: 'Konversi',              fields: [
    { label: 'Pesanan',        name: 'pesanan',        type: 'number' },
    { label: 'CVR % (auto)',   name: 'cvr',            type: 'number', auto: true },
    { label: 'Produk terjual', name: 'produk_terjual', type: 'number' },
    { label: 'Biaya iklan (Rp)', name: 'biaya_iklan', type: 'number' },
    { label: 'Omzet (Rp)',     name: 'omzet',          type: 'number' },
    { label: 'ROI (auto)',     name: 'roi',            type: 'number', auto: true },
    { label: 'CPA (auto)',     name: 'cpa',            type: 'number', auto: true },
    { label: 'AOV (auto)',     name: 'aov',            type: 'number', auto: true },
  ]},
]

const TIKTOK_FIELDS = [
  { section: 'Konversi & Biaya',      fields: [
    { label: 'Biaya iklan (Rp)', name: 'biaya_iklan', type: 'number' },
    { label: 'Omzet (Rp)',     name: 'omzet',          type: 'number' },
    { label: 'ROI (auto)',     name: 'roi',            type: 'number', auto: true },
    { label: 'Pesanan',        name: 'pesanan',        type: 'number' },
    { label: 'CPA (auto)',     name: 'cpa',            type: 'number', auto: true },
  ]},
]

const META_FIELDS = [
  { section: 'Awareness',             fields: [
    { label: 'Impresi',        name: 'impresi',        type: 'number' },
    { label: 'CPM (Rp)',       name: 'cpm',            type: 'number', auto: true },
  ]},
  { section: 'Interest & Consideration', fields: [
    { label: 'Klik',           name: 'klik',           type: 'number' },
    { label: 'CTR % (auto)',   name: 'ctr',            type: 'number', auto: true },
    { label: 'CPC (auto)',     name: 'cpc',            type: 'number', auto: true },
    { label: 'View Page',      name: 'view_page',      type: 'number' },
    { label: 'View Page Rate % (auto)', name: 'view_page_rate', type: 'number', auto: true },
  ]},
  { section: 'Intent',                fields: [
    { label: 'ATC',            name: 'atc',            type: 'number' },
    { label: 'Rasio ATC % (auto)', name: 'rasio_atc', type: 'number', auto: true },
  ]},
  { section: 'Konversi',              fields: [
    { label: 'Pesanan',        name: 'pesanan',        type: 'number' },
    { label: 'CVR % (auto)',   name: 'cvr',            type: 'number', auto: true },
    { label: 'Biaya iklan (Rp)', name: 'biaya_iklan', type: 'number' },
    { label: 'Omzet (Rp)',     name: 'omzet',          type: 'number' },
    { label: 'ROI (auto)',     name: 'roi',            type: 'number', auto: true },
    { label: 'CPA (auto)',     name: 'cpa',            type: 'number', auto: true },
    { label: 'AOV (auto)',     name: 'aov',            type: 'number', auto: true },
  ]},
]

const PLATFORM_CONFIG = {
  shopee: { label: 'Shopee Ads', table: 'ads_shopee', fields: SHOPEE_FIELDS, color: { bg: 'color-mix(in srgb, var(--chart-shopee) 16%, var(--bg-surface))', text: 'var(--chart-shopee)' } },
  tiktok: { label: 'TikTok GMV Max', table: 'ads_tiktok', fields: TIKTOK_FIELDS, color: { bg: 'color-mix(in srgb, var(--chart-tiktok) 16%, var(--bg-surface))', text: 'var(--chart-tiktok)' } },
  meta:   { label: 'Meta Ads', table: 'ads_meta', fields: META_FIELDS, color: { bg: 'var(--accent-soft)', text: 'var(--accent-primary)' } },
}

const ALL_FIELDS = {
  shopee: ['impresi','cpm','klik','ctr','cpc','atc','rasio_atc','pesanan','cvr','produk_terjual','biaya_iklan','omzet','roi','cpa','aov'],
  tiktok: ['biaya_iklan','omzet','roi','pesanan','cpa'],
  meta:   ['impresi','cpm','klik','ctr','cpc','view_page','view_page_rate','atc','rasio_atc','pesanan','cvr','biaya_iklan','omzet','roi','cpa','aov'],
}

const now             = new Date()
const firstDayOfMonth = localIsoDate(new Date(now.getFullYear(), now.getMonth(), 1))
const lastDayOfMonth  = localIsoDate(new Date(now.getFullYear(), now.getMonth() + 1, 0))
const todayIso        = localIsoDate(now)

function buildEmpty(platform) {
  const base = { tanggal: todayIso, nama_kampanye: '', tipe_kampanye: '', status: 'aktif' }
  ALL_FIELDS[platform].forEach(f => base[f] = '')
  return base
}

function autoCalc(form, platform) {
  const f = { ...form }
  const bi = Number(f.biaya_iklan) || 0
  const imp = Number(f.impresi) || 0
  const klik = Number(f.klik) || 0
  const pesanan = Number(f.pesanan) || 0
  const omzet = Number(f.omzet) || 0
  const atc = Number(f.atc) || 0
  const vp = Number(f.view_page) || 0

  if (imp && bi)    f.cpm          = (bi / imp * 1000).toFixed(0)
  if (imp && klik)  f.ctr          = (klik / imp * 100).toFixed(2)
  if (bi && klik)   f.cpc          = (bi / klik).toFixed(0)
  if (klik && atc)  f.rasio_atc    = (atc / klik * 100).toFixed(2)
  if (klik && pesanan) f.cvr       = (pesanan / klik * 100).toFixed(2)
  if (bi && omzet)  f.roi          = (omzet / bi).toFixed(2)
  if (bi && pesanan) f.cpa         = (bi / pesanan).toFixed(0)
  if (omzet && pesanan) f.aov      = (omzet / pesanan).toFixed(0)
  if (platform === 'meta' && klik && vp) f.view_page_rate = (vp / klik * 100).toFixed(2)

  return f
}

const statusBadge = {
  aktif:   { bg: 'var(--status-positive-bg)', text: 'var(--status-positive)', label: 'Aktif' },
  pause:   { bg: 'var(--status-warning-bg)', text: 'var(--status-warning)', label: 'Pause' },
  selesai: { bg: 'var(--status-negative-bg)', text: 'var(--status-negative)', label: 'Selesai' },
}

// ─── Tabel kolom per platform ─────────────────────────────
const TABLE_COLS = {
  shopee: [
    { label: 'Kampanye', key: 'nama_kampanye', fmt: v => v },
    { label: 'Status', key: 'status', fmt: (v) => v },
    { label: 'Impresi', key: 'impresi', fmt: fmt },
    { label: 'CPM', key: 'cpm', fmt: fmtRp },
    { label: 'Klik', key: 'klik', fmt: fmt },
    { label: 'CTR', key: 'ctr', fmt: fmtPct },
    { label: 'CPC', key: 'cpc', fmt: fmtRp },
    { label: 'ATC', key: 'atc', fmt: fmt },
    { label: 'Rasio ATC', key: 'rasio_atc', fmt: fmtPct },
    { label: 'Pesanan', key: 'pesanan', fmt: fmt },
    { label: 'CVR', key: 'cvr', fmt: fmtPct },
    { label: 'Produk Terjual', key: 'produk_terjual', fmt: fmt },
    { label: 'Biaya Iklan', key: 'biaya_iklan', fmt: fmtRp },
    { label: 'Omzet', key: 'omzet', fmt: fmtRp },
    { label: 'ROI', key: 'roi', fmt: fmtX },
    { label: 'CPA', key: 'cpa', fmt: fmtRp },
    { label: 'AOV', key: 'aov', fmt: fmtRp },
  ],
  tiktok: [
    { label: 'Kampanye', key: 'nama_kampanye', fmt: v => v },
    { label: 'Status', key: 'status', fmt: v => v },
    { label: 'Biaya Iklan', key: 'biaya_iklan', fmt: fmtRp },
    { label: 'Omzet', key: 'omzet', fmt: fmtRp },
    { label: 'ROI', key: 'roi', fmt: fmtX },
    { label: 'Pesanan', key: 'pesanan', fmt: fmt },
    { label: 'CPA', key: 'cpa', fmt: fmtRp },
  ],
  meta: [
    { label: 'Kampanye', key: 'nama_kampanye', fmt: v => v },
    { label: 'Status', key: 'status', fmt: v => v },
    { label: 'Biaya Iklan', key: 'biaya_iklan', fmt: fmtRp },
    { label: 'Omzet', key: 'omzet', fmt: fmtRp },
    { label: 'ROI', key: 'roi', fmt: fmtX },
    { label: 'Impresi', key: 'impresi', fmt: fmt },
    { label: 'CPM', key: 'cpm', fmt: fmtRp },
    { label: 'Klik', key: 'klik', fmt: fmt },
    { label: 'CTR', key: 'ctr', fmt: fmtPct },
    { label: 'CPC', key: 'cpc', fmt: fmtRp },
    { label: 'View Page', key: 'view_page', fmt: fmt },
    { label: 'View Page Rate', key: 'view_page_rate', fmt: fmtPct },
    { label: 'ATC', key: 'atc', fmt: fmt },
    { label: 'Rasio ATC', key: 'rasio_atc', fmt: fmtPct },
    { label: 'Pesanan', key: 'pesanan', fmt: fmt },
    { label: 'CVR', key: 'cvr', fmt: fmtPct },
    { label: 'CPA', key: 'cpa', fmt: fmtRp },
    { label: 'AOV', key: 'aov', fmt: fmtRp },
  ],
}

// ─── Komponen utama ───────────────────────────────────────
export default function AdsPage() {
  const { hidden: hiddenTrend, onLegendClick: onTrendLegendClick } = useChartSeries()
  const [activeTab, setActiveTab] = useState('shopee')
  const [data, setData] = useState({ shopee: [], tiktok: [], meta: [] })
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [formPlatform, setFormPlatform] = useState('shopee')
  const [form, setForm] = useState(buildEmpty('shopee'))
  const [saving, setSaving] = useState(false)
  const [notif, setNotif] = useState('')
  const [editId, setEditId] = useState(null)
  const [filterJenis, setFilterJenis] = useState('semua')
  const [filterJenisShopee, setFilterJenisShopee] = useState('semua')
  const [showUpload, setShowUpload] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [uploadPreview, setUploadPreview] = useState([])
  const [uploadPlatform, setUploadPlatform] = useState('shopee')
  const [uploadNotif, setUploadNotif] = useState('')
  const [halamanTabel, setHalamanTabel] = useState(1)
  const [grafikHarian, setGrafikHarian] = useState({ shopee: [], tiktok: [], meta: [] })
  const [anomaliAds, setAnomaliAds] = useState([])
  const [aiLoading, setAiLoading] = useState(false)
  const [aiText, setAiText]       = useState('')
  const [aiError, setAiError]     = useState('')
  const [chatOpen, setChatOpen]         = useState(false)
  const [chatMessages, setChatMessages] = useState([])
  const [chatInput, setChatInput]       = useState('')
  const [chatLoading, setChatLoading]   = useState(false)
  const [adsAuthStatus, setAdsAuthStatus] = useState(null)
  const chatEndRef = useRef(null)
  const [filterStart, setFilterStart] = useState(firstDayOfMonth)
  const [filterEnd, setFilterEnd] = useState(lastDayOfMonth)
  const BARIS_PER_HALAMAN = 10

  useEffect(() => {
    function handleUrlChange() {
      const params = new URLSearchParams(window.location.search)
      const platform = params.get('platform')
      if (platform && ['shopee','tiktok','meta'].includes(platform)) {
        setActiveTab(platform)
        setFilterStart(firstDayOfMonth)
        setFilterEnd(lastDayOfMonth)
        setFilterJenisShopee('semua')
        setHalamanTabel(1)
      }
    }

    // Jalankan saat pertama kali
    handleUrlChange()

    // Listen perubahan URL (popstate = back/forward)
    window.addEventListener('popstate', handleUrlChange)
    window.addEventListener('kilap-ads-platform', onAdsPlatform)

    function onAdsPlatform(event) {
      const platform = event.detail
      if (platform && ['shopee', 'tiktok', 'meta'].includes(platform)) {
        setActiveTab(platform)
        setFilterStart(firstDayOfMonth)
        setFilterEnd(lastDayOfMonth)
        setFilterJenisShopee('semua')
        setHalamanTabel(1)
      }
    }

    // Next.js pakai pushState saat navigasi Link
    // Override pushState agar bisa dideteksi
    const originalPushState = window.history.pushState
    window.history.pushState = function(...args) {
      originalPushState.apply(this, args)
      handleUrlChange()
    }

    return () => {
      window.removeEventListener('popstate', handleUrlChange)
      window.removeEventListener('kilap-ads-platform', onAdsPlatform)
      window.history.pushState = originalPushState
    }
  }, [])

  useEffect(() => { fetchAll() }, [])

  useEffect(() => {
    setGrafikHarian({
      shopee: buildGrafikHarian(data.shopee, filterStart, filterEnd),
      tiktok: buildGrafikHarian(data.tiktok, filterStart, filterEnd),
      meta:   buildGrafikHarian(data.meta, filterStart, filterEnd),
    })

    const thisWeek = getWeekRange(0)
    const lastWeek = getWeekRange(1)
    const activeData = activeTab === 'shopee' ? (data.shopee || [])
      : activeTab === 'tiktok' ? (data.tiktok || [])
      : (data.meta || [])

    const thisData = activeData.filter(r =>
      r.tanggal >= thisWeek.from && r.tanggal <= thisWeek.to)
    const prevData = activeData.filter(r =>
      r.tanggal >= lastWeek.from && r.tanggal <= lastWeek.to)

    const thisOmzet = thisData.reduce((a,b)=>a+(Number(b.omzet)||0),0)
    const prevOmzet = prevData.reduce((a,b)=>a+(Number(b.omzet)||0),0)
    const thisBiaya = thisData.reduce((a,b)=>a+(Number(b.biaya_iklan)||0),0)
    const prevBiaya = prevData.reduce((a,b)=>a+(Number(b.biaya_iklan)||0),0)
    const thisRoas = thisBiaya > 0 ? thisOmzet/thisBiaya : 0
    const prevRoas = prevBiaya > 0 ? prevOmzet/prevBiaya : 0

    const anomali = []
    if (prevOmzet > 0 && (thisOmzet-prevOmzet)/prevOmzet < -0.1)
      anomali.push(`Omzet turun ${Math.abs(((thisOmzet-prevOmzet)/prevOmzet)*100).toFixed(1)}% vs minggu lalu`)
    if (thisBiaya > 0 && thisRoas < 2)
      anomali.push(`ROAS di bawah 2x (${thisRoas.toFixed(2)}x) — efisiensi iklan perlu dievaluasi`)
    if (prevRoas > 0 && (thisRoas-prevRoas)/prevRoas < -0.15)
      anomali.push(`ROAS turun ${Math.abs(((thisRoas-prevRoas)/prevRoas)*100).toFixed(1)}% vs minggu lalu`)
    setAnomaliAds(anomali)
  }, [data, activeTab, filterStart, filterEnd])

  useEffect(() => {
    fetch('/api/shopee-auth?action=status')
      .then((res) => res.json())
      .then(setAdsAuthStatus)
      .catch(() => {})
  }, [])

  useEffect(() => {
    setFilterJenisShopee('semua')
    setAiText('')
    setAiError('')
    setChatMessages([])
    setChatInput('')
  }, [activeTab])

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [chatMessages])

  async function fetchAll({ force = false } = {}) {
    const cached = peekAdsTables()
    if (cached && !force) {
      setData(cached)
      setLoading(false)
    } else {
      setLoading(true)
    }

    try {
      setData(await fetchAdsTables({ force }))
    } finally {
      setLoading(false)
    }
  }

  function handlePlatformChange(p) {
    setFormPlatform(p)
    setForm(buildEmpty(p))
  }

  function handleChange(e) {
    const { name, value } = e.target
    setForm(f => ({ ...f, [name]: value }))
  }

  function handleBlur() {
    setForm(f => autoCalc(f, formPlatform))
  }

  async function handleSubmit() {
    if (!form.nama_kampanye || !form.tanggal) {
      setNotif('error:Nama kampanye dan tanggal wajib diisi!')
      return
    }
    setSaving(true)
    const payload = { tanggal: form.tanggal, nama_kampanye: form.nama_kampanye, tipe_kampanye: form.tipe_kampanye, status: form.status }
    ALL_FIELDS[formPlatform].forEach(f => payload[f] = Number(form[f]) || 0)

    const tbl = PLATFORM_CONFIG[formPlatform].table
    if (editId) {
      await supabase.from(tbl).update(payload).eq('id', editId)
      setNotif('ok:Data berhasil diperbarui!')
      setEditId(null)
    } else {
      await supabase.from(tbl).insert([payload])
      setNotif('ok:Data berhasil disimpan!')
    }
    setSaving(false)
    setForm(buildEmpty(formPlatform))
    setShowForm(false)
    fetchAll({ force: true })
    setTimeout(() => setNotif(''), 3000)
  }

  function handleEdit(row, platform) {
    setFormPlatform(platform)
    setForm({ ...buildEmpty(platform), ...row })
    setEditId(row.id)
    setShowForm(true)
    window.scrollTo(0, 0)
  }

  async function handleDelete(id, platform) {
    if (!confirm('Yakin hapus data ini?')) return
    await supabase.from(PLATFORM_CONFIG[platform].table).delete().eq('id', id)
    fetchAll({ force: true })
  }

  async function generateAI() {
    setAiLoading(true)
    setAiText('')
    setAiError('')

    const cards = summaryCards[activeTab] || []
    const dataRingkas = cards.map(c => `${c.label}: ${c.value}`).join(', ')
    const platformLabel = PLATFORM_CONFIG[activeTab].label

    const konteks = `Kamu adalah analis digital marketing e-commerce Indonesia.
Analisis performa iklan ${platformLabel} berikut. Satu analisis mencakup seluruh kartu metrik iklan pada tab ini.

Periode: ${filterStart} s/d ${filterEnd}
Pembanding jumlah hari yang sama: ${prevRange ? `${prevRange.start} s/d ${prevRange.end}` : '-'}
Platform: ${platformLabel}
${activeTab === 'shopee' && filterJenisShopee !== 'semua' ? `Filter: ${filterJenisShopee}` : ''}

Data summary:
${dataRingkas}

${anomaliAds.length > 0 ? `Anomali terdeteksi: ${anomaliAds.join(', ')}` : 'Tidak ada anomali terdeteksi.'}

${reportAnalysisFormat({
  reportName: 'Iklan ' + platformLabel,
  highlight: 'Cakup biaya, impresi, klik, CTR, pesanan atau GMV iklan, dan ROAS atau ROI bila ada di data.',
  issue: 'Sebutkan metrik efisiensi yang lemah dari summary dan anomali. Jangan mengarang budget di luar data.',
})}`

    try {
      const res  = await fetch('/api/ai-analysis', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: konteks, max_tokens: 2800 }),
      })
      const json = await res.json()
      if (json.error) throw new Error(json.error)
      setAiText(json.text)
    } catch (err) {
      setAiError('Gagal memuat analisis AI. Coba lagi.')
    }
    setAiLoading(false)
  }

  function buildKonteksAds() {
    const cards = summaryCards[activeTab] || []
    const dataRingkas = cards.map(c => `${c.label}: ${c.value}`).join(', ')
    const platformLabel = PLATFORM_CONFIG[activeTab].label
    return `Kamu adalah AI analyst iklan digital untuk platform marketplace Kilap.
Kamu memiliki data performa iklan berikut dan harus menjawab berdasarkan data ini.

Platform aktif: ${platformLabel}
Periode: ${filterStart} s/d ${filterEnd}
Pembanding jumlah hari yang sama: ${prevRange ? `${prevRange.start} s/d ${prevRange.end}` : '-'}
${activeTab === 'shopee' && filterJenisShopee !== 'semua' ? `Filter: ${filterJenisShopee}` : ''}

DATA SUMMARY:
${dataRingkas}

${anomaliAds.length > 0 ? `ANOMALI:\n${anomaliAds.map(a => '- ' + a).join('\n')}` : 'Tidak ada anomali.'}

Jawab dalam Bahasa Indonesia yang natural. Gunakan angka dari data di atas saat menjawab. Jika ditanya di luar data yang tersedia, katakan data tersebut tidak tersedia.`
  }

  async function sendChat() {
    const msg = chatInput.trim()
    if (!msg || chatLoading) return

    const userMsg = { role: 'user', content: msg }
    const newMessages = [...chatMessages, userMsg]
    setChatMessages(newMessages)
    setChatInput('')
    setChatLoading(true)

    try {
      const konteks = buildKonteksAds()
      const historyText = [
        `System: ${konteks}`,
        ...newMessages.map(m => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`)
      ].join('\n\n')

      const res  = await fetch('/api/ai-analysis', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: historyText }),
      })
      const json = await res.json()
      if (json.error) throw new Error(json.error)
      setChatMessages(prev => [...prev, { role: 'assistant', content: json.text }])
    } catch (err) {
      setChatMessages(prev => [...prev, { role: 'assistant', content: 'Maaf, terjadi kesalahan. Silakan coba lagi.', error: true }])
    }
    setChatLoading(false)
  }

  async function handleFileUpload(e) {
    const file = e.target.files[0]
    if (!file) return
    setUploadNotif('')
    try {
      const rows = await parseExcel(file, uploadPlatform)
      if (rows.length === 0) {
        setUploadNotif('error:Tidak ada data valid di file. Cek panduan di sheet Panduan.')
        return
      }
      setUploadPreview(rows)
      setUploadNotif('ok:' + rows.length + ' baris data siap diupload. Periksa preview lalu klik Simpan.')
    } catch (err) {
      setUploadNotif('error:' + err)
    }
  }

  async function handleUploadSimpan() {
    if (uploadPreview.length === 0) return
    setUploading(true)
    const tbl = PLATFORM_CONFIG[uploadPlatform].table
    const { error } = await supabase.from(tbl).insert(uploadPreview)
    if (error) {
      setUploadNotif('error:Gagal menyimpan: ' + error.message)
    } else {
      setUploadNotif('ok:' + uploadPreview.length + ' data berhasil disimpan!')
      setUploadPreview([])
      fetchAll({ force: true })
      setTimeout(() => { setShowUpload(false); setUploadNotif('') }, 2000)
    }
    setUploading(false)
  }

  const rows = data[activeTab] || []
  const filtered = (() => {
    const all = data[activeTab] || []
    let base = all

    if (activeTab === 'weekly' && filterMinggu !== 'semua') {
      base = all.filter(r => {
        if (!r.tanggal) return false
        const rDate = new Date(r.tanggal)
        const fDate = new Date(filterMinggu)
        return rDate.getFullYear() === fDate.getFullYear() &&
               rDate.getMonth() === fDate.getMonth() &&
               rDate.getDate() === fDate.getDate()
      })
    }

    if (activeTab === 'shopee' && filterJenisShopee !== 'semua') {
      base = base.filter(r => r.nama_kampanye === filterJenisShopee)
    }

    if (filterStart && filterEnd) {
      return base.filter(r => r.tanggal >= filterStart && r.tanggal <= filterEnd)
    }

    return base
  })()
  const totalHalaman = Math.ceil(filtered.length / BARIS_PER_HALAMAN)
  const rowsPaginated = filtered.slice(
    (halamanTabel - 1) * BARIS_PER_HALAMAN,
    halamanTabel * BARIS_PER_HALAMAN
  )
  const cfg  = PLATFORM_CONFIG[activeTab]

  const prevRange = filterStart && filterEnd
    ? previousComparisonRange(filterStart, filterEnd)
    : null
  const compareDays = rangeDayCount(filterStart, filterEnd)
  const prevFiltered = (() => {
    let all = data[activeTab] || []
    if (activeTab === 'shopee' && filterJenisShopee !== 'semua') {
      all = all.filter(r => r.nama_kampanye === filterJenisShopee)
    }
    if (!prevRange) return []
    return all.filter(r =>
      r.tanggal >= prevRange.start &&
      r.tanggal <= prevRange.end)
  })()

  const sumF = (arr, f) => arr.reduce((a,b)=>a+(Number(b[f])||0),0)
  const growthPct = (curr, prev) => prev > 0
    ? ((curr-prev)/prev*100).toFixed(1) : '0'
  const weightedRoi = (arr) => {
    const biaya = sumF(arr, 'biaya_iklan')
    return biaya > 0 ? sumF(arr, 'omzet') / biaya : 0
  }
  const weightedAov = (arr) => {
    const pesanan = sumF(arr, 'pesanan')
    return pesanan > 0 ? sumF(arr, 'omzet') / pesanan : 0
  }

  // summary cards per active tab
  const summaryCards = {
    shopee: [
      { label: 'Total biaya iklan', icon: Wallet, color: 'var(--accent-primary)', value: fmtRp(sumF(filtered, 'biaya_iklan')), curr: sumF(filtered, 'biaya_iklan'), prev: sumF(prevFiltered, 'biaya_iklan') },
      { label: 'Total omzet', icon: Wallet, color: 'var(--accent-primary)', value: fmtRp(sumF(filtered, 'omzet')), curr: sumF(filtered, 'omzet'), prev: sumF(prevFiltered, 'omzet') },
      { label: 'ROI rata-rata', icon: TrendingUp, color: 'var(--status-positive)', value: fmtX(weightedRoi(filtered)), curr: weightedRoi(filtered), prev: weightedRoi(prevFiltered) },
      { label: 'Total pesanan', icon: ShoppingBag, color: 'var(--accent-hover)', value: fmt(sumF(filtered, 'pesanan')), curr: sumF(filtered, 'pesanan'), prev: sumF(prevFiltered, 'pesanan') },
      { label: 'Total impresi', icon: Eye, color: 'var(--accent-hover)', value: fmt(sumF(filtered, 'impresi')), curr: sumF(filtered, 'impresi'), prev: sumF(prevFiltered, 'impresi') },
      { label: 'Total klik', icon: MousePointerClick, color: 'var(--text-secondary)', value: fmt(sumF(filtered, 'klik')), curr: sumF(filtered, 'klik'), prev: sumF(prevFiltered, 'klik') },
      { label: 'Total ATC', icon: ShoppingCart, color: 'var(--status-positive)', value: fmt(sumF(filtered, 'atc')), curr: sumF(filtered, 'atc'), prev: sumF(prevFiltered, 'atc') },
      { label: 'AOV rata-rata', icon: Receipt, color: 'var(--accent-primary)', value: fmtRp(weightedAov(filtered)), curr: weightedAov(filtered), prev: weightedAov(prevFiltered) },
    ],
    tiktok: [
      { label: 'Total biaya iklan', icon: Wallet, color: 'var(--accent-primary)', value: fmtRp(sumF(filtered, 'biaya_iklan')), curr: sumF(filtered, 'biaya_iklan'), prev: sumF(prevFiltered, 'biaya_iklan') },
      { label: 'Total omzet', icon: Wallet, color: 'var(--accent-primary)', value: fmtRp(sumF(filtered, 'omzet')), curr: sumF(filtered, 'omzet'), prev: sumF(prevFiltered, 'omzet') },
      { label: 'ROI rata-rata', icon: TrendingUp, color: 'var(--status-positive)', value: fmtX(avg(filtered, 'roi')), curr: Number(avg(filtered, 'roi')), prev: Number(avg(prevFiltered, 'roi')) },
      { label: 'Total pesanan', icon: ShoppingBag, color: 'var(--accent-hover)', value: fmt(sumF(filtered, 'pesanan')), curr: sumF(filtered, 'pesanan'), prev: sumF(prevFiltered, 'pesanan') },
      { label: 'CPA rata-rata', icon: Receipt, color: 'var(--accent-hover)', value: fmtRp(avg(filtered, 'cpa')), curr: Number(avg(filtered, 'cpa')), prev: Number(avg(prevFiltered, 'cpa')) },
    ],
    meta: [
      { label: 'Total biaya iklan', icon: Wallet, color: 'var(--accent-primary)', value: fmtRp(sumF(filtered, 'biaya_iklan')), curr: sumF(filtered, 'biaya_iklan'), prev: sumF(prevFiltered, 'biaya_iklan') },
      { label: 'Total omzet', icon: Wallet, color: 'var(--accent-primary)', value: fmtRp(sumF(filtered, 'omzet')), curr: sumF(filtered, 'omzet'), prev: sumF(prevFiltered, 'omzet') },
      { label: 'ROI rata-rata', icon: TrendingUp, color: 'var(--status-positive)', value: fmtX(avg(filtered, 'roi')), curr: Number(avg(filtered, 'roi')), prev: Number(avg(prevFiltered, 'roi')) },
      { label: 'Total pesanan', icon: ShoppingBag, color: 'var(--accent-hover)', value: fmt(sumF(filtered, 'pesanan')), curr: sumF(filtered, 'pesanan'), prev: sumF(prevFiltered, 'pesanan') },
      { label: 'Total impresi', icon: Eye, color: 'var(--accent-hover)', value: fmt(sumF(filtered, 'impresi')), curr: sumF(filtered, 'impresi'), prev: sumF(prevFiltered, 'impresi') },
      { label: 'Total klik', icon: MousePointerClick, color: 'var(--text-secondary)', value: fmt(sumF(filtered, 'klik')), curr: sumF(filtered, 'klik'), prev: sumF(prevFiltered, 'klik') },
      { label: 'Total ATC', icon: ShoppingCart, color: 'var(--status-positive)', value: fmt(sumF(filtered, 'atc')), curr: sumF(filtered, 'atc'), prev: sumF(prevFiltered, 'atc') },
      { label: 'AOV rata-rata', icon: Receipt, color: 'var(--accent-primary)', value: fmtRp(avg(filtered, 'aov')), curr: Number(avg(filtered, 'aov')), prev: Number(avg(prevFiltered, 'aov')) },
    ],
  }

  return (
    <div className="ds-page">

      {notif && (
        <div className={toastClass(notif)} role="status">
          {notif.replace(/^(ok|error):/, '')}
        </div>
      )}

      {/* ── FORM INPUT ── */}
      {showUpload && (
        <div className="widget-card" style={{ ...ui.glass, padding: 24, marginBottom: 24 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
            <p style={{ margin: 0, fontWeight: 600, fontSize: 16, color: 'var(--text-primary)' }}>Upload data dari Excel</p>
            <button onClick={() => { setShowUpload(false); setUploadPreview([]); setUploadNotif('') }}
              style={{ background: 'none', border: 'none', fontSize: 22, cursor: 'pointer', color: 'var(--text-muted)' }}>×</button>
          </div>

          <div style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border-default)', borderRadius: 10, padding: 16, marginBottom: 16 }}>
            <p style={{ margin: '0 0 10px', fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>1. Pilih platform</p>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 16 }}>
              {Object.entries(PLATFORM_CONFIG).map(([key, pc]) => (
                <button key={key} onClick={() => { setUploadPlatform(key); setUploadPreview([]); setUploadNotif('') }}
                  style={{ padding: '8px 18px', borderRadius: 8, fontSize: 13, fontWeight: 500, cursor: 'pointer', border: '2px solid', borderColor: uploadPlatform === key ? pc.color.text : 'var(--border-default)', background: uploadPlatform === key ? pc.color.bg : 'var(--bg-surface)', color: uploadPlatform === key ? pc.color.text : 'var(--accent-primary)' }}>
                  {pc.label}
                </button>
              ))}
            </div>

            <p style={{ margin: '0 0 10px', fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>2. Download template</p>
            <button onClick={() => downloadTemplate(uploadPlatform)}
              style={{ padding: '8px 18px', borderRadius: 8, fontSize: 13, border: '1px solid var(--border-default)', background: 'var(--bg-surface)', cursor: 'pointer', color: 'var(--text-secondary)', marginBottom: 16 }}>
              ⬇ Download template {PLATFORM_CONFIG[uploadPlatform].label}
            </button>

            <p style={{ margin: '0 0 10px', fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>3. Upload file yang sudah diisi</p>
            <input type="file" accept=".xlsx,.xls" onChange={handleFileUpload}
              style={{ fontSize: 13, color: 'var(--text-secondary)' }} />
          </div>

          {uploadNotif && (
            <div style={{ padding: '10px 14px', borderRadius: 8, marginBottom: 14, fontSize: 13, background: uploadNotif.startsWith('ok:') ? 'var(--status-success-bg)' : 'var(--status-negative-bg)', color: uploadNotif.startsWith('ok:') ? 'var(--status-positive)' : 'var(--status-negative)' }}>
              {uploadNotif.replace(/^(ok|error):/, '')}
            </div>
          )}

          {uploadPreview.length > 0 && (
            <div>
              <p style={{ margin: '0 0 10px', fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>Preview data ({uploadPreview.length} baris):</p>
              <div className="table-scroll" style={{ maxHeight: 220, overflowY: 'auto', border: '1px solid var(--border-subtle)', borderRadius: 8 }}>
                <table className="data-table">
                  <thead>
                    <tr style={{ background: 'var(--bg-elevated)', position: 'sticky', top: 0 }}>
                      {Object.keys(uploadPreview[0]).map(k => (
                        <th key={k} style={{ padding: '6px 10px', textAlign: 'left', color: 'var(--accent-primary)', fontWeight: 500, whiteSpace: 'nowrap', borderBottom: '1px solid var(--border-default)' }}>{k}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {uploadPreview.map((row, i) => (
                      <tr key={i} style={{ borderBottom: '0.5px solid var(--border-subtle)' }}>
                        {Object.values(row).map((val, j) => (
                          <td key={j} style={{ padding: '5px 10px', whiteSpace: 'nowrap', color: 'var(--text-primary)' }}>{val}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 14 }}>
                <button onClick={() => { setUploadPreview([]); setUploadNotif('') }}
                  style={{ padding: '8px 18px', borderRadius: 8, border: '1px solid var(--border-default)', background: 'var(--bg-surface)', cursor: 'pointer', fontSize: 13, color: 'var(--text-secondary)' }}>Batal</button>
                <button onClick={handleUploadSimpan} disabled={uploading}
                  style={{ padding: '8px 24px', borderRadius: 8, border: 'none', background: 'var(--accent-primary)', color: 'var(--primary-foreground)', cursor: 'pointer', fontSize: 13, fontWeight: 600 }}>
                  {uploading ? 'Menyimpan...' : 'Simpan ' + uploadPreview.length + ' data'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
      {showForm && (
        <div className="widget-card" style={{ ...ui.glass, padding: 24, marginBottom: 24 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
            <p style={{ margin: 0, fontWeight: 600, fontSize: 16, color: 'var(--text-primary)' }}>{editId ? 'Edit data kampanye' : 'Input data kampanye baru'}</p>
            <button onClick={() => { setShowForm(false); setEditId(null) }} style={{ background: 'none', border: 'none', fontSize: 22, cursor: 'pointer', color: 'var(--text-muted)' }}>×</button>
          </div>

          {/* Pilih platform PERTAMA */}
          <div style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border-default)', borderRadius: 10, padding: 16, marginBottom: 20 }}>
            <p style={{ margin: '0 0 10px', fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>1. Pilih platform terlebih dahulu</p>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              {Object.entries(PLATFORM_CONFIG).map(([key, pc]) => (
                <button key={key} onClick={() => handlePlatformChange(key)}
                  style={{ padding: '10px 20px', borderRadius: 8, fontSize: 13, fontWeight: 500, cursor: 'pointer', border: '2px solid', borderColor: formPlatform === key ? pc.color.text : 'var(--border-default)', background: formPlatform === key ? pc.color.bg : 'var(--bg-surface)', color: formPlatform === key ? pc.color.text : 'var(--accent-primary)' }}>
                  {pc.label}
                </button>
              ))}
            </div>
          </div>

          {/* Info dasar */}
          <p style={{ margin: '0 0 10px', fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>2. Informasi kampanye</p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: 12, marginBottom: 20 }}>
            {[
              { label: 'Tanggal *', name: 'tanggal', type: 'date' },
            ].map(f => (
              <div key={f.name}>
                <label style={{ fontSize: 12, color: 'var(--text-secondary)', fontWeight: 500, display: 'block', marginBottom: 5 }}>{f.label}</label>
                <input type={f.type} name={f.name} value={form[f.name] || ''} onChange={handleChange} placeholder={f.placeholder || ''}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: 8, border: '1px solid var(--border-default)', fontSize: 13, color: 'var(--text-primary)', background: 'var(--bg-surface)', boxSizing: 'border-box' }} />
              </div>
            ))}
            {formPlatform === 'shopee' ? (
              <div>
                <label style={{ fontSize: 12, color: 'var(--text-secondary)', fontWeight: 500, display: 'block', marginBottom: 5 }}>Jenis Kampanye *</label>
                <select name="nama_kampanye" value={form.nama_kampanye || ''} onChange={handleChange}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: 8, border: '1px solid var(--border-default)', fontSize: 13, color: 'var(--text-primary)', background: 'var(--bg-surface)', boxSizing: 'border-box' }}>
                  <option value="">-- Pilih jenis kampanye --</option>
                  <option value="Iklan Produk">Iklan Produk</option>
                  <option value="Iklan Toko">Iklan Toko</option>
                  <option value="Iklan Live">Iklan Live</option>
                </select>
              </div>
            ) : (
              <div>
                <label style={{ fontSize: 12, color: 'var(--text-secondary)', fontWeight: 500, display: 'block', marginBottom: 5 }}>Jenis Kampanye *</label>
                <input type="text" name="nama_kampanye" value={form.nama_kampanye || ''} onChange={handleChange}
                  placeholder="cth: Flash Sale Juni"
                  style={{ width: '100%', padding: '8px 12px', borderRadius: 8, border: '1px solid var(--border-default)', fontSize: 13, color: 'var(--text-primary)', background: 'var(--bg-surface)', boxSizing: 'border-box' }} />
              </div>
            )}
            <div>
              <label style={{ fontSize: 12, color: 'var(--text-secondary)', fontWeight: 500, display: 'block', marginBottom: 5 }}>Status</label>
              <select name="status" value={form.status || 'aktif'} onChange={handleChange}
                style={{ width: '100%', padding: '8px 12px', borderRadius: 8, border: '1px solid var(--border-default)', fontSize: 13, color: 'var(--text-primary)', background: 'var(--bg-surface)' }}>
                <option value="aktif">Aktif</option>
                <option value="pause">Pause</option>
                <option value="selesai">Selesai</option>
              </select>
            </div>
          </div>

          {/* Metrik per platform */}
          <p style={{ margin: '0 0 10px', fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            3. Metrik {PLATFORM_CONFIG[formPlatform].label}
          </p>
          {PLATFORM_CONFIG[formPlatform].fields.map(section => (
            <div key={section.section} style={{ marginBottom: 16 }}>
              <p style={{ margin: '0 0 8px', fontSize: 11, fontWeight: 600, color: 'var(--accent-primary)', textTransform: 'uppercase', letterSpacing: '0.06em', background: 'var(--bg-elevated)', padding: '4px 10px', borderRadius: 4, display: 'inline-block' }}>{section.section}</p>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 160px), 1fr))', gap: 10 }}>
                {section.fields.map(f => (
                  <div key={f.name}>
                    <label style={{ fontSize: 12, color: 'var(--text-secondary)', fontWeight: 500, display: 'block', marginBottom: 5 }}>{f.label}</label>
                    <input type="number" name={f.name} value={form[f.name] || ''} onChange={handleChange} onBlur={handleBlur}
                      readOnly={f.auto} placeholder={f.auto ? 'otomatis' : '0'}
                      style={{ width: '100%', padding: '8px 12px', borderRadius: 8, border: '1px solid var(--border-default)', fontSize: 13, color: f.auto ? 'var(--accent-primary)' : 'var(--text-primary)', background: f.auto ? 'var(--bg-elevated)' : 'var(--bg-surface)', boxSizing: 'border-box' }} />
                  </div>
                ))}
              </div>
            </div>
          ))}

          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 8 }}>
            <button onClick={() => { setShowForm(false); setForm(buildEmpty(formPlatform)); setEditId(null) }}
              style={{ padding: '9px 20px', borderRadius: 8, border: '1px solid var(--border-default)', background: 'var(--bg-surface)', cursor: 'pointer', fontSize: 13, color: 'var(--text-secondary)' }}>Batal</button>
            <button onClick={handleSubmit} disabled={saving}
              style={{ padding: '9px 24px', borderRadius: 8, border: 'none', background: 'var(--accent-primary)', color: 'var(--primary-foreground)', cursor: 'pointer', fontSize: 13, fontWeight: 600 }}>
              {saving ? 'Menyimpan...' : editId ? 'Perbarui data' : 'Simpan data'}
            </button>
          </div>
        </div>
      )}

      <FilterToolbar stacked>
        <FilterToolbarRow>
          <div className="filter-toolbar-zone">
            <FilterInlineField id="ads-date-start" label="Dari">
              <input id="ads-date-start" type="date" value={filterStart} onChange={(e) => setFilterStart(e.target.value)} aria-label="Tanggal mulai" />
            </FilterInlineField>
            <span className="filter-date-dash" aria-hidden="true">—</span>
            <FilterInlineField id="ads-date-end" label="Sampai">
              <input id="ads-date-end" type="date" value={filterEnd} onChange={(e) => setFilterEnd(e.target.value)} aria-label="Tanggal akhir" />
            </FilterInlineField>
            {(filterStart && filterEnd) ? (
              <button
                type="button"
                className="filter-toolbar-ghost"
                onClick={() => { setFilterStart(firstDayOfMonth); setFilterEnd(lastDayOfMonth); setFilterJenisShopee('semua') }}
              >
                Reset
              </button>
            ) : null}
            {activeTab === 'shopee' ? (
              <div className="filter-seg-group" role="group" aria-label="Jenis iklan Shopee">
                {[
                  { id: 'semua', label: 'Semua Iklan' },
                  { id: 'Iklan Produk', label: 'Iklan Produk' },
                  { id: 'Iklan Toko', label: 'Iklan Toko' },
                  { id: 'Iklan Live', label: 'Iklan Live' },
                ].map((j) => (
                  <button
                    key={j.id}
                    type="button"
                    className={`filter-seg${filterJenisShopee === j.id ? ' is-active' : ''}`}
                    aria-pressed={filterJenisShopee === j.id}
                    onClick={() => setFilterJenisShopee(j.id)}
                  >
                    {j.label}
                  </button>
                ))}
              </div>
            ) : null}
            {(filterStart && filterEnd) ? (
              <span className="filter-toolbar-meta">
                vs {prevRange ? `${prevRange.start} s/d ${prevRange.end}` : ''}
              </span>
            ) : null}
          </div>
          <div className="filter-toolbar-actions">
            {activeTab === 'shopee' && !adsAuthStatus?.connected ? (
              <a href="/shopee-auth" className="filter-toolbar-ghost">
                <Link2 size={14} /> Hubungkan API Ads
              </a>
            ) : null}
            <button
              type="button"
              className="filter-toolbar-ghost"
              onClick={() => { setShowUpload(true); setUploadPlatform(activeTab) }}
            >
              <Upload size={14} /> Upload
            </button>
            <button
              type="button"
              className="filter-toolbar-cta"
              onClick={() => { setShowForm(true); setFormPlatform(activeTab); setForm(buildEmpty(activeTab)); setEditId(null) }}
            >
              <Plus size={14} /> Input
            </button>
            <ExportButtons
              filename={`ads-${activeTab}`}
              columns={[
                { label: 'Tgl', key: 'tanggal' },
                ...(TABLE_COLS[activeTab] || []).map((col) => ({ label: col.label, key: col.key })),
              ]}
              rows={filtered}
            />
          </div>
        </FilterToolbarRow>
        <FilterToolbarRow>
          <div className="channel-seg" role="group" aria-label="Platform ads">
            {[
              { id: 'shopee', label: 'Shopee Ads', logo: 'Shopee' },
              { id: 'tiktok', label: 'TikTok GMV Max', logo: 'TikTok' },
              { id: 'meta', label: 'Meta Ads', logo: 'Meta' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={`filter-seg${activeTab === tab.id ? ' is-active' : ''}`}
                aria-pressed={activeTab === tab.id}
                onClick={() => setActiveTab(tab.id)}
              >
                {tab.logo ? (
                  <ChannelLogo channel={tab.logo} size={16} />
                ) : (
                  <Megaphone size={14} />
                )} {tab.label}
              </button>
            ))}
          </div>
        </FilterToolbarRow>
      </FilterToolbar>

      {/* ANOMALI ALERT */}
      {anomaliAds.length > 0 && (
        <div style={{ background:'var(--status-warning-bg)',
          border:'1px solid var(--border-default)',
          borderLeft:'4px solid var(--accent-primary)',
          borderRadius:10, padding:'14px 18px', marginBottom:20 }}>
          <p style={{ margin:'0 0 8px', fontWeight:700,
            fontSize:13, color: 'var(--text-primary)', display:'flex', alignItems:'center', gap:6 }}>
            <TriangleAlert size={14} strokeWidth={2.2} /> {anomaliAds.length} anomali terdeteksi minggu ini
          </p>
          {anomaliAds.map((a,i) => (
            <p key={i} style={{ margin:'2px 0',
              fontSize:13, color:'var(--text-secondary)' }}>• {a}</p>
          ))}
        </div>
      )}

      {/* SUMMARY CARDS MINGGU INI */}
      {(() => {
        const adsCards = summaryCards[activeTab] || []
        const adsLead = adsCards.find((m) => m.label === 'Total omzet') || adsCards[0]
        const adsRest = adsCards.filter((m) => m !== adsLead)
        if (!adsLead) return null
        return (
          <KpiStage
            days={compareDays}
            lead={{
              label: adsLead.label,
              value: adsLead.value,
              growth: Number(growthPct(adsLead.curr, adsLead.prev)),
            }}
            items={adsRest.map((m) => ({
              label: m.label,
              value: m.value,
              growth: Number(growthPct(m.curr, m.prev)),
              lowerIsBetter: m.label === 'Total biaya iklan' || m.label === 'CPA rata-rata',
              icon: m.icon,
              color: m.color,
            }))}
          />
        )
      })()}

      {/* ── RINGKASAN AI ── */}
      <div className="glass-box" style={{ padding:20, marginBottom:20 }}>
        <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:16, flexWrap:'wrap', gap:10 }}>
          <div style={{ display:'flex', alignItems:'center', gap:10 }}>
            <div style={{ width:32, height:32, borderRadius:8, background: 'var(--accent-primary)', color: 'var(--primary-foreground)', display:'flex', alignItems:'center', justifyContent:'center' }}><Sparkles size={16} strokeWidth={2.2} /></div>
            <div>
              <p style={{ margin:0, fontWeight:700, fontSize:14, color: 'var(--text-primary)' }}>
                Ringkasan AI
              </p>
              <p style={{ margin:0, fontSize:11, color: 'var(--accent-primary)' }}>
                {filterStart} – {filterEnd}
              </p>
            </div>
          </div>
          <button onClick={generateAI} disabled={aiLoading}
            style={{
              padding:'8px 18px', borderRadius:8, fontSize:13, fontWeight:600,
              cursor: aiLoading ? 'default' : 'pointer', border:'none',
              background: aiLoading ? 'var(--border-default)' : 'var(--accent-primary)',
              color: aiLoading ? 'var(--accent-primary)' : 'var(--primary-foreground)',
              display:'flex', alignItems:'center', gap:6,
            }}>
            {aiLoading ? (
              <>
                <span style={{ width:14, height:14, borderRadius:'50%', border:'2px solid var(--accent-primary)', borderTop:'2px solid var(--accent-primary)', animation:'spin 1s linear infinite', display:'inline-block' }}/>
                Menganalisis...
              </>
            ) : (
              <><Sparkles size={14} strokeWidth={2.2} /> {aiText ? 'Perbarui' : 'Generate'} Analisis</>
            )}
          </button>
        </div>

        {aiError && <p style={{ color: 'var(--status-negative)', fontSize:13, margin:0 }}>{aiError}</p>}

        {!aiText && !aiLoading && (
          <div style={{ textAlign:'center', padding:'20px 0', border:'1px dashed var(--border-default)', borderRadius:10, background:'rgba(243,228,251,0.45)' }}>
            <p style={{ fontSize:13, color: 'var(--accent-primary)', margin:0 }}>Generate analisis untuk ringkasan metrik iklan.</p>
          </div>
        )}

        {aiText && (
          <div style={{ fontSize:14, lineHeight:1.7, color: 'var(--text-secondary)', background: 'var(--bg-elevated)', borderRadius:10, padding:'16px 20px', border:'1px solid var(--border-default)' }}
            dangerouslySetInnerHTML={{ __html: analysisToHtml(aiText) }}
          />
        )}
      </div>

      {/* ── AI CHAT ── */}
      <div className="glass-box" style={{ marginBottom:20, overflow:'hidden' }}>

        {/* Header — bisa diklik buka/tutup */}
        <div onClick={() => setChatOpen(o => !o)}
          style={{ display:'flex', justifyContent:'space-between', alignItems:'center', padding:'16px 20px', cursor:'pointer', userSelect:'none', background: chatOpen ? 'rgba(243,228,251,0.45)' : 'transparent', borderBottom: chatOpen ? '1px solid var(--border-default)' : 'none' }}>
          <div style={{ display:'flex', alignItems:'center', gap:10 }}>
            <div style={{ width:32, height:32, borderRadius:8, background: 'var(--accent-primary)', color: 'var(--primary-foreground)', display:'flex', alignItems:'center', justifyContent:'center' }}><MessageCircle size={16} strokeWidth={2.2} /></div>
            <div>
              <p style={{ margin:0, fontWeight:700, fontSize:14, color: 'var(--text-primary)' }}>Tanya AI tentang data {PLATFORM_CONFIG[activeTab].label}</p>
              <p style={{ margin:0, fontSize:11, color: 'var(--text-muted)' }}>
                {chatMessages.length > 0 ? `${Math.floor(chatMessages.length/2)} pertanyaan dijawab` : 'Klik untuk mulai tanya jawab'}
              </p>
            </div>
          </div>
          <div style={{ display:'flex', alignItems:'center', gap:8 }}>
            {chatMessages.length > 0 && (
              <button onClick={e => { e.stopPropagation(); setChatMessages([]); setChatInput('') }}
                style={{ fontSize:11, padding:'3px 10px', borderRadius:6, border:'1px solid var(--border-default)', background: 'var(--bg-surface)', color: 'var(--accent-primary)', cursor:'pointer' }}>
                Reset chat
              </button>
            )}
            <ChevronDown size={18} strokeWidth={2.2} style={{ color: 'var(--text-primary)', transition:'transform 0.2s', transform: chatOpen ? 'rotate(180deg)' : 'rotate(0deg)' }} />
          </div>
        </div>

        {/* Body chat */}
        {chatOpen && (
          <div>
            {/* Riwayat pesan */}
            <div style={{ maxHeight:360, overflowY:'auto', padding:'16px 20px', display:'flex', flexDirection:'column', gap:12 }}>

              {/* Contoh pertanyaan awal */}
              {chatMessages.length === 0 && (
                <div style={{ textAlign:'center', padding:'16px 0' }}>
                  <p style={{ fontSize:13, color: 'var(--text-muted)', margin:'0 0 12px' }}>Contoh pertanyaan:</p>
                  <div style={{ display:'flex', flexWrap:'wrap', gap:8, justifyContent:'center' }}>
                    {[
                      activeTab === 'shopee' ? 'Kenapa CTR Iklan Produk rendah?' : activeTab === 'tiktok' ? 'Bagaimana efisiensi budget TikTok?' : 'Analisis CPM Meta bulan ini',
                      'Apa penyebab ROI turun?',
                      'Campaign mana yang paling efisien?',
                      'Rekomendasi untuk meningkatkan konversi',
                      'Bandingkan performa vs periode lalu',
                    ].map(q => (
                      <button key={q} onClick={() => setChatInput(q)}
                        style={{ fontSize:12, padding:'6px 14px', borderRadius:20, border:'1px solid var(--border-default)', background: 'var(--bg-elevated)', color: 'var(--accent-primary)', cursor:'pointer' }}>
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Pesan */}
              {chatMessages.map((msg, i) => (
                <div key={i} style={{ display:'flex', justifyContent: msg.role === 'user' ? 'flex-end' : 'flex-start' }}>
                  {msg.role === 'assistant' && (
                    <div style={{ width:28, height:28, borderRadius:6, background: 'var(--accent-primary)', color: 'var(--primary-foreground)', display:'flex', alignItems:'center', justifyContent:'center', marginRight:8, flexShrink:0, alignSelf:'flex-end' }}><Sparkles size={14} strokeWidth={2.2} /></div>
                  )}
                  <div style={{
                    maxWidth:'75%', padding:'10px 14px',
                    borderRadius: msg.role === 'user' ? '12px 12px 2px 12px' : '12px 12px 12px 2px',
                    background: msg.role === 'user' ? 'var(--accent-primary)' : msg.error ? 'var(--status-negative-bg)' : 'var(--bg-elevated)',
                    color: msg.role === 'user' ? 'var(--primary-foreground)' : msg.error ? 'var(--status-negative)' : 'var(--text-secondary)',
                    fontSize:13, lineHeight:1.6,
                    border: msg.role === 'user' ? 'none' : '1px solid var(--border-default)',
                  }}
                    dangerouslySetInnerHTML={{ __html: msg.role === 'assistant'
                      ? msg.content
                          .replace(/\*\*(.*?)\*\*/g, '<strong style="color:var(--accent-primary)">$1</strong>')
                          .replace(/\n/g, '<br/>')
                      : msg.content
                    }}
                  />
                  {msg.role === 'user' && (
                    <div style={{ width:28, height:28, borderRadius:6, background: 'var(--bg-elevated)', display:'flex', alignItems:'center', justifyContent:'center', fontSize:12, marginLeft:8, flexShrink:0, alignSelf:'flex-end', color: 'var(--accent-primary)', fontWeight:700 }}>K</div>
                  )}
                </div>
              ))}

              {/* Loading */}
              {chatLoading && (
                <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                  <div style={{ width:28, height:28, borderRadius:6, background: 'var(--accent-primary)', color: 'var(--primary-foreground)', display:'flex', alignItems:'center', justifyContent:'center' }}><Sparkles size={14} strokeWidth={2.2} /></div>
                  <div style={{ padding:'10px 14px', borderRadius:'12px 12px 12px 2px', background: 'var(--bg-elevated)', border:'1px solid var(--border-default)', display:'flex', gap:4, alignItems:'center' }}>
                    {[0,1,2].map(i => (
                      <div key={i} style={{ width:6, height:6, borderRadius:'50%', background: 'var(--accent-primary)', animation:'pulse 1.2s ease-in-out infinite', animationDelay:`${i*0.2}s` }}/>
                    ))}
                  </div>
                </div>
              )}
              <div ref={chatEndRef} />
            </div>

            {/* Input */}
            <div style={{ padding:'12px 20px', borderTop:'1px solid var(--border-default)', background: 'var(--bg-elevated)', display:'flex', gap:10, alignItems:'flex-end' }}>
              <textarea
                value={chatInput}
                onChange={e => setChatInput(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendChat() } }}
                placeholder="Tanya tentang performa iklan... (Enter untuk kirim)"
                rows={2}
                style={{ flex:1, padding:'10px 14px', borderRadius:10, border:'1px solid var(--border-default)', fontSize:13, color: 'var(--text-primary)', background: 'var(--bg-surface)', outline:'none', resize:'none', fontFamily:'inherit', lineHeight:1.5 }}
              />
              <button onClick={sendChat} disabled={chatLoading || !chatInput.trim()}
                style={{ padding:'10px 18px', borderRadius:10, border:'none', fontSize:13, fontWeight:600, height:42, cursor: chatLoading || !chatInput.trim() ? 'default' : 'pointer', background: chatLoading || !chatInput.trim() ? 'var(--border-default)' : 'var(--accent-primary)', color: chatLoading || !chatInput.trim() ? 'var(--accent-primary)' : 'var(--primary-foreground)', whiteSpace:'nowrap' }}>
                Kirim ↑
              </button>
            </div>
          </div>
        )}
      </div>

      {/* GRAFIK TREN HARIAN PER PLATFORM */}
      {(() => {
        const chartData = grafikHarian[activeTab] || []
        const platformColor = {
          shopee: { gmv: 'var(--chart-shopee)', biaya: 'var(--status-negative)', roas: 'var(--accent-primary)' },
          tiktok: { gmv: 'var(--chart-tiktok)', biaya: 'var(--status-negative)', roas: 'var(--accent-primary)' },
          meta:   { gmv: 'var(--accent-primary)', biaya: 'var(--status-negative)', roas: 'var(--chart-website)' },
        }[activeTab]

        return (
          <AdsTrendChart
            data={chartData}
            colors={platformColor}
            hidden={hiddenTrend}
            onLegendClick={onTrendLegendClick}
          />
        )
      })()}

      {loading ? (
        <LoadingState label="Memuat data..." />
      ) : (
        <>
          {/* ── TABEL DATA ── */}
          <div className="widget-card" style={{ ...ui.glass, padding: 22 }}>
            <div className="widget-head">
              <h2 className="widget-title">
                Detail kampanye — <span style={{ color: cfg.color.text }}>{cfg.label}</span>
              </h2>
              <p className="widget-meta">{rows.length} kampanye</p>
            </div>
            {rows.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '40px 0', color: 'var(--text-muted)' }}>
                <p style={{ fontSize: 14, margin: '0 0 8px' }}>
                  {activeTab === 'shopee' && filterJenisShopee === 'Iklan Live'
                    ? 'Belum ada data Iklan Live pada periode ini'
                    : 'Belum ada data untuk bulan ini'}
                </p>
                <p style={{ fontSize: 12, margin: 0 }}>
                  {activeTab === 'shopee' && filterJenisShopee === 'Iklan Live'
                    ? 'Unggah CSV tab Iklan Live Seller Centre, input manual, atau sync ulang. Sisa setelah Iklan Produk dan Iklan Toko masuk ke filter ini.'
                    : `Klik "Input data" untuk menambahkan kampanye ${cfg.label}`}
                </p>
              </div>
            ) : (
              <div className="table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th style={thStyle('left')}>Tgl</th>
                      {TABLE_COLS[activeTab].map(col => (
                        <th key={col.key} style={thStyle(col.key === 'nama_kampanye' ? 'left' : 'right')}>{col.label}</th>
                      ))}
                      <th style={thStyle('right')}>Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rowsPaginated.map(row => {
                      const sb = statusBadge[row.status] || statusBadge.aktif
                      return (
                        <tr key={row.id}>
                          <td style={tdStyle('left')}>{row.tanggal}</td>
                          {TABLE_COLS[activeTab].map(col => (
                            <td key={col.key} style={tdStyle(col.key === 'nama_kampanye' ? 'left' : 'right', {
                              strong: col.key === 'roi' || col.key === 'nama_kampanye',
                              danger: col.key === 'roi' && Number(row[col.key]) < 2,
                              color: col.key === 'roi'
                                ? (Number(row[col.key]) >= 2 ? 'var(--status-positive)' : 'var(--status-negative)')
                                : undefined,
                            })}>
                              {col.key === 'status'
                                ? <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 20, background: sb.bg, color: sb.text, fontWeight: 500 }}>{sb.label}</span>
                                : col.fmt(row[col.key])}
                            </td>
                          ))}
                          <td style={tdStyle('right', { nowrap: true })}>
                            <button onClick={() => handleEdit(row, activeTab)}
                              style={{ fontSize: 11, padding: '3px 10px', borderRadius: 6, border: '1px solid var(--border-default)', background: 'var(--bg-surface)', cursor: 'pointer', marginRight: 6, color: 'var(--text-secondary)' }}>Edit</button>
                            <button onClick={() => handleDelete(row.id, activeTab)}
                              style={{ fontSize: 11, padding: '3px 10px', borderRadius: 6, border: '1px solid var(--status-negative)', background: 'var(--status-negative-bg)', color: 'var(--status-negative)', cursor: 'pointer' }}>Hapus</button>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
                {totalHalaman > 1 && (
                  <div style={{
                    display: 'flex', justifyContent: 'space-between',
                    alignItems: 'center', marginTop: 16, paddingTop: 14,
                    borderTop: '1px solid var(--border-subtle)'
                  }}>
                    <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)' }}>
                      Menampilkan {((halamanTabel-1)*BARIS_PER_HALAMAN)+1}–
                      {Math.min(halamanTabel*BARIS_PER_HALAMAN, filtered.length)}
                      {' '}dari {filtered.length} kampanye
                    </p>
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                      <button
                        onClick={() => setHalamanTabel(p => Math.max(1, p-1))}
                        disabled={halamanTabel === 1}
                        style={{
                          padding: '6px 14px', borderRadius: 8, fontSize: 12,
                          border: '1px solid var(--border-default)',
                          background: halamanTabel === 1 ? 'var(--bg-elevated)' : 'var(--bg-surface)',
                          color: 'var(--text-secondary)',
                          cursor: halamanTabel === 1 ? 'default' : 'pointer',
                          fontWeight: 500,
                        }}>
                        ← Prev
                      </button>
                      {Array.from({ length: totalHalaman }, (_, i) => i + 1)
                        .filter(p => {
                          if (totalHalaman <= 5) return true
                          if (p === 1 || p === totalHalaman) return true
                          if (Math.abs(p - halamanTabel) <= 1) return true
                          return false
                        })
                        .reduce((acc, p, idx, arr) => {
                          if (idx > 0 && p - arr[idx-1] > 1) {
                            acc.push('...')
                          }
                          acc.push(p)
                          return acc
                        }, [])
                        .map((p, idx) => p === '...' ? (
                          <span key={'e'+idx} style={{
                            fontSize: 12, color: 'var(--text-muted)', padding: '0 4px'
                          }}>...</span>
                        ) : (
                          <button key={p} onClick={() => setHalamanTabel(p)}
                            style={{
                              padding: '6px 10px', borderRadius: 8, fontSize: 12,
                              border: '1px solid',
                              borderColor: halamanTabel === p ? 'var(--accent-primary)' : 'var(--border-default)',
                              background: halamanTabel === p
                                ? 'var(--accent-primary)' : 'var(--bg-surface)',
                              color: halamanTabel === p ? 'var(--primary-foreground)' : 'var(--text-secondary)',
                              fontWeight: halamanTabel === p ? 600 : 400,
                              cursor: 'pointer',
                              minWidth: 32,
                            }}>
                            {p}
                          </button>
                        ))
                      }
                      <button
                        onClick={() => setHalamanTabel(p => Math.min(totalHalaman, p+1))}
                        disabled={halamanTabel === totalHalaman}
                        style={{
                          padding: '6px 14px', borderRadius: 8, fontSize: 12,
                          border: '1px solid var(--border-default)',
                          background: halamanTabel === totalHalaman ? 'var(--bg-elevated)' : 'var(--bg-surface)',
                          color: 'var(--text-secondary)',
                          cursor: halamanTabel === totalHalaman ? 'default' : 'pointer',
                          fontWeight: 500,
                        }}>
                        Next →
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </>
      )}
      <style>{`
        @keyframes spin { to { transform: rotate(360deg) } }
        @keyframes pulse { 0%,100%{opacity:0.3;transform:scale(0.8)} 50%{opacity:1;transform:scale(1)} }
      `}</style>
    </div>
  )
}