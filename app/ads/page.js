'use client'
import { useState, useEffect, useRef } from 'react'
import { supabase } from '../../lib/supabase'
import { downloadTemplate, parseExcel } from '../../lib/excelTemplate'
import { previousComparisonRange } from '../../lib/marketplace/pengunjungPeriode'
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid,
  Tooltip, Legend, ResponsiveContainer
} from 'recharts'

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
  shopee: { label: 'Shopee Ads', table: 'ads_shopee', fields: SHOPEE_FIELDS, color: { bg: '#FFF0E6', text: '#993C1D' } },
  tiktok: { label: 'TikTok GMV Max', table: 'ads_tiktok', fields: TIKTOK_FIELDS, color: { bg: '#F0F0FF', text: '#3C3489' } },
  meta:   { label: 'Meta Ads', table: 'ads_meta', fields: META_FIELDS, color: { bg: '#E6F1FB', text: '#0C447C' } },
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
  aktif:   { bg: '#DCFCE7', text: '#166534', label: 'Aktif' },
  pause:   { bg: '#FEF9C3', text: '#854D0E', label: 'Pause' },
  selesai: { bg: '#FEE2E2', text: '#991B1B', label: 'Selesai' },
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
  const [syncLoading, setSyncLoading]   = useState(false)
  const [syncMsg, setSyncMsg]           = useState('')
  const [showSyncPanel, setShowSyncPanel] = useState(false)
  const [adsAuthStatus, setAdsAuthStatus] = useState(null)
  const [syncStart, setSyncStart]       = useState(firstDayOfMonth)
  const [syncEnd, setSyncEnd]           = useState(lastDayOfMonth)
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

    // Next.js pakai pushState saat navigasi Link
    // Override pushState agar bisa dideteksi
    const originalPushState = window.history.pushState
    window.history.pushState = function(...args) {
      originalPushState.apply(this, args)
      handleUrlChange()
    }

    return () => {
      window.removeEventListener('popstate', handleUrlChange)
      window.history.pushState = originalPushState
    }
  }, [])

  useEffect(() => { fetchAll() }, [activeTab, filterStart, filterEnd])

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

  async function fetchAll() {
    setLoading(true)

    const [r1, r2, r3] = await Promise.all([
      supabase.from('ads_shopee').select('*').order('tanggal', { ascending: false }),
      supabase.from('ads_tiktok').select('*').order('tanggal', { ascending: false }),
      supabase.from('ads_meta').select('*').order('tanggal', { ascending: false }),
    ])

    setData({
      shopee: r1.data || [],
      tiktok: r2.data || [],
      meta:   r3.data || [],
    })

    setGrafikHarian({
      shopee: buildGrafikHarian(r1.data, filterStart, filterEnd),
      tiktok: buildGrafikHarian(r2.data, filterStart, filterEnd),
      meta:   buildGrafikHarian(r3.data, filterStart, filterEnd),
    })

    const thisWeek = getWeekRange(0)
    const lastWeek = getWeekRange(1)
    const tbl = PLATFORM_CONFIG[activeTab]?.table
    const activeData = activeTab === 'shopee' ? (r1.data||[])
      : activeTab === 'tiktok' ? (r2.data||[])
      : (r3.data||[])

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

    setLoading(false)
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
    fetchAll()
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
    fetchAll()
  }

  async function generateAI() {
    setAiLoading(true)
    setAiText('')
    setAiError('')

    const cards = summaryCards[activeTab] || []
    const dataRingkas = cards.map(c => `${c.label}: ${c.value}`).join(', ')
    const platformLabel = PLATFORM_CONFIG[activeTab].label

    const konteks = `Kamu adalah analis digital marketing e-commerce Indonesia.
Analisis performa iklan ${platformLabel} berikut dalam Bahasa Indonesia, maksimal 3 paragraf singkat.
Gunakan **bold** untuk angka atau insight penting.

Periode: ${filterStart} s/d ${filterEnd}
Pembanding bulan kalender sebelumnya: ${prevRange ? `${prevRange.start} s/d ${prevRange.end}` : '-'}
Platform: ${platformLabel}
${activeTab === 'shopee' && filterJenisShopee !== 'semua' ? `Filter: ${filterJenisShopee}` : ''}

Data summary:
${dataRingkas}

${anomaliAds.length > 0 ? `Anomali terdeteksi: ${anomaliAds.join(', ')}` : 'Tidak ada anomali terdeteksi.'}

Berikan: ringkasan performa iklan, temuan penting (ROI/ROAS, efisiensi biaya, konversi), dan 2 rekomendasi konkret yang bisa langsung dieksekusi tim marketing.`

    try {
      const res  = await fetch('/api/ai-analysis', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: konteks }),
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
Pembanding bulan kalender sebelumnya: ${prevRange ? `${prevRange.start} s/d ${prevRange.end}` : '-'}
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

  async function handleSyncMeta() {
    setSyncLoading(true)
    setSyncMsg('')
    try {
      const res  = await fetch('/api/meta-ads-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tanggal_start: syncStart, tanggal_end: syncEnd }),
      })
      const json = await res.json()
      if (json.error) throw new Error(json.error)
      setSyncMsg(`✅ ${json.message} · Periode: ${json.periode}`)
      fetchAll()
    } catch (err) {
      setSyncMsg(`❌ Gagal sync: ${err.message}`)
    }
    setSyncLoading(false)
  }

  async function handleSyncShopeeAds() {
    setSyncLoading(true)
    setSyncMsg('')
    try {
      const res  = await fetch('/api/shopee-ads-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tanggal_start: syncStart, tanggal_end: syncEnd }),
      })
      const json = await res.json()
      if (json.error) throw new Error(json.error)
      setSyncMsg(`✅ ${json.message} · Periode: ${json.periode}${json.ads_app ? ' · app Ads 2049732' : ''}`)
      fetchAll()
    } catch (err) {
      setSyncMsg(`❌ Gagal sync: ${err.message}`)
    }
    setSyncLoading(false)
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
      fetchAll()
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
      { label: 'Total biaya iklan', value: fmtRp(sumF(filtered, 'biaya_iklan')), curr: sumF(filtered, 'biaya_iklan'), prev: sumF(prevFiltered, 'biaya_iklan') },
      { label: 'Total omzet', value: fmtRp(sumF(filtered, 'omzet')), curr: sumF(filtered, 'omzet'), prev: sumF(prevFiltered, 'omzet'), highlight: true },
      { label: 'ROI rata-rata', value: fmtX(weightedRoi(filtered)), curr: weightedRoi(filtered), prev: weightedRoi(prevFiltered) },
      { label: 'Total pesanan', value: fmt(sumF(filtered, 'pesanan')), curr: sumF(filtered, 'pesanan'), prev: sumF(prevFiltered, 'pesanan') },
      { label: 'Total impresi', value: fmt(sumF(filtered, 'impresi')), curr: sumF(filtered, 'impresi'), prev: sumF(prevFiltered, 'impresi') },
      { label: 'Total klik', value: fmt(sumF(filtered, 'klik')), curr: sumF(filtered, 'klik'), prev: sumF(prevFiltered, 'klik') },
      { label: 'Total ATC', value: fmt(sumF(filtered, 'atc')), curr: sumF(filtered, 'atc'), prev: sumF(prevFiltered, 'atc') },
      { label: 'AOV rata-rata', value: fmtRp(weightedAov(filtered)), curr: weightedAov(filtered), prev: weightedAov(prevFiltered) },
    ],
    tiktok: [
      { label: 'Total biaya iklan', value: fmtRp(sumF(filtered, 'biaya_iklan')), curr: sumF(filtered, 'biaya_iklan'), prev: sumF(prevFiltered, 'biaya_iklan') },
      { label: 'Total omzet', value: fmtRp(sumF(filtered, 'omzet')), curr: sumF(filtered, 'omzet'), prev: sumF(prevFiltered, 'omzet'), highlight: true },
      { label: 'ROI rata-rata', value: fmtX(avg(filtered, 'roi')), curr: Number(avg(filtered, 'roi')), prev: Number(avg(prevFiltered, 'roi')) },
      { label: 'Total pesanan', value: fmt(sumF(filtered, 'pesanan')), curr: sumF(filtered, 'pesanan'), prev: sumF(prevFiltered, 'pesanan') },
      { label: 'CPA rata-rata', value: fmtRp(avg(filtered, 'cpa')), curr: Number(avg(filtered, 'cpa')), prev: Number(avg(prevFiltered, 'cpa')) },
    ],
    meta: [
      { label: 'Total biaya iklan', value: fmtRp(sumF(filtered, 'biaya_iklan')), curr: sumF(filtered, 'biaya_iklan'), prev: sumF(prevFiltered, 'biaya_iklan') },
      { label: 'Total omzet', value: fmtRp(sumF(filtered, 'omzet')), curr: sumF(filtered, 'omzet'), prev: sumF(prevFiltered, 'omzet'), highlight: true },
      { label: 'ROI rata-rata', value: fmtX(avg(filtered, 'roi')), curr: Number(avg(filtered, 'roi')), prev: Number(avg(prevFiltered, 'roi')) },
      { label: 'Total pesanan', value: fmt(sumF(filtered, 'pesanan')), curr: sumF(filtered, 'pesanan'), prev: sumF(prevFiltered, 'pesanan') },
      { label: 'Total impresi', value: fmt(sumF(filtered, 'impresi')), curr: sumF(filtered, 'impresi'), prev: sumF(prevFiltered, 'impresi') },
      { label: 'Total klik', value: fmt(sumF(filtered, 'klik')), curr: sumF(filtered, 'klik'), prev: sumF(prevFiltered, 'klik') },
      { label: 'Total ATC', value: fmt(sumF(filtered, 'atc')), curr: sumF(filtered, 'atc'), prev: sumF(prevFiltered, 'atc') },
      { label: 'AOV rata-rata', value: fmtRp(avg(filtered, 'aov')), curr: Number(avg(filtered, 'aov')), prev: Number(avg(prevFiltered, 'aov')) },
    ],
  }

  function GrowthBadge({ value }) {
    const up = Number(value) >= 0
    return (
      <span style={{ fontSize:11, fontWeight:600,
        padding:'2px 8px', borderRadius:20,
        background: up ? '#DCFCE7' : '#FEE2E2',
        color: up ? '#166534' : '#991B1B',
        display:'inline-flex', alignItems:'center', gap:3 }}>
        {up ? '▲' : '▼'} {Math.abs(Number(value)).toFixed(1)}%
      </span>
    )
  }

  return (
    <div style={{ maxWidth: 1200, margin: '0 auto', padding: '24px 16px', fontFamily: 'sans-serif', background: '#F9FAFB', minHeight: '100vh' }}>

      {notif && (
        <div style={{ padding: '12px 16px', borderRadius: 8, marginBottom: 16, fontSize: 14, background: notif.startsWith('ok:') ? '#DCFCE7' : '#FEE2E2', color: notif.startsWith('ok:') ? '#166534' : '#991B1B' }}>
          {notif.replace(/^(ok|error):/, '')}
        </div>
      )}

      {showSyncPanel && activeTab === 'meta' && (
        <div style={{ background:'#E6F1FB', border:'1px solid #BFDBFE', borderRadius:12, padding:20, marginBottom:20 }}>
          <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:16 }}>
            <div style={{ display:'flex', alignItems:'center', gap:10 }}>
              <div style={{ width:32, height:32, borderRadius:8, background:'#1877F2', display:'flex', alignItems:'center', justifyContent:'center', fontSize:16 }}>📘</div>
              <div>
                <p style={{ margin:0, fontWeight:700, fontSize:14, color:'#0C447C' }}>Sync Data dari Meta Ads</p>
                <p style={{ margin:0, fontSize:11, color:'#3B82F6' }}>Data otomatis diimpor dari Meta Ads API ke Supabase</p>
              </div>
            </div>
            <button onClick={() => { setShowSyncPanel(false); setSyncMsg('') }}
              style={{ background:'none', border:'none', fontSize:20, cursor:'pointer', color:'#6B7280' }}>×</button>
          </div>
          <div style={{ display:'flex', alignItems:'center', gap:10, flexWrap:'wrap', marginBottom:12 }}>
            <div>
              <label style={{ fontSize:11, color:'#0C447C', fontWeight:600, display:'block', marginBottom:4 }}>Dari Tanggal</label>
              <input type="date" value={syncStart} onChange={e => setSyncStart(e.target.value)}
                style={{ padding:'7px 12px', borderRadius:8, border:'1px solid #93C5FD', fontSize:13, color:'#111', background:'#fff', outline:'none' }} />
            </div>
            <div>
              <label style={{ fontSize:11, color:'#0C447C', fontWeight:600, display:'block', marginBottom:4 }}>Sampai Tanggal</label>
              <input type="date" value={syncEnd} onChange={e => setSyncEnd(e.target.value)}
                style={{ padding:'7px 12px', borderRadius:8, border:'1px solid #93C5FD', fontSize:13, color:'#111', background:'#fff', outline:'none' }} />
            </div>
            <div style={{ display:'flex', alignItems:'flex-end' }}>
              <button onClick={handleSyncMeta} disabled={syncLoading}
                style={{ padding:'8px 24px', borderRadius:8, border:'none', fontSize:13, fontWeight:600, cursor: syncLoading ? 'default' : 'pointer', background: syncLoading ? '#93C5FD' : '#1877F2', color:'#fff', display:'flex', alignItems:'center', gap:6 }}>
                {syncLoading ? <><span style={{ width:14, height:14, borderRadius:'50%', border:'2px solid rgba(255,255,255,0.4)', borderTop:'2px solid #fff', animation:'spin 1s linear infinite', display:'inline-block' }}/>Mensinkronkan...</> : '🔄 Mulai Sync'}
              </button>
            </div>
          </div>
          <div style={{ display:'flex', gap:8, flexWrap:'wrap', marginBottom:12 }}>
            {[
              { label:'Hari ini', s: todayIso, e: todayIso },
              { label:'7 hari',   s: addDaysIso(todayIso, -6), e: todayIso },
              { label:'Bulan ini', s: firstDayOfMonth, e: lastDayOfMonth },
            ].map(p => (
              <button key={p.label} onClick={() => { setSyncStart(p.s); setSyncEnd(p.e) }}
                style={{ padding:'4px 12px', borderRadius:20, fontSize:11, cursor:'pointer', border:'1px solid #93C5FD', background: syncStart===p.s&&syncEnd===p.e ? '#1877F2' : '#fff', color: syncStart===p.s&&syncEnd===p.e ? '#fff' : '#0C447C', fontWeight:500 }}>
                {p.label}
              </button>
            ))}
          </div>
          {syncMsg && (
            <div style={{ padding:'10px 14px', borderRadius:8, fontSize:13, background: syncMsg.startsWith('✅')?'#DCFCE7':'#FEE2E2', color: syncMsg.startsWith('✅')?'#166534':'#991B1B', border: syncMsg.startsWith('✅')?'1px solid #BBF7D0':'1px solid #FECACA' }}>
              {syncMsg}
            </div>
          )}
        </div>
      )}

      {showSyncPanel && activeTab === 'shopee' && (
        <div style={{ background:'#FFF3ED', border:'1px solid #FFD4B8', borderRadius:12, padding:20, marginBottom:20 }}>
          <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:16 }}>
            <div style={{ display:'flex', alignItems:'center', gap:10 }}>
              <div style={{ width:32, height:32, borderRadius:8, background:'linear-gradient(135deg,#FF6B35,#FF8C00)', display:'flex', alignItems:'center', justifyContent:'center', fontSize:16 }}>🛒</div>
              <div>
                <p style={{ margin:0, fontWeight:700, fontSize:14, color:'#993C1D' }}>Sync Data dari Shopee Ads</p>
                <p style={{ margin:0, fontSize:11, color:'#FF6B35' }}>
                  {adsAuthStatus?.connected
                    ? `App Ads ${adsAuthStatus.ads_partner_id || ''} · shop ${adsAuthStatus.shop_id}`
                    : 'Otomatis tiap jam · omzet = Broad GMV Seller Centre'}
                </p>
              </div>
            </div>
            <button onClick={() => { setShowSyncPanel(false); setSyncMsg('') }}
              style={{ background:'none', border:'none', fontSize:20, cursor:'pointer', color:'#6B7280' }}>×</button>
          </div>
          <div style={{ display:'flex', alignItems:'center', gap:10, flexWrap:'wrap', marginBottom:12 }}>
            <div>
              <label style={{ fontSize:11, color:'#993C1D', fontWeight:600, display:'block', marginBottom:4 }}>Dari Tanggal</label>
              <input type="date" value={syncStart} onChange={e => setSyncStart(e.target.value)}
                style={{ padding:'7px 12px', borderRadius:8, border:'1px solid #FFD4B8', fontSize:13, color:'#111', background:'#fff', outline:'none' }} />
            </div>
            <div>
              <label style={{ fontSize:11, color:'#993C1D', fontWeight:600, display:'block', marginBottom:4 }}>Sampai Tanggal</label>
              <input type="date" value={syncEnd} onChange={e => setSyncEnd(e.target.value)}
                style={{ padding:'7px 12px', borderRadius:8, border:'1px solid #FFD4B8', fontSize:13, color:'#111', background:'#fff', outline:'none' }} />
            </div>
            <div style={{ display:'flex', alignItems:'flex-end' }}>
              <button onClick={handleSyncShopeeAds} disabled={syncLoading}
                style={{ padding:'8px 24px', borderRadius:8, border:'none', fontSize:13, fontWeight:600, cursor: syncLoading ? 'default' : 'pointer', background: syncLoading ? '#FFD4B8' : 'linear-gradient(135deg,#FF6B35,#FF8C00)', color:'#fff', display:'flex', alignItems:'center', gap:6 }}>
                {syncLoading ? <><span style={{ width:14, height:14, borderRadius:'50%', border:'2px solid rgba(255,255,255,0.4)', borderTop:'2px solid #fff', animation:'spin 1s linear infinite', display:'inline-block' }}/>Mensinkronkan...</> : '🔄 Mulai Sync'}
              </button>
            </div>
          </div>
          <div style={{ display:'flex', gap:8, flexWrap:'wrap', marginBottom:12 }}>
            {[
              { label:'Hari ini', s: todayIso, e: todayIso },
              { label:'7 hari',   s: addDaysIso(todayIso, -6), e: todayIso },
              { label:'Bulan ini', s: firstDayOfMonth, e: lastDayOfMonth },
            ].map(p => (
              <button key={p.label} onClick={() => { setSyncStart(p.s); setSyncEnd(p.e) }}
                style={{ padding:'4px 12px', borderRadius:20, fontSize:11, cursor:'pointer', border:'1px solid #FFD4B8', background: syncStart===p.s&&syncEnd===p.e ? 'linear-gradient(135deg,#FF6B35,#FF8C00)' : '#fff', color: syncStart===p.s&&syncEnd===p.e ? '#fff' : '#FF6B35', fontWeight:500 }}>
                {p.label}
              </button>
            ))}
          </div>
          {syncMsg && (
            <div style={{ padding:'10px 14px', borderRadius:8, fontSize:13, background: syncMsg.startsWith('✅')?'#DCFCE7':'#FEE2E2', color: syncMsg.startsWith('✅')?'#166534':'#991B1B', border: syncMsg.startsWith('✅')?'1px solid #BBF7D0':'1px solid #FECACA' }}>
              {syncMsg}
            </div>
          )}
        </div>
      )}

      {/* ── FORM INPUT ── */}
      {showUpload && (
        <div style={{ background: '#fff', border: '1px solid #E5E7EB', borderRadius: 12, padding: 24, marginBottom: 24, boxShadow: '0 1px 3px rgba(0,0,0,0.08)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
            <p style={{ margin: 0, fontWeight: 600, fontSize: 16, color: '#111' }}>Upload data dari Excel</p>
            <button onClick={() => { setShowUpload(false); setUploadPreview([]); setUploadNotif('') }}
              style={{ background: 'none', border: 'none', fontSize: 22, cursor: 'pointer', color: '#888' }}>×</button>
          </div>

          <div style={{ background: '#F9FAFB', border: '1px solid #E5E7EB', borderRadius: 10, padding: 16, marginBottom: 16 }}>
            <p style={{ margin: '0 0 10px', fontSize: 12, fontWeight: 600, color: '#374151', textTransform: 'uppercase', letterSpacing: '0.05em' }}>1. Pilih platform</p>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 16 }}>
              {Object.entries(PLATFORM_CONFIG).map(([key, pc]) => (
                <button key={key} onClick={() => { setUploadPlatform(key); setUploadPreview([]); setUploadNotif('') }}
                  style={{ padding: '8px 18px', borderRadius: 8, fontSize: 13, fontWeight: 500, cursor: 'pointer', border: '2px solid', borderColor: uploadPlatform === key ? pc.color.text : '#E5E7EB', background: uploadPlatform === key ? pc.color.bg : '#fff', color: uploadPlatform === key ? pc.color.text : '#6B7280' }}>
                  {pc.label}
                </button>
              ))}
            </div>

            <p style={{ margin: '0 0 10px', fontSize: 12, fontWeight: 600, color: '#374151', textTransform: 'uppercase', letterSpacing: '0.05em' }}>2. Download template</p>
            <button onClick={() => downloadTemplate(uploadPlatform)}
              style={{ padding: '8px 18px', borderRadius: 8, fontSize: 13, border: '1px solid #D1D5DB', background: '#fff', cursor: 'pointer', color: '#374151', marginBottom: 16 }}>
              ⬇ Download template {PLATFORM_CONFIG[uploadPlatform].label}
            </button>

            <p style={{ margin: '0 0 10px', fontSize: 12, fontWeight: 600, color: '#374151', textTransform: 'uppercase', letterSpacing: '0.05em' }}>3. Upload file yang sudah diisi</p>
            <input type="file" accept=".xlsx,.xls" onChange={handleFileUpload}
              style={{ fontSize: 13, color: '#374151' }} />
          </div>

          {uploadNotif && (
            <div style={{ padding: '10px 14px', borderRadius: 8, marginBottom: 14, fontSize: 13, background: uploadNotif.startsWith('ok:') ? '#DCFCE7' : '#FEE2E2', color: uploadNotif.startsWith('ok:') ? '#166534' : '#991B1B' }}>
              {uploadNotif.replace(/^(ok|error):/, '')}
            </div>
          )}

          {uploadPreview.length > 0 && (
            <div>
              <p style={{ margin: '0 0 10px', fontSize: 13, fontWeight: 600, color: '#111' }}>Preview data ({uploadPreview.length} baris):</p>
              <div style={{ overflowX: 'auto', maxHeight: 220, overflowY: 'auto', border: '1px solid #E5E7EB', borderRadius: 8 }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11 }}>
                  <thead>
                    <tr style={{ background: '#F9FAFB', position: 'sticky', top: 0 }}>
                      {Object.keys(uploadPreview[0]).map(k => (
                        <th key={k} style={{ padding: '6px 10px', textAlign: 'left', color: '#6B7280', fontWeight: 500, whiteSpace: 'nowrap', borderBottom: '1px solid #E5E7EB' }}>{k}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {uploadPreview.map((row, i) => (
                      <tr key={i} style={{ borderBottom: '0.5px solid #F3F4F6' }}>
                        {Object.values(row).map((val, j) => (
                          <td key={j} style={{ padding: '5px 10px', whiteSpace: 'nowrap', color: '#111' }}>{val}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 14 }}>
                <button onClick={() => { setUploadPreview([]); setUploadNotif('') }}
                  style={{ padding: '8px 18px', borderRadius: 8, border: '1px solid #D1D5DB', background: '#fff', cursor: 'pointer', fontSize: 13, color: '#374151' }}>Batal</button>
                <button onClick={handleUploadSimpan} disabled={uploading}
                  style={{ padding: '8px 24px', borderRadius: 8, border: 'none', background: 'linear-gradient(135deg,#FF6B35,#FF8C00)', color: '#fff', cursor: 'pointer', fontSize: 13, fontWeight: 600 }}>
                  {uploading ? 'Menyimpan...' : 'Simpan ' + uploadPreview.length + ' data'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
      {showForm && (
        <div style={{ background: '#fff', border: '1px solid #E5E7EB', borderRadius: 12, padding: 24, marginBottom: 24, boxShadow: '0 1px 3px rgba(0,0,0,0.08)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
            <p style={{ margin: 0, fontWeight: 600, fontSize: 16, color: '#111' }}>{editId ? 'Edit data kampanye' : 'Input data kampanye baru'}</p>
            <button onClick={() => { setShowForm(false); setEditId(null) }} style={{ background: 'none', border: 'none', fontSize: 22, cursor: 'pointer', color: '#888' }}>×</button>
          </div>

          {/* Pilih platform PERTAMA */}
          <div style={{ background: '#F9FAFB', border: '1px solid #E5E7EB', borderRadius: 10, padding: 16, marginBottom: 20 }}>
            <p style={{ margin: '0 0 10px', fontSize: 12, fontWeight: 600, color: '#374151', textTransform: 'uppercase', letterSpacing: '0.05em' }}>1. Pilih platform terlebih dahulu</p>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              {Object.entries(PLATFORM_CONFIG).map(([key, pc]) => (
                <button key={key} onClick={() => handlePlatformChange(key)}
                  style={{ padding: '10px 20px', borderRadius: 8, fontSize: 13, fontWeight: 500, cursor: 'pointer', border: '2px solid', borderColor: formPlatform === key ? pc.color.text : '#E5E7EB', background: formPlatform === key ? pc.color.bg : '#fff', color: formPlatform === key ? pc.color.text : '#6B7280' }}>
                  {pc.label}
                </button>
              ))}
            </div>
          </div>

          {/* Info dasar */}
          <p style={{ margin: '0 0 10px', fontSize: 12, fontWeight: 600, color: '#374151', textTransform: 'uppercase', letterSpacing: '0.05em' }}>2. Informasi kampanye</p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, marginBottom: 20 }}>
            {[
              { label: 'Tanggal *', name: 'tanggal', type: 'date' },
            ].map(f => (
              <div key={f.name}>
                <label style={{ fontSize: 12, color: '#374151', fontWeight: 500, display: 'block', marginBottom: 5 }}>{f.label}</label>
                <input type={f.type} name={f.name} value={form[f.name] || ''} onChange={handleChange} placeholder={f.placeholder || ''}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: 8, border: '1px solid #D1D5DB', fontSize: 13, color: '#111', background: '#fff', boxSizing: 'border-box' }} />
              </div>
            ))}
            {formPlatform === 'shopee' ? (
              <div>
                <label style={{ fontSize: 12, color: '#374151', fontWeight: 500, display: 'block', marginBottom: 5 }}>Jenis Kampanye *</label>
                <select name="nama_kampanye" value={form.nama_kampanye || ''} onChange={handleChange}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: 8, border: '1px solid #D1D5DB', fontSize: 13, color: '#111', background: '#fff', boxSizing: 'border-box' }}>
                  <option value="">-- Pilih jenis kampanye --</option>
                  <option value="Iklan Produk">Iklan Produk</option>
                  <option value="Iklan Toko">Iklan Toko</option>
                  <option value="Iklan Live">Iklan Live</option>
                </select>
              </div>
            ) : (
              <div>
                <label style={{ fontSize: 12, color: '#374151', fontWeight: 500, display: 'block', marginBottom: 5 }}>Jenis Kampanye *</label>
                <input type="text" name="nama_kampanye" value={form.nama_kampanye || ''} onChange={handleChange}
                  placeholder="cth: Flash Sale Juni"
                  style={{ width: '100%', padding: '8px 12px', borderRadius: 8, border: '1px solid #D1D5DB', fontSize: 13, color: '#111', background: '#fff', boxSizing: 'border-box' }} />
              </div>
            )}
            <div>
              <label style={{ fontSize: 12, color: '#374151', fontWeight: 500, display: 'block', marginBottom: 5 }}>Status</label>
              <select name="status" value={form.status || 'aktif'} onChange={handleChange}
                style={{ width: '100%', padding: '8px 12px', borderRadius: 8, border: '1px solid #D1D5DB', fontSize: 13, color: '#111', background: '#fff' }}>
                <option value="aktif">Aktif</option>
                <option value="pause">Pause</option>
                <option value="selesai">Selesai</option>
              </select>
            </div>
          </div>

          {/* Metrik per platform */}
          <p style={{ margin: '0 0 10px', fontSize: 12, fontWeight: 600, color: '#374151', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            3. Metrik {PLATFORM_CONFIG[formPlatform].label}
          </p>
          {PLATFORM_CONFIG[formPlatform].fields.map(section => (
            <div key={section.section} style={{ marginBottom: 16 }}>
              <p style={{ margin: '0 0 8px', fontSize: 11, fontWeight: 600, color: '#9CA3AF', textTransform: 'uppercase', letterSpacing: '0.06em', background: '#F3F4F6', padding: '4px 10px', borderRadius: 4, display: 'inline-block' }}>{section.section}</p>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 10 }}>
                {section.fields.map(f => (
                  <div key={f.name}>
                    <label style={{ fontSize: 12, color: '#374151', fontWeight: 500, display: 'block', marginBottom: 5 }}>{f.label}</label>
                    <input type="number" name={f.name} value={form[f.name] || ''} onChange={handleChange} onBlur={handleBlur}
                      readOnly={f.auto} placeholder={f.auto ? 'otomatis' : '0'}
                      style={{ width: '100%', padding: '8px 12px', borderRadius: 8, border: '1px solid #D1D5DB', fontSize: 13, color: f.auto ? '#6B7280' : '#111', background: f.auto ? '#F3F4F6' : '#fff', boxSizing: 'border-box' }} />
                  </div>
                ))}
              </div>
            </div>
          ))}

          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 8 }}>
            <button onClick={() => { setShowForm(false); setForm(buildEmpty(formPlatform)); setEditId(null) }}
              style={{ padding: '9px 20px', borderRadius: 8, border: '1px solid #D1D5DB', background: '#fff', cursor: 'pointer', fontSize: 13, color: '#374151' }}>Batal</button>
            <button onClick={handleSubmit} disabled={saving}
              style={{ padding: '9px 24px', borderRadius: 8, border: 'none', background: 'linear-gradient(135deg,#FF6B35,#FF8C00)', color: '#fff', cursor: 'pointer', fontSize: 13, fontWeight: 600 }}>
              {saving ? 'Menyimpan...' : editId ? 'Perbarui data' : 'Simpan data'}
            </button>
          </div>
        </div>
      )}

      {/* ── HEADER ── */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, flexWrap: 'wrap', gap: 10 }}>
        <div>
          <p style={{ margin: 0, fontSize: 20, fontWeight: 700, color: '#111' }}>Ads Reporting</p>
          <p style={{ margin: 0, fontSize: 13, color: '#6B7280' }}>
            Full funnel per platform ·{' '}
            {filterStart === firstDayOfMonth && filterEnd === lastDayOfMonth
              ? now.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })
              : `${filterStart} s/d ${filterEnd}`}
          </p>
          {activeTab === 'shopee' ? (
            <p style={{ margin: '6px 0 0', fontSize: 12, color: '#9CA3AF', maxWidth: 560 }}>
              Semua Iklan = API shop CPC (Produk + Toko + Live). Iklan Live diisi dari sisa setelah Produk dan Toko, unggahan CSV tab Iklan Live, atau input manual.
            </p>
          ) : null}
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          {activeTab === 'shopee' && (
            <>
              <a href="/shopee-auth"
                style={{
                  padding:'8px 18px', borderRadius:8, fontSize:13, fontWeight:600,
                  textDecoration:'none', border:'1.5px solid #FF8C00',
                  background: adsAuthStatus?.connected ? '#F0FDF4' : '#FFF3ED',
                  color: adsAuthStatus?.connected ? '#166534' : '#FF6B35',
                  display:'flex', alignItems:'center', gap:6,
                }}>
                {adsAuthStatus?.connected ? 'API Ads terhubung' : 'Hubungkan API Ads'}
              </a>
              <button onClick={() => setShowSyncPanel(o => !o)}
                style={{
                  padding:'8px 18px', borderRadius:8, fontSize:13, fontWeight:600,
                  cursor:'pointer', border:'1.5px solid #FF8C00',
                  background:'#FFF3ED', color:'#FF6B35',
                  display:'flex', alignItems:'center', gap:6,
                }}>
                🔄 Sync Shopee Ads
              </button>
            </>
          )}
          {activeTab === 'meta' && (
            <button onClick={() => setShowSyncPanel(o => !o)}
              style={{
                padding:'8px 18px', borderRadius:8, fontSize:13, fontWeight:600,
                cursor:'pointer', border:'1.5px solid #1877F2',
                background:'#E6F1FB', color:'#0C447C',
                display:'flex', alignItems:'center', gap:6,
              }}>
              🔄 Sync Meta Ads
            </button>
          )}
          <button onClick={() => { setShowUpload(true); setUploadPlatform(activeTab) }}
            style={{
              padding:'8px 18px', borderRadius:8, fontSize:13, fontWeight:600,
              cursor:'pointer', border:'1.5px solid #FF8C00',
              background:'#FFF3ED', color:'#FF6B35',
              display:'flex', alignItems:'center', gap:6,
            }}>
            📥 Upload Excel
          </button>
          <button onClick={() => { setShowForm(true); setFormPlatform(activeTab); setForm(buildEmpty(activeTab)); setEditId(null) }}
            style={{
              padding:'8px 18px', borderRadius:8, fontSize:13, fontWeight:600,
              cursor:'pointer', border:'none',
              background:'linear-gradient(135deg,#FF6B35,#FF8C00)', color:'#fff',
            }}>
            + Input Data
          </button>
        </div>
      </div>

      <div style={{ display:'flex', alignItems:'center',
        gap:8, marginBottom:20, flexWrap:'wrap' }}>
        <span style={{ fontSize:12, color:'#999',
          whiteSpace:'nowrap' }}>Periode:</span>
        <input type="date" value={filterStart}
          onChange={e => setFilterStart(e.target.value)}
          style={{ padding:'6px 10px', borderRadius:8,
            border:'1px solid #FFD4B8', fontSize:12,
            color:'#1A1A1A', background:'#fff', outline:'none' }} />
        <span style={{ fontSize:12, color:'#ccc' }}>—</span>
        <input type="date" value={filterEnd}
          onChange={e => setFilterEnd(e.target.value)}
          style={{ padding:'6px 10px', borderRadius:8,
            border:'1px solid #FFD4B8', fontSize:12,
            color:'#1A1A1A', background:'#fff', outline:'none' }} />
        {(filterStart && filterEnd) && (
          <button onClick={() => { setFilterStart(firstDayOfMonth); setFilterEnd(lastDayOfMonth); setFilterJenisShopee('semua') }}
            style={{ padding:'5px 10px', borderRadius:8, fontSize:11,
              border:'1px solid #FFE0CC', background:'#FFF3ED',
              color:'#FF6B35', cursor:'pointer' }}>
            ↺ Reset ke bulan ini
          </button>
        )}
        {activeTab === 'shopee' && (
          <div style={{display:'flex', gap:6, marginLeft:8}}>
            {[
              { id: 'semua', label: 'Semua Iklan' },
              { id: 'Iklan Produk', label: 'Iklan Produk' },
              { id: 'Iklan Toko', label: 'Iklan Toko' },
              { id: 'Iklan Live', label: 'Iklan Live' },
            ].map(j => (
              <button key={j.id} onClick={() => setFilterJenisShopee(j.id)}
                style={{
                  padding:'5px 14px', borderRadius:20, fontSize:12, cursor:'pointer',
                  fontWeight: filterJenisShopee === j.id ? 600 : 400,
                  border: filterJenisShopee === j.id ? 'none' : '1px solid #FFD4B8',
                  background: filterJenisShopee === j.id
                    ? 'linear-gradient(135deg,#FF6B35,#FF8C00)' : '#fff',
                  color: filterJenisShopee === j.id ? '#fff' : '#FF6B35',
                }}>
                {j.label}
              </button>
            ))}
          </div>
        )}
        {(filterStart && filterEnd) && (
          <span style={{ fontSize:11, color:'#FFB899', whiteSpace:'nowrap' }}>
            vs {prevRange ? `${prevRange.start} s/d ${prevRange.end}` : ''}
          </span>
        )}
      </div>

      {/* ANOMALI ALERT */}
      {anomaliAds.length > 0 && (
        <div style={{ background:'#FFF8F0',
          border:'1px solid #FFD4B8',
          borderLeft:'4px solid #FF6B35',
          borderRadius:10, padding:'14px 18px', marginBottom:20 }}>
          <p style={{ margin:'0 0 8px', fontWeight:700,
            fontSize:13, color:'#FF6B35' }}>
            ⚠️ {anomaliAds.length} anomali terdeteksi minggu ini
          </p>
          {anomaliAds.map((a,i) => (
            <p key={i} style={{ margin:'2px 0',
              fontSize:13, color:'#664400' }}>• {a}</p>
          ))}
        </div>
      )}

      {/* SUMMARY CARDS MINGGU INI */}
      <div style={{ display:'grid',
        gridTemplateColumns:'repeat(auto-fit, minmax(180px,1fr))',
        gap:12, marginBottom:20 }}>
        {(summaryCards[activeTab] || []).map(m => (
          <div key={m.label} style={{
            background: m.highlight
              ? 'linear-gradient(135deg,#FF6B35,#FF8C00)' : '#fff',
            border: m.highlight ? 'none' : '1px solid #FFE0CC',
            borderRadius:12, padding:'16px 18px',
            boxShadow:'0 2px 8px rgba(255,100,0,0.08)',
          }}>
            <p style={{ margin:'0 0 6px', fontSize:12, fontWeight:500,
              color: m.highlight ? 'rgba(255,255,255,0.8)' : '#999' }}>
              {m.label}
            </p>
            <p style={{ margin:'0 0 8px', fontSize:22, fontWeight:700,
              color: m.highlight ? '#fff' : '#1A1A1A',
              lineHeight:1.2 }}>
              {m.value}
            </p>
            <p style={{ margin:'4px 0 0', fontSize:11 }}>
              <span style={{
                color: Number(growthPct(m.curr, m.prev)) >= 0 ? '#166534' : '#991B1B',
                fontWeight:600
              }}>
                {Number(growthPct(m.curr, m.prev)) >= 0 ? '▲' : '▼'}
                {Math.abs(Number(growthPct(m.curr, m.prev)))}%
              </span>
              <span style={{ color: m.highlight ? 'rgba(255,255,255,0.7)' : '#999', marginLeft:4 }}>
                vs periode sebelumnya
              </span>
            </p>
          </div>
        ))}
      </div>

      {/* ── RINGKASAN AI ── */}
      <div style={{ background:'#fff', border:'1px solid #FFE0CC', borderRadius:12, padding:20, marginBottom:20, boxShadow:'0 2px 8px rgba(255,100,0,0.06)' }}>
        <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:16, flexWrap:'wrap', gap:10 }}>
          <div style={{ display:'flex', alignItems:'center', gap:10 }}>
            <div style={{ width:32, height:32, borderRadius:8, background:'linear-gradient(135deg,#FF6B35,#FF8C00)', display:'flex', alignItems:'center', justifyContent:'center', fontSize:16 }}>✦</div>
            <div>
              <p style={{ margin:0, fontWeight:700, fontSize:14, color:'#1A1A1A' }}>
                Ringkasan AI — {PLATFORM_CONFIG[activeTab].label}
              </p>
              <p style={{ margin:0, fontSize:11, color:'#999' }}>
                Analisis otomatis berdasarkan data {filterStart} s/d {filterEnd}
                {activeTab === 'shopee' && filterJenisShopee !== 'semua' ? ` · ${filterJenisShopee}` : ''}
              </p>
            </div>
          </div>
          <button onClick={generateAI} disabled={aiLoading}
            style={{
              padding:'8px 18px', borderRadius:8, fontSize:13, fontWeight:600,
              cursor: aiLoading ? 'default' : 'pointer', border:'none',
              background: aiLoading ? '#FFE0CC' : 'linear-gradient(135deg,#FF6B35,#FF8C00)',
              color: aiLoading ? '#FFB899' : '#fff',
              display:'flex', alignItems:'center', gap:6,
            }}>
            {aiLoading ? (
              <>
                <span style={{ width:14, height:14, borderRadius:'50%', border:'2px solid #FFB899', borderTop:'2px solid #FF6B35', animation:'spin 1s linear infinite', display:'inline-block' }}/>
                Menganalisis...
              </>
            ) : (
              <>✦ {aiText ? 'Perbarui' : 'Generate'} Analisis</>
            )}
          </button>
        </div>

        {aiError && <p style={{ color:'#DC2626', fontSize:13, margin:0 }}>{aiError}</p>}

        {!aiText && !aiLoading && (
          <div style={{ textAlign:'center', padding:'28px 0', border:'1px dashed #FFD4B8', borderRadius:10, background:'#FFF8F5' }}>
            <p style={{ fontSize:28, margin:'0 0 8px' }}>✦</p>
            <p style={{ fontSize:14, color:'#999', margin:'0 0 4px' }}>Klik "Generate Analisis" untuk mendapatkan</p>
            <p style={{ fontSize:13, color:'#FFB899', margin:0 }}>ringkasan performa iklan, deteksi anomali & rekomendasi dari AI</p>
          </div>
        )}

        {aiText && (
          <div style={{ fontSize:14, lineHeight:1.7, color:'#374151', background:'#FFF8F5', borderRadius:10, padding:'16px 20px', border:'1px solid #FFE0CC' }}
            dangerouslySetInnerHTML={{ __html: aiText
              .replace(/\*\*(.*?)\*\*/g, '<strong style="color:#FF6B35">$1</strong>')
              .replace(/\n\n/g, '</p><p style="margin:0 0 10px">')
              .replace(/\n/g, '<br/>')
              .replace(/^/, '<p style="margin:0 0 10px">')
              .replace(/$/, '</p>')
            }}
          />
        )}
      </div>

      {/* ── AI CHAT ── */}
      <div style={{ background:'#fff', border:'1px solid #FFE0CC', borderRadius:12, marginBottom:20, boxShadow:'0 2px 8px rgba(255,100,0,0.06)', overflow:'hidden' }}>

        {/* Header — bisa diklik buka/tutup */}
        <div onClick={() => setChatOpen(o => !o)}
          style={{ display:'flex', justifyContent:'space-between', alignItems:'center', padding:'16px 20px', cursor:'pointer', userSelect:'none', background: chatOpen ? '#FFF8F5' : '#fff', borderBottom: chatOpen ? '1px solid #FFE0CC' : 'none' }}>
          <div style={{ display:'flex', alignItems:'center', gap:10 }}>
            <div style={{ width:32, height:32, borderRadius:8, background:'linear-gradient(135deg,#FF6B35,#FF8C00)', display:'flex', alignItems:'center', justifyContent:'center', fontSize:16 }}>💬</div>
            <div>
              <p style={{ margin:0, fontWeight:700, fontSize:14, color:'#1A1A1A' }}>Tanya AI tentang data {PLATFORM_CONFIG[activeTab].label}</p>
              <p style={{ margin:0, fontSize:11, color:'#999' }}>
                {chatMessages.length > 0 ? `${Math.floor(chatMessages.length/2)} pertanyaan dijawab` : 'Klik untuk mulai tanya jawab'}
              </p>
            </div>
          </div>
          <div style={{ display:'flex', alignItems:'center', gap:8 }}>
            {chatMessages.length > 0 && (
              <button onClick={e => { e.stopPropagation(); setChatMessages([]); setChatInput('') }}
                style={{ fontSize:11, padding:'3px 10px', borderRadius:6, border:'1px solid #FFD4B8', background:'#fff', color:'#FF6B35', cursor:'pointer' }}>
                Reset chat
              </button>
            )}
            <span style={{ fontSize:18, color:'#FF6B35', fontWeight:300, transition:'transform 0.2s', display:'inline-block', transform: chatOpen ? 'rotate(180deg)' : 'rotate(0deg)' }}>⌄</span>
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
                  <p style={{ fontSize:13, color:'#999', margin:'0 0 12px' }}>Contoh pertanyaan:</p>
                  <div style={{ display:'flex', flexWrap:'wrap', gap:8, justifyContent:'center' }}>
                    {[
                      activeTab === 'shopee' ? 'Kenapa CTR Iklan Produk rendah?' : activeTab === 'tiktok' ? 'Bagaimana efisiensi budget TikTok?' : 'Analisis CPM Meta bulan ini',
                      'Apa penyebab ROI turun?',
                      'Campaign mana yang paling efisien?',
                      'Rekomendasi untuk meningkatkan konversi',
                      'Bandingkan performa vs periode lalu',
                    ].map(q => (
                      <button key={q} onClick={() => setChatInput(q)}
                        style={{ fontSize:12, padding:'6px 14px', borderRadius:20, border:'1px solid #FFD4B8', background:'#FFF8F5', color:'#FF6B35', cursor:'pointer' }}>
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
                    <div style={{ width:28, height:28, borderRadius:6, background:'linear-gradient(135deg,#FF6B35,#FF8C00)', display:'flex', alignItems:'center', justifyContent:'center', fontSize:13, marginRight:8, flexShrink:0, alignSelf:'flex-end' }}>✦</div>
                  )}
                  <div style={{
                    maxWidth:'75%', padding:'10px 14px',
                    borderRadius: msg.role === 'user' ? '12px 12px 2px 12px' : '12px 12px 12px 2px',
                    background: msg.role === 'user' ? 'linear-gradient(135deg,#FF6B35,#FF8C00)' : msg.error ? '#FEF2F2' : '#FFF8F5',
                    color: msg.role === 'user' ? '#fff' : msg.error ? '#991B1B' : '#374151',
                    fontSize:13, lineHeight:1.6,
                    border: msg.role === 'user' ? 'none' : '1px solid #FFE0CC',
                  }}
                    dangerouslySetInnerHTML={{ __html: msg.role === 'assistant'
                      ? msg.content
                          .replace(/\*\*(.*?)\*\*/g, '<strong style="color:#FF6B35">$1</strong>')
                          .replace(/\n/g, '<br/>')
                      : msg.content
                    }}
                  />
                  {msg.role === 'user' && (
                    <div style={{ width:28, height:28, borderRadius:6, background:'#FFE0CC', display:'flex', alignItems:'center', justifyContent:'center', fontSize:12, marginLeft:8, flexShrink:0, alignSelf:'flex-end', color:'#FF6B35', fontWeight:700 }}>K</div>
                  )}
                </div>
              ))}

              {/* Loading */}
              {chatLoading && (
                <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                  <div style={{ width:28, height:28, borderRadius:6, background:'linear-gradient(135deg,#FF6B35,#FF8C00)', display:'flex', alignItems:'center', justifyContent:'center', fontSize:13 }}>✦</div>
                  <div style={{ padding:'10px 14px', borderRadius:'12px 12px 12px 2px', background:'#FFF8F5', border:'1px solid #FFE0CC', display:'flex', gap:4, alignItems:'center' }}>
                    {[0,1,2].map(i => (
                      <div key={i} style={{ width:6, height:6, borderRadius:'50%', background:'#FF6B35', animation:'pulse 1.2s ease-in-out infinite', animationDelay:`${i*0.2}s` }}/>
                    ))}
                  </div>
                </div>
              )}
              <div ref={chatEndRef} />
            </div>

            {/* Input */}
            <div style={{ padding:'12px 20px', borderTop:'1px solid #FFE0CC', background:'#FAFAFA', display:'flex', gap:10, alignItems:'flex-end' }}>
              <textarea
                value={chatInput}
                onChange={e => setChatInput(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendChat() } }}
                placeholder="Tanya tentang performa iklan... (Enter untuk kirim)"
                rows={2}
                style={{ flex:1, padding:'10px 14px', borderRadius:10, border:'1px solid #FFD4B8', fontSize:13, color:'#1A1A1A', background:'#fff', outline:'none', resize:'none', fontFamily:'inherit', lineHeight:1.5 }}
              />
              <button onClick={sendChat} disabled={chatLoading || !chatInput.trim()}
                style={{ padding:'10px 18px', borderRadius:10, border:'none', fontSize:13, fontWeight:600, height:42, cursor: chatLoading || !chatInput.trim() ? 'default' : 'pointer', background: chatLoading || !chatInput.trim() ? '#FFE0CC' : 'linear-gradient(135deg,#FF6B35,#FF8C00)', color: chatLoading || !chatInput.trim() ? '#FFB899' : '#fff', whiteSpace:'nowrap' }}>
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
          shopee: { gmv: '#FF6B35', biaya: '#DC2626', roas: '#FF8C00' },
          tiktok: { gmv: '#6C63FF', biaya: '#DC2626', roas: '#A78BFA' },
          meta:   { gmv: '#1877F2', biaya: '#DC2626', roas: '#60A5FA' },
        }[activeTab]

        return (
          <div style={{ background:'#fff', border:'1px solid #FFE0CC', borderRadius:12, padding:20, marginBottom:20, boxShadow:'0 2px 8px rgba(255,100,0,0.06)' }}>
            <p style={{ margin:'0 0 4px', fontWeight:700, fontSize:14, color:'#1A1A1A' }}>
              Tren Harian — {cfg.label}
            </p>
            <p style={{ margin:'0 0 16px', fontSize:12, color:'#999' }}>
              {filterStart} s/d {filterEnd} · GMV · Cost · ROI
            </p>

            {chartData.length === 0 ? (
              <p style={{ color:'#999', fontSize:13, textAlign:'center', padding:'40px 0' }}>
                Tidak ada data pada periode ini
              </p>
            ) : chartData.length > 90 ? (
              <p style={{ color:'#999', fontSize:13, textAlign:'center', padding:'40px 0' }}>
                Rentang terlalu panjang untuk grafik harian. Pilih maksimal 90 hari.
              </p>
            ) : (
              <ResponsiveContainer width="100%" height={280}>
                <LineChart data={chartData} margin={{ top:5, right:60, left:10, bottom:5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#FFF3ED" />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize:11, fill:'#999' }}
                    tickLine={false}
                    axisLine={{ stroke:'#FFE0CC' }}
                  />
                  <YAxis
                    yAxisId="rp"
                    orientation="left"
                    tickFormatter={v => {
                      if (v >= 1e9) return (v/1e9).toFixed(1)+'M'
                      if (v >= 1e6) return (v/1e6).toFixed(0)+'jt'
                      if (v >= 1e3) return (v/1e3).toFixed(0)+'rb'
                      return v
                    }}
                    tick={{ fontSize:11, fill:'#999' }}
                    tickLine={false}
                    axisLine={false}
                    width={65}
                  />
                  <YAxis
                    yAxisId="roi"
                    orientation="right"
                    tickFormatter={v => v.toFixed(1) + 'x'}
                    tick={{ fontSize:11, fill:'#999' }}
                    tickLine={false}
                    axisLine={false}
                    width={45}
                  />
                  <Tooltip
                    formatter={(v, name) => {
                      if (name === 'roas') return [v.toFixed(2) + 'x', 'ROI']
                      return ['Rp ' + Number(v).toLocaleString('id-ID'), name === 'gmv' ? 'GMV' : 'Cost']
                    }}
                    contentStyle={{ fontSize:12, borderRadius:8, border:'1px solid #FFE0CC' }}
                  />
                  <Legend
                    formatter={v => v === 'gmv' ? 'GMV (Omzet)' : v === 'biaya' ? 'Cost / Spending' : 'ROI'}
                  />
                  <Line
                    yAxisId="rp"
                    type="monotone"
                    dataKey="gmv"
                    stroke={platformColor.gmv}
                    strokeWidth={2.5}
                    dot={{ r:3, fill:platformColor.gmv, strokeWidth:0 }}
                    activeDot={{ r:5 }}
                  />
                  <Line
                    yAxisId="rp"
                    type="monotone"
                    dataKey="biaya"
                    stroke={platformColor.biaya}
                    strokeWidth={2}
                    strokeDasharray="5 5"
                    dot={{ r:3, fill:platformColor.biaya, strokeWidth:0 }}
                    activeDot={{ r:5 }}
                  />
                  <Line
                    yAxisId="roi"
                    type="monotone"
                    dataKey="roas"
                    stroke={platformColor.roas}
                    strokeWidth={2}
                    dot={{ r:3, fill:platformColor.roas, strokeWidth:0 }}
                    activeDot={{ r:5 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        )
      })()}

      {loading ? (
        <p style={{ color: '#9CA3AF', fontSize: 14 }}>Memuat data...</p>
      ) : (
        <>
          {/* ── TABEL DATA ── */}
          <div style={{ background: '#fff', border: '1px solid #E5E7EB', borderRadius: 12, padding: 16, boxShadow: '0 1px 3px rgba(0,0,0,0.05)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <p style={{ margin: 0, fontWeight: 600, fontSize: 14, color: '#111' }}>
                Detail kampanye — <span style={{ color: cfg.color.text }}>{cfg.label}</span>
              </p>
              <span style={{ fontSize: 12, color: '#9CA3AF' }}>{rows.length} kampanye</span>
            </div>
            {rows.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '40px 0', color: '#9CA3AF' }}>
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
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                  <thead>
                    <tr style={{ background: '#F9FAFB' }}>
                      <th style={{ textAlign: 'left', padding: '8px 10px', color: '#6B7280', fontWeight: 500, whiteSpace: 'nowrap', borderBottom: '1px solid #E5E7EB' }}>Tgl</th>
                      {TABLE_COLS[activeTab].map(col => (
                        <th key={col.key} style={{ textAlign: col.key === 'nama_kampanye' ? 'left' : 'right', padding: '8px 10px', color: '#6B7280', fontWeight: 500, whiteSpace: 'nowrap', borderBottom: '1px solid #E5E7EB' }}>{col.label}</th>
                      ))}
                      <th style={{ textAlign: 'right', padding: '8px 10px', color: '#6B7280', fontWeight: 500, borderBottom: '1px solid #E5E7EB' }}>Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rowsPaginated.map(row => {
                      const sb = statusBadge[row.status] || statusBadge.aktif
                      return (
                        <tr key={row.id} style={{ borderBottom: '0.5px solid #F3F4F6' }}>
                          <td style={{ padding: '7px 10px', whiteSpace: 'nowrap', color: '#374151' }}>{row.tanggal}</td>
                          {TABLE_COLS[activeTab].map(col => (
                            <td key={col.key} style={{ padding: '7px 10px', textAlign: col.key === 'nama_kampanye' ? 'left' : 'right', whiteSpace: 'nowrap', color: '#111',
                              fontWeight: col.key === 'roi' ? 600 : 400,
                              color: col.key === 'roi' ? (Number(row[col.key]) >= 2 ? '#166534' : '#991B1B') : '#111' }}>
                              {col.key === 'status'
                                ? <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 20, background: sb.bg, color: sb.text, fontWeight: 500 }}>{sb.label}</span>
                                : col.fmt(row[col.key])}
                            </td>
                          ))}
                          <td style={{ padding: '7px 10px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                            <button onClick={() => handleEdit(row, activeTab)}
                              style={{ fontSize: 11, padding: '3px 10px', borderRadius: 6, border: '1px solid #D1D5DB', background: '#fff', cursor: 'pointer', marginRight: 6, color: '#374151' }}>Edit</button>
                            <button onClick={() => handleDelete(row.id, activeTab)}
                              style={{ fontSize: 11, padding: '3px 10px', borderRadius: 6, border: '1px solid #FECACA', background: '#FEF2F2', color: '#DC2626', cursor: 'pointer' }}>Hapus</button>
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
                    borderTop: '1px solid #FFF3ED'
                  }}>
                    <p style={{ margin: 0, fontSize: 12, color: '#999' }}>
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
                          border: '1px solid #FFE0CC',
                          background: halamanTabel === 1 ? '#FFF8F5' : '#fff',
                          color: halamanTabel === 1 ? '#FFB899' : '#FF6B35',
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
                            fontSize: 12, color: '#FFB899', padding: '0 4px'
                          }}>...</span>
                        ) : (
                          <button key={p} onClick={() => setHalamanTabel(p)}
                            style={{
                              padding: '6px 10px', borderRadius: 8, fontSize: 12,
                              border: '1px solid',
                              borderColor: halamanTabel === p ? '#FF6B35' : '#FFE0CC',
                              background: halamanTabel === p
                                ? 'linear-gradient(135deg, #FF6B35, #FF8C00)' : '#fff',
                              color: halamanTabel === p ? '#fff' : '#FF6B35',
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
                          border: '1px solid #FFE0CC',
                          background: halamanTabel === totalHalaman ? '#FFF8F5' : '#fff',
                          color: halamanTabel === totalHalaman ? '#FFB899' : '#FF6B35',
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