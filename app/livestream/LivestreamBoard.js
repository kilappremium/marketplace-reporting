'use client'
import { useState, useEffect, useRef } from 'react'
import dynamic from 'next/dynamic'
import { supabase } from '../../lib/supabase'
import {
  fetchLivestreamRows,
  invalidateLivestreamCache,
  peekLivestreamRows,
  LIVESTREAM_BRANDS,
  LIVESTREAM_JADWAL,
  uniqueSorted,
  isKilapHostSession,
  buktiScreenshotHref,
} from '../../lib/livestream'
import LiveNav from './LiveNav'
import LiveMetricsPanel from './LiveMetricsPanel'
import { previousComparisonRange, rangeDayCount } from '../../lib/marketplace/pengunjungPeriode'
import { syncLivestreamForm } from '../../lib/autoSync'
import { analysisToHtml, reportAnalysisFormat } from '../../lib/ai/reportFormat'
import { Camera, ChevronDown, MessageCircle, Sparkles } from 'lucide-react'
import ExportButtons from '../../components/ExportButtons'
import { LoadingState } from '../../components/ui'
import { FilterInlineField, FilterToolbar, FilterToolbarRow } from '../../components/dashboard/filter-toolbar'
import { ChartSkeleton, useChartSeries } from '../../components/dashboard/chart-card'

const LiveTrendChart = dynamic(
  () => import('./LiveTrendChart'),
  { ssr: false, loading: () => <ChartSkeleton minHeight={280} /> },
)

const BRANDS = LIVESTREAM_BRANDS
const JADWAL_SESI = LIVESTREAM_JADWAL

function sameLivePlatform(rowPlatform, locked) {
  return String(rowPlatform || '').toLowerCase().replace(/\s+/g, '')
    === String(locked || '').toLowerCase().replace(/\s+/g, '')
}

function jadwalForPlatform(platform) {
  const prefix = platform === 'Tiktok' ? 'TIKTOK' : 'SHOPEE'
  return JADWAL_SESI.filter((item) => (
    item.startsWith(prefix) || item.startsWith('PURFRESS') || item === 'Part time'
  ))
}

const EMPTY_FORM = {
  tanggal: new Date().toISOString().split('T')[0],
  nama_host: '',
  platform: '',
  brand: '',
  jadwal_sesi: '',
  durasi_jam: '',
  gmv: '',
  pesanan: '',
  penonton: '',
  ctr_tiktok: '',
  durasi_ditonton: '',
  gpm_tayangan: '',
  err_tiktok: '',
  klik_produk_tiktok: '',
  bukti_screenshot: '',
}

// ─── Format helpers ───────────────────────────────────────
const fmt    = n => (!n && n !== 0) ? '-' : Number(n).toLocaleString('id-ID')
const fmtRp  = n => (!n && n !== 0) ? '-' : 'Rp ' + Number(n).toLocaleString('id-ID')
const fmtPct = n => (!n && n !== 0) ? '-' : Number(n).toFixed(2) + '%'
const sum    = (arr, f) => arr.reduce((a, b) => a + (Number(b[f]) || 0), 0)

const LIVE_PERIODS = [
  { id: 'today', label: 'Hari ini' },
  { id: 'yesterday', label: 'Kemarin' },
  { id: '7d', label: '7 hari' },
  { id: 'month', label: 'Bulan ini' },
]

const SHOPEE_HOST_YEAR = '2026'

function isShopeeHostYear(row) {
  return String(row?.tanggal || '').startsWith(SHOPEE_HOST_YEAR)
}

function isPurfressLive(row) {
  return /purfress|pufress/i.test([row?.brand, row?.nama_host, row?.jadwal_sesi].filter(Boolean).join(' '))
}

function isShopeeReportRow(row) {
  return isKilapHostSession(row) && isShopeeHostYear(row) && !isPurfressLive(row)
}

function wibIsoDate(offsetDays = 0) {
  const date = new Date(Date.now() + offsetDays * 86400000)
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(date)
}

function firstOfWibMonth() {
  const today = wibIsoDate(0)
  return `${today.slice(0, 7)}-01`
}

function liveRowsStamp(rows, shopee) {
  let gmv = 0
  let pesanan = 0
  let penonton = 0
  let durasi = 0
  let count = 0
  let latest = ''
  const hosts = new Set()
  for (const row of rows || []) {
    if (!isKilapHostSession(row)) continue
    if (shopee && (isPurfressLive(row) || !isShopeeHostYear(row))) continue
    count += 1
    gmv += Number(row.gmv) || 0
    pesanan += Number(row.pesanan) || 0
    penonton += Number(row.penonton) || 0
    durasi += Number(row.durasi_jam) || 0
    hosts.add(row.nama_host)
    const created = String(row.created_at || '')
    if (created > latest) latest = created
  }
  return [count, hosts.size, gmv, pesanan, penonton, durasi, latest].join('|')
}

// ─── Komponen Input Field ─────────────────────────────────
function Field({ label, required, children }) {
  return (
    <div>
      <label style={{
        fontSize: 12, fontWeight: 500, color: 'var(--text-secondary)',
        display: 'block', marginBottom: 5
      }}>
        {label} {required && <span style={{ color: 'var(--text-primary)' }}>*</span>}
      </label>
      {children}
    </div>
  )
}

const inputStyle = {
  width: '100%', padding: '8px 12px', borderRadius: 8,
  border: '1px solid var(--border-default)', fontSize: 13, color: 'var(--text-primary)',
  background: 'var(--bg-surface)', boxSizing: 'border-box',
  outline: 'none',
}

const selectStyle = {
  ...inputStyle,
  cursor: 'pointer',
}

// ─── Komponen Utama ───────────────────────────────────────
export default function LivestreamBoard({ lockedPlatform = 'Shopee' }) {
  const { hidden: hiddenTrend, onLegendClick: onTrendLegendClick } = useChartSeries()
  const isShopee = lockedPlatform === 'Shopee'
  const isTiktok = lockedPlatform === 'Tiktok'
  const liveQuery = isShopee
    ? { gte: `${SHOPEE_HOST_YEAR}-01-01`, lte: `${SHOPEE_HOST_YEAR}-12-31`, platform: lockedPlatform }
    : { gte: `${new Date().getFullYear()}-01-01`, platform: lockedPlatform }
  const initialLive = peekLivestreamRows(liveQuery)
  const [data, setData]           = useState(initialLive || [])
  const [loading, setLoading]     = useState(!initialLive)
  const [showForm, setShowForm]   = useState(false)
  const [form, setForm]           = useState({ ...EMPTY_FORM, platform: lockedPlatform })
  const [saving, setSaving]       = useState(false)
  const [notif, setNotif]         = useState('')
  const [editId, setEditId]       = useState(null)
  const [uploading, setUploading] = useState(false)
  const [hostList, setHostList]   = useState(() => uniqueSorted(
    (initialLive || [])
      .filter((row) => lockedPlatform !== 'Shopee' ? isKilapHostSession(row) : isShopeeReportRow(row))
      .map((row) => row.nama_host)
  ))
  const [hostBaru, setHostBaru]   = useState('')

  // Filter states
  const [filterHost, setFilterHost]         = useState('')
  const [filterBrand, setFilterBrand] = useState('')
  const [filterSesi, setFilterSesi]         = useState('')
  const [filterStart, setFilterStart]       = useState(() => lockedPlatform === 'Shopee' ? firstOfWibMonth() : '')
  const [filterEnd, setFilterEnd]           = useState(() => lockedPlatform === 'Shopee' ? wibIsoDate(0) : '')
  const [livePeriod, setLivePeriod]         = useState(lockedPlatform === 'Shopee' ? 'month' : '')

  // Pagination
  const [halamanHost, setHalamanHost] = useState(1)
  const [halamanSesi, setHalamanSesi] = useState(1)
  const [aiLoading, setAiLoading] = useState(false)
  const [aiText, setAiText]       = useState('')
  const [aiError, setAiError]     = useState('')
  const [chatOpen, setChatOpen]         = useState(false)
  const [chatMessages, setChatMessages] = useState([])
  const [chatInput, setChatInput]       = useState('')
  const [chatLoading, setChatLoading]   = useState(false)
  const [liveSyncMsg, setLiveSyncMsg] = useState('')
  const chatEndRef = useRef(null)
  const BARIS = 10

  const fileRef = useRef()
  const liveStampRef = useRef('')
  const fetchDataRef = useRef(null)

  useEffect(() => {
    fetchData()
  }, [])

  useEffect(() => {
    if (!isShopee) return undefined
    let ignore = false
    const pullSheet = () => {
      if (ignore || document.visibilityState === 'hidden') return
      return syncLivestreamForm({ force: true })
        .catch((err) => {
          const message = String(err?.message || '')
          if (!ignore && !/terkunci|belum dihubungkan|Anyone with the link/i.test(message)) {
            setLiveSyncMsg(`error:${message}`)
          }
        })
        .finally(() => {
          if (ignore) return
          invalidateLivestreamCache()
          fetchDataRef.current?.({ force: true, silent: true })
        })
    }
    pullSheet()
    const refresh = () => {
      if (ignore || document.visibilityState === 'hidden') return
      fetchDataRef.current?.({ silent: true })
    }
    const timer = window.setInterval(refresh, 60000)
    const afterSheet = (result) => {
      if (ignore || result?.skipped) return
      invalidateLivestreamCache()
      fetchDataRef.current?.({ force: true, silent: true })
    }
    const syncTimer = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return
      syncLivestreamForm({ force: true }).then(afterSheet).catch(() => {})
    }, 60000)
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return
      refresh()
      syncLivestreamForm({ force: true }).then(afterSheet).catch(() => {})
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      ignore = true
      window.clearInterval(timer)
      window.clearInterval(syncTimer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [isShopee])

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [chatMessages])

  useEffect(() => {
    if (!isShopee || !filterHost) return
    const inRange = data.some((row) => (
      isShopeeReportRow(row)
      && sameLivePlatform(row.platform, lockedPlatform)
      && row.nama_host === filterHost
      && (!filterStart || row.tanggal >= filterStart)
      && (!filterEnd || row.tanggal <= filterEnd)
    ))
    if (!inRange) setFilterHost('')
  }, [isShopee, filterHost, filterStart, filterEnd, data, lockedPlatform])

  async function fetchData({ force = false, silent = false } = {}) {
    const query = liveQuery
    const cached = !force ? peekLivestreamRows(query) : null
    if (cached) {
      setData(cached)
      setHostList(uniqueSorted(cached.filter((row) => !isShopee ? isKilapHostSession(row) : isShopeeReportRow(row)).map((row) => row.nama_host)))
      setLoading(false)
    } else if (!silent) {
      setLoading(true)
    }
    try {
      const rows = await fetchLivestreamRows({ ...query, force })
      const stamp = liveRowsStamp(rows, isShopee)
      if (!(silent && stamp === liveStampRef.current)) {
        liveStampRef.current = stamp
        setData(rows)
        setHostList(uniqueSorted(rows.filter((row) => !isShopee ? isKilapHostSession(row) : isShopeeReportRow(row)).map((row) => row.nama_host)))
      }
    } catch (err) {
      if (!silent) {
        setNotif(`error:${err.message || 'Gagal memuat data livestream'}`)
        if (!cached) setData([])
      }
    }
    if (!silent) setLoading(false)
  }
  fetchDataRef.current = fetchData

  function handleChange(e) {
    const { name, value } = e.target
    setForm(f => ({ ...f, [name]: value }))
  }

  async function handleFileUpload(e) {
    const file = e.target.files[0]
    if (!file) return
    if (file.size > 10 * 1024 * 1024) {
      setNotif('error:Ukuran file maksimal 10MB!')
      return
    }
    setUploading(true)
    const ext = file.name.split('.').pop()
    const fileName = `livestream/${Date.now()}.${ext}`
    const { data: uploaded, error } = await supabase.storage
      .from('screenshots')
      .upload(fileName, file)
    if (error) {
      // Jika bucket belum ada, simpan sebagai base64
      const reader = new FileReader()
      reader.onload = (ev) => {
        setForm(f => ({ ...f, bukti_screenshot: ev.target.result }))
        setUploading(false)
      }
      reader.readAsDataURL(file)
      return
    }
    const { data: urlData } = supabase.storage
      .from('screenshots')
      .getPublicUrl(fileName)
    setForm(f => ({ ...f, bukti_screenshot: urlData.publicUrl }))
    setUploading(false)
  }

  async function handleSubmit() {
    const required = ['tanggal','nama_host','brand','jadwal_sesi',
      'durasi_jam','gmv','pesanan','penonton']
    for (const f of required) {
      if (!form[f]) {
        setNotif(`error:Field "${f.replace(/_/g,' ')}" wajib diisi!`)
        return
      }
    }
    setSaving(true)
    const payload = {
      tanggal: form.tanggal,
      nama_host: form.nama_host,
      platform: lockedPlatform,
      brand: form.brand || '',
      jadwal_sesi: form.jadwal_sesi,
      durasi_jam: Number(form.durasi_jam) || 0,
      gmv: Number(form.gmv) || 0,
      pesanan: Number(form.pesanan) || 0,
      penonton: Number(form.penonton) || 0,
      ctr_tiktok: Number(form.ctr_tiktok) || 0,
      durasi_ditonton: Number(form.durasi_ditonton) || 0,
      gpm_tayangan: Number(form.gpm_tayangan) || 0,
      err_tiktok: Number(form.err_tiktok) || 0,
      klik_produk_tiktok: Number(form.klik_produk_tiktok) || 0,
      bukti_screenshot: form.bukti_screenshot || '',
    }
    if (editId) {
      await supabase.from('livestream').update(payload).eq('id', editId)
      setNotif('ok:Data berhasil diperbarui!')
      setEditId(null)
    } else {
      await supabase.from('livestream').insert([payload])
      setNotif('ok:Data berhasil disimpan!')
    }
    setSaving(false)
    setForm({ ...EMPTY_FORM, platform: lockedPlatform })
    setShowForm(false)
    invalidateLivestreamCache()
    fetchData({ force: true })
    setTimeout(() => setNotif(''), 3000)
  }

  function handleEdit(row) {
    setForm({ ...EMPTY_FORM, ...row, platform: lockedPlatform })
    setEditId(row.id)
    setShowForm(true)
    window.scrollTo(0, 0)
  }

  async function handleDelete(id) {
    if (!confirm('Yakin hapus data ini?')) return
    await supabase.from('livestream').delete().eq('id', id)
    invalidateLivestreamCache()
    fetchData({ force: true })
  }

  async function generateAI() {
    setAiLoading(true)
    setAiText('')
    setAiError('')

    const topHost = [...perHost].slice(0, 3)
      .map(h => `${h.nama_host} (GMV: ${fmtRp(h.gmv)}, ${h.sesi} sesi, GPJ: ${fmtRp(h.gmv_per_jam.toFixed(0))})`)
      .join(', ')

    const topSesi = [...perSesi].slice(0, 3)
      .map(s => `${s.jadwal_sesi.split('|')[0].trim()} ${s.jadwal_sesi.split('|')[1]?.trim()} (GMV: ${fmtRp(s.gmv)})`)
      .join(', ')

    const filterInfo = [
      filterHost ? `Host: ${filterHost}` : '',
      `Platform: ${lockedPlatform}`,
      filterSesi ? `Sesi: ${filterSesi}` : '',
      filterStart && filterEnd ? `Periode: ${filterStart} s/d ${filterEnd}` : '',
    ].filter(Boolean).join(', ') || 'Semua data'

    const konteks = `Kamu adalah analis livestream e-commerce Indonesia.
Analisis performa livestream berikut. Satu analisis mencakup seluruh metrik sesi pada filter ini.

Filter aktif: ${filterInfo}
Pembanding jumlah hari yang sama: ${prevLiveRange ? `${prevLiveRange.start} s/d ${prevLiveRange.end}` : '-'}
Total sesi: ${totalSesi} sesi
Total durasi: ${totalDurasi.toFixed(1)} jam

Summary metrik:
- Omzet GMV: ${fmtRp(totalGmv)}
- GMV per Jam: ${fmtRp(avgGmvPerJam.toFixed(0))}
- Total Pesanan: ${fmt(totalPesanan)}
- Total Penonton: ${fmt(sum(filtered,'penonton'))}
- Conversion Rate: ${fmtPct(avgCvr.toFixed(2))}
${isTiktok ? `- Avg CTR TikTok: ${fmtPct(avgCtr.toFixed(2))}
- Avg ERR TikTok: ${fmtPct(avgErr.toFixed(2))}` : ''}
- Avg GPM: ${fmtRp(avgGpm.toFixed(0))}

Top 3 host: ${topHost || 'Belum ada data'}
Top 3 sesi: ${topSesi || 'Belum ada data'}

${reportAnalysisFormat({
  reportName: 'Livestream ' + lockedPlatform,
  highlight: 'Cakup GMV, GMV per jam, pesanan, penonton, conversion, serta host dan sesi terkuat.',
  issue: 'Bandingkan host dan sesi dari angka yang diberikan. Sebut CTR dan ERR hanya jika keduanya ada di data.',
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

  function buildKonteksLivestream() {
    const topHost = [...perHost].slice(0,3)
      .map(h => `${h.nama_host} (GMV: ${fmtRp(h.gmv)}, ${h.sesi} sesi, GPJ: ${fmtRp(h.gmv_per_jam.toFixed(0))})`)
      .join(', ')

    const topSesi = [...perSesi].slice(0,3)
      .map(s => `${s.jadwal_sesi.split('|')[0].trim()} ${s.jadwal_sesi.split('|')[1]?.trim()} (GMV: ${fmtRp(s.gmv)})`)
      .join(', ')

    const filterInfo = [
      filterHost ? `Host: ${filterHost}` : '',
      `Platform: ${lockedPlatform}`,
      filterSesi ? `Sesi: ${filterSesi}` : '',
      filterStart && filterEnd ? `Periode: ${filterStart} s/d ${filterEnd}` : '',
    ].filter(Boolean).join(', ') || 'Semua data'

    return `Kamu adalah AI analyst livestream e-commerce untuk platform marketplace Kilap.
Kamu memiliki data performa livestream berikut dan harus menjawab berdasarkan data ini.

Filter aktif: ${filterInfo}
Pembanding jumlah hari yang sama: ${prevLiveRange ? `${prevLiveRange.start} s/d ${prevLiveRange.end}` : '-'}
Total sesi: ${totalSesi} sesi | Total durasi: ${totalDurasi.toFixed(1)} jam

DATA METRIK:
- Omzet GMV: ${fmtRp(totalGmv)}
- GMV per Jam: ${fmtRp(avgGmvPerJam.toFixed(0))}
- Total Pesanan: ${fmt(totalPesanan)}
- Total Penonton: ${fmt(sum(filtered,'penonton'))}
- Conversion Rate: ${fmtPct(avgCvr.toFixed(2))}
${isTiktok ? `- Avg CTR TikTok: ${fmtPct(avgCtr.toFixed(2))}
- Avg ERR TikTok: ${fmtPct(avgErr.toFixed(2))}` : ''}
- Avg GPM: ${fmtRp(avgGpm.toFixed(0))}

TOP 3 HOST: ${topHost || 'Belum ada data'}
TOP 3 SESI: ${topSesi || 'Belum ada data'}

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
      const konteks = buildKonteksLivestream()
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
      setChatMessages(prev => [...prev, {
        role: 'assistant',
        content: 'Maaf, terjadi kesalahan. Silakan coba lagi.',
        error: true,
      }])
    }
    setChatLoading(false)
  }

  // ─── Filter data ───────────────────────────────────────
  function applyLivePeriod(id) {
    setLivePeriod(id)
    const today = wibIsoDate(0)
    if (id === 'today') {
      setFilterStart(today)
      setFilterEnd(today)
      return
    }
    if (id === 'yesterday') {
      const day = wibIsoDate(-1)
      setFilterStart(day)
      setFilterEnd(day)
      return
    }
    if (id === '7d') {
      setFilterStart(wibIsoDate(-6))
      setFilterEnd(today)
      return
    }
    if (id === '14d') {
      setFilterStart(wibIsoDate(-13))
      setFilterEnd(today)
      return
    }
    if (id === 'month') {
      setFilterStart(firstOfWibMonth())
      setFilterEnd(today)
    }
  }

  const filtered = data.filter(r => {
    if (!sameLivePlatform(r.platform, lockedPlatform)) return false
    if (!isKilapHostSession(r)) return false
    if (isShopee && !isShopeeReportRow(r)) return false
    if (filterHost && r.nama_host !== filterHost) return false
    if (filterBrand && r.brand !== filterBrand) return false
    if (filterSesi && r.jadwal_sesi !== filterSesi) return false
    if (filterStart && r.tanggal < filterStart) return false
    if (filterEnd && r.tanggal > filterEnd) return false
    return true
  })

  // ─── Data periode sebelumnya ──────────────────────────
  const liveCompareRange = (filterStart && filterEnd)
    ? { start: filterStart, end: filterEnd }
    : filtered.length
      ? (() => {
          const sorted = filtered.map((r) => r.tanggal).sort()
          return { start: sorted[0], end: sorted[sorted.length - 1] }
        })()
      : null
  const prevLiveRange = liveCompareRange
    ? previousComparisonRange(liveCompareRange.start, liveCompareRange.end)
    : null
  const filteredPrev = (() => {
    if (!prevLiveRange) return []
    return data.filter((r) => {
      if (!sameLivePlatform(r.platform, lockedPlatform)) return false
      if (!isKilapHostSession(r)) return false
      if (isShopee && !isShopeeReportRow(r)) return false
      if (filterHost && r.nama_host !== filterHost) return false
      if (filterBrand && r.brand !== filterBrand) return false
      if (filterSesi && r.jadwal_sesi !== filterSesi) return false
      return r.tanggal >= prevLiveRange.start && r.tanggal <= prevLiveRange.end
    })
  })()

  // ─── Summary metrics ──────────────────────────────────
  const totalGmv     = sum(filtered, 'gmv')
  const totalDurasi  = sum(filtered, 'durasi_jam')
  const totalPesanan = sum(filtered, 'pesanan')
  const totalSesi    = filtered.length
  const avgGmvPerJam = totalDurasi > 0 ? totalGmv / totalDurasi : 0
  const avgCvr       = totalPesanan && sum(filtered,'penonton') 
    ? (totalPesanan / sum(filtered,'penonton') * 100) : 0
  const avgErr       = filtered.length 
    ? sum(filtered,'err_tiktok') / filtered.length : 0
  const avgCtr       = filtered.length 
    ? sum(filtered,'ctr_tiktok') / filtered.length : 0
  const avgGpm       = filtered.length 
    ? sum(filtered,'gpm_tayangan') / filtered.length : 0

  // ─── Metrik periode sebelumnya ────────────────────────
  const prevTotalGmv     = sum(filteredPrev, 'gmv')
  const prevTotalDurasi  = sum(filteredPrev, 'durasi_jam')
  const prevTotalPesanan = sum(filteredPrev, 'pesanan')
  const prevTotalSesi    = filteredPrev.length
  const prevTotalPenonton = sum(filteredPrev, 'penonton')
  const prevAvgGmvPerJam = prevTotalDurasi > 0 ? prevTotalGmv / prevTotalDurasi : 0
  const prevAvgCvr       = prevTotalPesanan && prevTotalPenonton
    ? (prevTotalPesanan / prevTotalPenonton * 100) : 0
  const prevAvgErr       = filteredPrev.length
    ? sum(filteredPrev, 'err_tiktok') / filteredPrev.length : 0
  const prevAvgCtr       = filteredPrev.length
    ? sum(filteredPrev, 'ctr_tiktok') / filteredPrev.length : 0
  const prevAvgGpm       = filteredPrev.length
    ? sum(filteredPrev, 'gpm_tayangan') / filteredPrev.length : 0

  // ─── Sales per Host ────────────────────────────────────
  const perHost = [...new Set(filtered.map(r => r.nama_host))]
    .filter(Boolean)
    .sort()
    .map(host => {
    const rows = filtered.filter(r => r.nama_host === host)
    if (rows.length === 0) return null
    const gmv = sum(rows, 'gmv')
    const durasi = sum(rows, 'durasi_jam')
    return {
      nama_host: host,
      durasi_jam: durasi,
      gmv,
      gmv_per_jam: durasi > 0 ? gmv / durasi : 0,
      produk_terjual: sum(rows, 'pesanan'),
      sesi: rows.length,
    }
  }).filter(Boolean).sort((a,b) => b.gmv - a.gmv)

  const jadwalOptions = isShopee
    ? uniqueSorted(
      data
        .filter((row) => sameLivePlatform(row.platform, 'Shopee') && isShopeeReportRow(row))
        .map((row) => row.jadwal_sesi)
    )
    : uniqueSorted([
      ...jadwalForPlatform(lockedPlatform),
      ...filtered.map((row) => row.jadwal_sesi),
    ])
  const brandOptions = uniqueSorted([
    ...BRANDS.filter((brand) => !/purfress|pufress/i.test(brand)),
    ...filtered.map((row) => row.brand).filter((brand) => !/purfress|pufress/i.test(brand || '')),
  ])
  const hostFilterOptions = isShopee
    ? uniqueSorted(
      data
        .filter((row) => (
          sameLivePlatform(row.platform, lockedPlatform)
          && isShopeeReportRow(row)
          && (!filterStart || row.tanggal >= filterStart)
          && (!filterEnd || row.tanggal <= filterEnd)
        ))
        .map((row) => row.nama_host)
    )
    : hostList

  // ─── Sales per Sesi ────────────────────────────────────
  const perSesi = uniqueSorted(filtered.map((row) => row.jadwal_sesi))
    .map((sesi) => {
      const rows = filtered.filter((r) => r.jadwal_sesi === sesi)
      const gmv = sum(rows, 'gmv')
      const durasi = sum(rows, 'durasi_jam')
      return {
        jadwal_sesi: sesi,
        durasi_jam: durasi,
        gmv,
        gmv_per_jam: durasi > 0 ? gmv / durasi : 0,
        produk_terjual: sum(rows, 'pesanan'),
        sesi: rows.length,
      }
    })
    .sort((a, b) => b.gmv - a.gmv)

  // ─── Grafik tren ──────────────────────────────────────
  const grafikTren = Object.entries(
    filtered.reduce((acc, r) => {
      const tgl = r.tanggal
      if (!acc[tgl]) acc[tgl] = { tgl, gmv: 0, durasi: 0 }
      acc[tgl].gmv += Number(r.gmv) || 0
      acc[tgl].durasi += Number(r.durasi_jam) || 0
      return acc
    }, {})
  ).map(([_, v]) => v).sort((a,b) => a.tgl.localeCompare(b.tgl))

  // ─── Pagination helpers ───────────────────────────────
  function Pagination({ data, halaman, setHalaman }) {
    const total = Math.ceil(data.length / BARIS)
    if (total <= 1) return null
    return (
      <div style={{ display:'flex', justifyContent:'space-between', 
        alignItems:'center', marginTop:14, paddingTop:12,
        borderTop:'1px solid var(--border-subtle)' }}>
        <p style={{ margin:0, fontSize:12, color: 'var(--text-muted)' }}>
          {((halaman-1)*BARIS)+1}–{Math.min(halaman*BARIS, data.length)} dari {data.length}
        </p>
        <div style={{ display:'flex', gap:6 }}>
          <button onClick={() => setHalaman(p => Math.max(1,p-1))}
            disabled={halaman===1}
            style={{ padding:'6px 12px', borderRadius:8, fontSize:12,
              border:'1px solid var(--border-default)', background: halaman===1?'var(--bg-elevated)':'var(--bg-surface)',
              color: halaman===1?'var(--accent-primary)':'var(--accent-primary)', cursor: halaman===1?'default':'pointer' }}>
            ← Prev
          </button>
          {Array.from({length:total},(_,i)=>i+1).map(p => (
            <button key={p} onClick={() => setHalaman(p)}
              style={{ padding:'6px 10px', borderRadius:8, fontSize:12,
                border:'1px solid', minWidth:32,
                borderColor: halaman===p?'var(--accent-primary)':'var(--border-default)',
                background: halaman===p?'var(--accent-primary)':'var(--bg-surface)',
                color: halaman===p?'var(--primary-foreground)':'var(--accent-primary)',
                fontWeight: halaman===p?600:400, cursor:'pointer' }}>
              {p}
            </button>
          ))}
          <button onClick={() => setHalaman(p => Math.min(total,p+1))}
            disabled={halaman===total}
            style={{ padding:'6px 12px', borderRadius:8, fontSize:12,
              border:'1px solid var(--border-default)', background: halaman===total?'var(--bg-elevated)':'var(--bg-surface)',
              color: halaman===total?'var(--accent-primary)':'var(--accent-primary)', cursor: halaman===total?'default':'pointer' }}>
            Next →
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="ds-page" style={{ width: '100%' }}>
      <LiveNav />

      {/* Notifikasi */}
      {notif && (
        <div className={`app-toast ${notif.startsWith('ok:') ? 'is-ok' : 'is-error'}`} role="status">
          {notif.replace(/^(ok|error):/,'')}
        </div>
      )}

      {/* ── FORM INPUT ── */}
      {!isShopee && showForm && (
        <div className="glass-box" style={{
          borderRadius:16, padding:24, marginBottom:24,
          boxShadow:'none' }}>
          <div style={{ display:'flex', justifyContent:'space-between',
            alignItems:'center', marginBottom:20 }}>
            <div>
              <p style={{ margin:0, fontWeight:700, fontSize:16, color: 'var(--text-primary)' }}>
                {editId ? `Edit data ${lockedPlatform} Live` : `Input data ${lockedPlatform} Live`}
              </p>
              <p style={{ margin:0, fontSize:12, color: 'var(--text-primary)' }}>
                Field bertanda * wajib diisi
              </p>
            </div>
            <button onClick={() => { setShowForm(false); setEditId(null); setForm({ ...EMPTY_FORM, platform: lockedPlatform }) }}
              style={{ background:'none', border:'none', fontSize:22,
                cursor:'pointer', color: 'var(--text-muted)' }}>×</button>
          </div>

          {/* Info dasar */}
          <div style={{ background: 'var(--bg-elevated)', borderRadius:10,
            padding:16, marginBottom:16,
            border:'1px solid var(--border-default)' }}>
            <p style={{ margin:'0 0 12px', fontSize:11, fontWeight:600,
              color: 'var(--accent-primary)', textTransform:'uppercase',
              letterSpacing:'0.08em' }}>Informasi Sesi</p>
            <div style={{ display:'grid',
              gridTemplateColumns:'repeat(auto-fit, minmax(min(100%, 180px), 1fr))',
              gap:12 }}>
              <Field label="Tanggal Livestream" required>
                <input type="date" name="tanggal" value={form.tanggal}
                  onChange={handleChange} style={inputStyle} />
              </Field>
              <Field label="Nama Host" required>
                <select name="nama_host" value={form.nama_host}
                  onChange={handleChange} style={selectStyle}>
                  <option value="">-- Pilih Host --</option>
                  {hostList.map(h => <option key={h} value={h}>{h}</option>)}
                  {form.nama_host && !hostList.includes(form.nama_host) && (
                    <option value={form.nama_host}>{form.nama_host}</option>
                  )}
                </select>
                <div style={{ marginTop: 8 }}>
                  <p style={{ margin:'0 0 5px', fontSize:11, color: 'var(--text-muted)' }}>
                    Atau tambah host baru:
                  </p>
                  <div style={{ display:'flex', gap:8 }}>
                    <input
                      type="text"
                      value={hostBaru}
                      onChange={e => setHostBaru(e.target.value)}
                      placeholder="Ketik nama host baru..."
                      style={{ flex:1, padding:'7px 12px', borderRadius:8,
                        border:'1px solid var(--border-default)', fontSize:13,
                        color: 'var(--text-primary)', background: 'var(--bg-surface)' }}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!hostBaru.trim()) return
                        setForm(f => ({...f, nama_host: hostBaru.trim()}))
                        setHostBaru('')
                      }}
                      style={{ padding:'7px 14px', borderRadius:8,
                        background: 'var(--accent-primary)',
                        color: 'var(--primary-foreground)', border:'none', cursor:'pointer',
                        fontSize:12, fontWeight:500, whiteSpace:'nowrap' }}>
                      Pakai nama ini
                    </button>
                  </div>
                  {form.nama_host && !hostList.includes(form.nama_host) && (
                    <p style={{ margin:'4px 0 0', fontSize:11, color: 'var(--text-primary)' }}>
                      <Sparkles size={11} strokeWidth={2.2} style={{ display: 'inline', verticalAlign: '-1px', marginRight: 4 }} />
                      Host baru: "{form.nama_host}" akan otomatis
                      tersedia di dropdown setelah data disimpan
                    </p>
                  )}
                </div>
              </Field>
              <Field label="Platform" required>
                <input value={lockedPlatform} disabled style={{ ...inputStyle, color: 'var(--accent-primary)' }} />
              </Field>
              <Field label="Brand" required>
                <select name="brand" value={form.brand}
                  onChange={handleChange} style={selectStyle}>
                  <option value="">-- Pilih Brand --</option>
                  {brandOptions.map(b => <option key={b} value={b}>{b}</option>)}
                </select>
              </Field>
              <Field label="Jadwal Sesi" required>
                <select name="jadwal_sesi" value={form.jadwal_sesi}
                  onChange={handleChange} style={selectStyle}>
                  <option value="">-- Pilih Sesi --</option>
                  {jadwalOptions.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </Field>
            </div>
          </div>

          {/* Metrik performa */}
          <div style={{ background: 'var(--bg-elevated)', borderRadius:10,
            padding:16, marginBottom:16, border:'1px solid var(--border-default)' }}>
            <p style={{ margin:'0 0 12px', fontSize:11, fontWeight:600,
              color: 'var(--accent-primary)', textTransform:'uppercase',
              letterSpacing:'0.08em' }}>Performa Sesi</p>
            <div style={{ display:'grid',
              gridTemplateColumns:'repeat(auto-fit, minmax(min(100%, 160px), 1fr))',
              gap:12 }}>
              {[
                { label:'Durasi (Jam)', name:'durasi_jam', placeholder:'cth: 6' },
                { label:'GMV (Rp)', name:'gmv', placeholder:'cth: 5000000' },
                { label:'Pesanan', name:'pesanan', placeholder:'cth: 120' },
                { label:'Penonton', name:'penonton', placeholder:'cth: 5000' },
                { label:'Durasi Ditonton', name:'durasi_ditonton', placeholder:'cth: 300' },
                { label:'GPM Tayangan (Rp)', name:'gpm_tayangan', placeholder:'cth: 49000' },
                ...(isTiktok ? [{ label:'Klik Produk TikTok', name:'klik_produk_tiktok', placeholder:'cth: 800' }] : []),
              ].map(f => (
                <Field key={f.name} label={f.label} required={
                  ['durasi_jam','gmv','pesanan','penonton'].includes(f.name)}>
                  <input type="number" name={f.name} value={form[f.name]}
                    onChange={handleChange} placeholder={f.placeholder}
                    style={inputStyle} />
                </Field>
              ))}
            </div>
          </div>

          {isTiktok && (
          <div style={{ background: 'var(--bg-elevated)', borderRadius:10,
            padding:16, marginBottom:16, border:'1px solid var(--border-default)' }}>
            <p style={{ margin:'0 0 12px', fontSize:11, fontWeight:600,
              color: 'var(--accent-primary)', textTransform:'uppercase',
              letterSpacing:'0.08em' }}>Metrik TikTok (opsional)</p>
            <div style={{ display:'grid',
              gridTemplateColumns:'repeat(auto-fit, minmax(min(100%, 160px), 1fr))',
              gap:12 }}>
              <Field label="CTR TikTok (%)">
                <input type="number" name="ctr_tiktok" value={form.ctr_tiktok}
                  onChange={handleChange} placeholder="cth: 14.73"
                  style={inputStyle} />
              </Field>
              <Field label="ERR TikTok (%)">
                <input type="number" name="err_tiktok" value={form.err_tiktok}
                  onChange={handleChange} placeholder="cth: 1.36"
                  style={inputStyle} />
              </Field>
            </div>
          </div>
          )}

          {/* Upload screenshot */}
          <div style={{ background: 'var(--bg-elevated)', borderRadius:10,
            padding:16, marginBottom:20, border:'1px solid var(--border-default)' }}>
            <p style={{ margin:'0 0 12px', fontSize:11, fontWeight:600,
              color: 'var(--accent-primary)', textTransform:'uppercase',
              letterSpacing:'0.08em' }}>Bukti Screenshot</p>
            <input type="file" accept="image/*" ref={fileRef}
              onChange={handleFileUpload} style={{ display:'none' }} />
            <button onClick={() => fileRef.current.click()}
              disabled={uploading}
              style={{ padding:'8px 18px', borderRadius:8,
                border:'1px dashed var(--border-default)', background: 'var(--bg-surface)',
                color: 'var(--text-primary)', cursor:'pointer', fontSize:13 }}>
              {uploading ? 'Mengupload...' : (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Camera size={14} strokeWidth={2.2} /> Pilih gambar (maks 10MB)
                </span>
              )}
            </button>
            {form.bukti_screenshot && (
              <div style={{ marginTop:12 }}>
                <img src={form.bukti_screenshot}
                  alt="preview"
                  style={{ maxWidth:200, maxHeight:150,
                    borderRadius:8, border:'1px solid var(--border-default)',
                    objectFit:'cover' }} />
                <button onClick={() => setForm(f => ({...f, bukti_screenshot:''}))}
                  style={{ display:'block', marginTop:6, fontSize:11,
                    color: 'var(--status-negative)', background:'none',
                    border:'none', cursor:'pointer' }}>
                  Hapus gambar
                </button>
              </div>
            )}
          </div>

          <div style={{ display:'flex', gap:10, justifyContent:'flex-end' }}>
            <button onClick={() => { setShowForm(false); setForm({ ...EMPTY_FORM, platform: lockedPlatform }); setEditId(null) }}
              style={{ padding:'9px 20px', borderRadius:8,
                border:'1px solid var(--border-default)', background: 'var(--bg-surface)',
                cursor:'pointer', fontSize:13, color: 'var(--text-secondary)' }}>
              Batal
            </button>
            <button onClick={handleSubmit} disabled={saving}
              style={{ padding:'9px 24px', borderRadius:8, border:'none',
                background: 'var(--accent-primary)',
                color: 'var(--primary-foreground)', cursor:'pointer', fontSize:13, fontWeight:600 }}>
              {saving ? 'Menyimpan...' : editId ? 'Perbarui data' : 'Simpan data'}
            </button>
          </div>
        </div>
      )}

      {liveSyncMsg && (
        <p className={`filter-toolbar-alert ${liveSyncMsg.startsWith('ok:') ? 'is-ok' : 'is-error'}`}>
          {liveSyncMsg.replace(/^(ok|error):/, '')}
        </p>
      )}

      <FilterToolbar stacked>
        <FilterToolbarRow>
          <div className="filter-toolbar-zone">
            <FilterInlineField id="live-date-start" label="Dari">
              <input
                id="live-date-start"
                type="date"
                value={filterStart}
                min={isShopee ? `${SHOPEE_HOST_YEAR}-01-01` : undefined}
                max={isShopee ? `${SHOPEE_HOST_YEAR}-12-31` : undefined}
                onChange={(e) => { setLivePeriod('custom'); setFilterStart(e.target.value) }}
                aria-label="Tanggal mulai"
              />
            </FilterInlineField>
            <span className="filter-date-dash" aria-hidden="true">—</span>
            <FilterInlineField id="live-date-end" label="Sampai">
              <input
                id="live-date-end"
                type="date"
                value={filterEnd}
                min={isShopee ? `${SHOPEE_HOST_YEAR}-01-01` : undefined}
                max={isShopee ? `${SHOPEE_HOST_YEAR}-12-31` : undefined}
                onChange={(e) => { setLivePeriod('custom'); setFilterEnd(e.target.value) }}
                aria-label="Tanggal akhir"
              />
            </FilterInlineField>
            {isShopee ? (
              <div className="filter-seg-group" role="group" aria-label="Periode live">
                {LIVE_PERIODS.map((period) => (
                  <button
                    key={period.id}
                    type="button"
                    className={`filter-seg${livePeriod === period.id ? ' is-active' : ''}`}
                    aria-pressed={livePeriod === period.id}
                    onClick={() => applyLivePeriod(period.id)}
                  >
                    {period.label}
                  </button>
                ))}
              </div>
            ) : null}
            {isShopee ? (
              <span className="filter-toolbar-meta">{filtered.length} sesi · laporan harian 2026</span>
            ) : null}
          </div>
          <div className="filter-toolbar-actions">
            {!isShopee ? (
              <button
                type="button"
                className="filter-toolbar-cta"
                onClick={() => { setShowForm(true); setForm({ ...EMPTY_FORM, platform: lockedPlatform }); setEditId(null) }}
              >
                + Input data
              </button>
            ) : null}
            <ExportButtons
              filename={isShopee ? 'shopee-livestream' : 'tiktok-livestream'}
              columns={isShopee ? [
                { label: 'Tanggal', key: 'tanggal' },
                { label: 'Host', key: 'nama_host' },
                { label: 'Sesi', key: 'jadwal_sesi' },
                { label: 'Durasi (Jam)', key: 'durasi_jam' },
                { label: 'GMV', key: 'gmv' },
                { label: 'Pesanan', key: 'pesanan' },
                { label: 'Penonton', key: 'penonton' },
                { label: 'Peak CCU', key: 'penonton_puncak' },
                { label: 'GPM', key: 'gpm_tayangan' },
              ] : [
                { label: 'Tanggal', key: 'tanggal' },
                { label: 'Host', key: 'nama_host' },
                { label: 'Brand', key: 'brand' },
                { label: 'Sesi', key: 'jadwal_sesi' },
                { label: 'Durasi (Jam)', key: 'durasi_jam' },
                { label: 'GMV', key: 'gmv' },
                { label: 'GMV/Jam', value: (row) => Number(row.durasi_jam) > 0 ? Number(row.gmv) / Number(row.durasi_jam) : 0 },
                { label: 'Pesanan', key: 'pesanan' },
                { label: 'Penonton', key: 'penonton' },
                { label: 'CTR', key: 'ctr_tiktok' },
                { label: 'ERR', key: 'err_tiktok' },
                { label: 'GPM', key: 'gpm_tayangan' },
              ]}
              rows={filtered}
            />
          </div>
        </FilterToolbarRow>
        <FilterToolbarRow>
          <div className="filter-toolbar-zone">
            <FilterInlineField id="live-filter-host" label="Host">
              <select id="live-filter-host" value={filterHost} onChange={(e) => setFilterHost(e.target.value)}>
                <option value="">Semua host</option>
                {hostFilterOptions.map((h) => <option key={h} value={h}>{h}</option>)}
              </select>
            </FilterInlineField>
            <FilterInlineField id="live-filter-brand" label="Brand">
              <select id="live-filter-brand" value={filterBrand} onChange={(e) => setFilterBrand(e.target.value)}>
                <option value="">Semua brand</option>
                {brandOptions.map((b) => <option key={b} value={b}>{b}</option>)}
              </select>
            </FilterInlineField>
            <FilterInlineField id="live-filter-sesi" label="Sesi">
              <select id="live-filter-sesi" value={filterSesi} onChange={(e) => setFilterSesi(e.target.value)}>
                <option value="">Semua sesi</option>
                {jadwalOptions.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </FilterInlineField>
          </div>
          <div className="filter-toolbar-actions">
            <button
              type="button"
              className="filter-toolbar-ghost"
              onClick={() => {
                setFilterHost(''); setFilterBrand('')
                setFilterSesi('')
                if (isShopee) applyLivePeriod('month')
                else { setFilterStart(''); setFilterEnd('') }
              }}
            >
              Reset
            </button>
          </div>
        </FilterToolbarRow>
      </FilterToolbar>

      {loading ? (
        <LoadingState label="Memuat data..." />
      ) : (
        <>
          <LiveMetricsPanel
            rows={filtered}
            prevRows={filteredPrev}
            platform={lockedPlatform}
            days={rangeDayCount(liveCompareRange?.start, liveCompareRange?.end)}
          />

          {/* ── RINGKASAN AI ── */}
          <div className="glass-box" style={{ borderRadius:16, padding:20, marginBottom:20, boxShadow:'none' }}>
            <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:16, flexWrap:'wrap', gap:10 }}>
              <div style={{ display:'flex', alignItems:'center', gap:10 }}>
                <div style={{ width:32, height:32, borderRadius:8, background: 'var(--accent-primary)', color: 'var(--primary-foreground)', display:'flex', alignItems:'center', justifyContent:'center' }}><Sparkles size={16} strokeWidth={2.2} /></div>
                <div>
                  <p style={{ margin:0, fontWeight:700, fontSize:14, color: 'var(--text-primary)' }}>
                    Ringkasan AI
                  </p>
                  <p style={{ margin:0, fontSize:11, color: 'var(--accent-primary)' }}>
                    {filtered.length} sesi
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
                <p style={{ fontSize:13, color: 'var(--accent-primary)', margin:0 }}>Generate analisis untuk ringkasan sesi live.</p>
              </div>
            )}

            {aiText && (
              <div style={{ fontSize:14, lineHeight:1.7, color: 'var(--text-secondary)', background: 'var(--bg-elevated)', borderRadius:10, padding:'16px 20px', border:'1px solid var(--border-default)' }}
                dangerouslySetInnerHTML={{ __html: analysisToHtml(aiText) }}
              />
            )}
          </div>

          {/* ── AI CHAT ── */}
          <div className="glass-box" style={{ borderRadius:16, marginBottom:20, boxShadow:'none', overflow:'hidden' }}>

            {/* Header */}
            <div onClick={() => setChatOpen(o => !o)}
              style={{ display:'flex', justifyContent:'space-between', alignItems:'center', padding:'16px 20px', cursor:'pointer', userSelect:'none', background: chatOpen ? 'rgba(243,228,251,0.45)' : 'transparent', borderBottom: chatOpen ? '1px solid var(--border-default)' : 'none' }}>
              <div style={{ display:'flex', alignItems:'center', gap:10 }}>
                <div style={{ width:32, height:32, borderRadius:8, background: 'var(--accent-primary)', color: 'var(--primary-foreground)', display:'flex', alignItems:'center', justifyContent:'center' }}><MessageCircle size={16} strokeWidth={2.2} /></div>
                <div>
                  <p style={{ margin:0, fontWeight:700, fontSize:14, color: 'var(--text-primary)' }}>Tanya AI tentang data {lockedPlatform} Live</p>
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

            {/* Body */}
            {chatOpen && (
              <div>
                <div style={{ maxHeight:360, overflowY:'auto', padding:'16px 20px', display:'flex', flexDirection:'column', gap:12 }}>

                  {/* Contoh pertanyaan */}
                  {chatMessages.length === 0 && (
                    <div style={{ textAlign:'center', padding:'16px 0' }}>
                      <p style={{ fontSize:13, color: 'var(--text-muted)', margin:'0 0 12px' }}>Contoh pertanyaan:</p>
                      <div style={{ display:'flex', flexWrap:'wrap', gap:8, justifyContent:'center' }}>
                        {[
                          'Host mana yang paling efisien per jam?',
                          'Sesi shift mana yang paling menghasilkan?',
                          'Kenapa GMV livestream turun?',
                          'Bagaimana cara meningkatkan GPM?',
                          isShopee ? 'Channel live mana yang paling menghasilkan?' : 'Shift TikTok mana yang paling menghasilkan?',
                          'Rekomendasi jadwal livestream terbaik',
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
                    placeholder="Tanya tentang performa livestream... (Enter untuk kirim)"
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
          <style>{`
            @keyframes spin { to { transform: rotate(360deg) } }
            @keyframes pulse { 0%,100%{opacity:0.3;transform:scale(0.8)} 50%{opacity:1;transform:scale(1)} }
          `}</style>

          {/* ── GRAFIK TREN GMV ── */}
          {grafikTren.length > 0 && (
            <LiveTrendChart
              data={grafikTren}
              isShopee={isShopee}
              hidden={hiddenTrend}
              onLegendClick={onTrendLegendClick}
            />
          )}

          {/* ── SALES PER HOST ── */}
          {!isShopee && (
          <div className="glass-box" style={{
            borderRadius:16, padding:20, marginBottom:20,
            boxShadow:'none' }}>
            <p style={{ margin:'0 0 16px', fontWeight:700,
              fontSize:14, color: 'var(--text-primary)' }}>
              Sales per Host
            </p>
            {perHost.length === 0 ? (
              <p style={{ color: 'var(--text-muted)', fontSize:13 }}>Belum ada data</p>
            ) : (
              <>
                <div className="table-scroll">
                  <table className="data-table">
                    <thead>
                      <tr>
                        {['Nama Host','Sesi','Durasi (Jam)','GMV','GMV per Jam','Produk Terjual','Aksi']
                          .map(h => (
                          <th key={h} style={{ textAlign: h==='Nama Host'?'left':'right',
                            padding:'10px 12px', color: 'var(--text-primary)',
                            fontWeight:500, fontSize:12,
                            borderBottom:'1px solid var(--border-default)',
                            whiteSpace:'nowrap' }}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {perHost
                        .slice((halamanHost-1)*BARIS, halamanHost*BARIS)
                        .map((row, idx) => (
                        <tr key={row.nama_host}
                          style={{ borderBottom:'0.5px solid var(--border-subtle)' }}>
                          <td style={{ padding:'10px 12px' }}>
                            <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                              <div style={{
                                width:32, height:32, borderRadius:'50%',
                                background: 'var(--accent-primary)',
                                display:'flex', alignItems:'center',
                                justifyContent:'center', fontSize:13,
                                color: 'var(--primary-foreground)', fontWeight:700, flexShrink:0,
                              }}>
                                {row.nama_host.charAt(0)}
                              </div>
                              <div>
                                <p style={{ margin:0, fontWeight:600,
                                  fontSize:13, color: 'var(--text-primary)' }}>
                                  {row.nama_host}
                                </p>
                                {idx === 0 && (
                                  <span style={{ fontSize:10,
                                    background: 'var(--bg-elevated)', color: 'var(--accent-primary)',
                                    padding:'1px 6px', borderRadius:10,
                                    fontWeight:600 }}>
                                    Top Performer
                                  </span>
                                )}
                              </div>
                            </div>
                          </td>
                          <td style={{ padding:'10px 12px', textAlign:'right',
                            color: 'var(--text-secondary)' }}>{fmt(row.sesi)}</td>
                          <td style={{ padding:'10px 12px', textAlign:'right',
                            color: 'var(--text-secondary)' }}>
                            {Number(row.durasi_jam).toFixed(1)}</td>
                          <td style={{ padding:'10px 12px', textAlign:'right',
                            fontWeight:600, color: 'var(--text-primary)' }}>
                            {fmtRp(row.gmv)}</td>
                          <td style={{ padding:'10px 12px', textAlign:'right',
                            color: 'var(--text-primary)', fontWeight:500 }}>
                            {fmtRp(row.gmv_per_jam.toFixed(0))}</td>
                          <td style={{ padding:'10px 12px', textAlign:'right',
                            color: 'var(--text-secondary)' }}>{fmt(row.produk_terjual)}</td>
                          <td style={{ padding:'10px 12px', textAlign:'right' }}>
                            <button
                              onClick={() => setFilterHost(
                                filterHost === row.nama_host ? '' : row.nama_host
                              )}
                              style={{ fontSize:11, padding:'3px 10px',
                                borderRadius:6, border:'1px solid var(--border-default)',
                                background: filterHost===row.nama_host
                                  ? 'var(--bg-elevated)' : 'var(--bg-surface)',
                                color: 'var(--text-primary)', cursor:'pointer' }}>
                              {filterHost===row.nama_host ? 'Reset':'Filter'}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Pagination data={perHost}
                  halaman={halamanHost} setHalaman={setHalamanHost} />
              </>
            )}
          </div>
          )}

          {/* ── SALES PER SESI ── */}
          {!isShopee && (
          <div className="glass-box" style={{
            borderRadius:16, padding:20, marginBottom:20,
            boxShadow:'none' }}>
            <p style={{ margin:'0 0 16px', fontWeight:700,
              fontSize:14, color: 'var(--text-primary)' }}>
              Sales per Sesi
            </p>
            {perSesi.length === 0 ? (
              <p style={{ color: 'var(--text-muted)', fontSize:13 }}>Belum ada data</p>
            ) : (
              <>
                <div className="table-scroll">
                  <table className="data-table">
                    <thead>
                      <tr>
                        {['Jadwal Sesi','Jumlah Sesi','Durasi (Jam)',
                          'GMV','GMV per Jam','Produk Terjual','Aksi']
                          .map(h => (
                          <th key={h} style={{ textAlign: h==='Jadwal Sesi'?'left':'right',
                            padding:'10px 12px', color: 'var(--text-primary)',
                            fontWeight:500, fontSize:12,
                            borderBottom:'1px solid var(--border-default)',
                            whiteSpace:'nowrap' }}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {perSesi
                        .slice((halamanSesi-1)*BARIS, halamanSesi*BARIS)
                        .map(row => (
                        <tr key={row.jadwal_sesi}
                          style={{ borderBottom:'0.5px solid var(--border-subtle)' }}>
                          <td style={{ padding:'10px 12px' }}>
                            <div>
                              <p style={{ margin:0, fontWeight:600,
                                fontSize:13, color: 'var(--text-primary)' }}>
                                {row.jadwal_sesi.split('|')[0].trim()}
                              </p>
                              <p style={{ margin:0, fontSize:11, color: 'var(--text-muted)' }}>
                                {row.jadwal_sesi.split('|')[1]?.trim()}
                              </p>
                            </div>
                          </td>
                          <td style={{ padding:'10px 12px', textAlign:'right',
                            color: 'var(--text-secondary)' }}>{fmt(row.sesi)}</td>
                          <td style={{ padding:'10px 12px', textAlign:'right',
                            color: 'var(--text-secondary)' }}>
                            {Number(row.durasi_jam).toFixed(1)}</td>
                          <td style={{ padding:'10px 12px', textAlign:'right',
                            fontWeight:600, color: 'var(--text-primary)' }}>
                            {fmtRp(row.gmv)}</td>
                          <td style={{ padding:'10px 12px', textAlign:'right',
                            color: 'var(--text-primary)', fontWeight:500 }}>
                            {fmtRp(row.gmv_per_jam.toFixed(0))}</td>
                          <td style={{ padding:'10px 12px', textAlign:'right',
                            color: 'var(--text-secondary)' }}>{fmt(row.produk_terjual)}</td>
                          <td style={{ padding:'10px 12px', textAlign:'right' }}>
                            <button
                              onClick={() => setFilterSesi(
                                filterSesi === row.jadwal_sesi ? '' : row.jadwal_sesi
                              )}
                              style={{ fontSize:11, padding:'3px 10px',
                                borderRadius:6, border:'1px solid var(--border-default)',
                                background: filterSesi===row.jadwal_sesi
                                  ? 'var(--bg-elevated)' : 'var(--bg-surface)',
                                color: 'var(--text-primary)', cursor:'pointer' }}>
                              {filterSesi===row.jadwal_sesi ? 'Reset':'Filter'}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Pagination data={perSesi}
                  halaman={halamanSesi} setHalaman={setHalamanSesi} />
              </>
            )}
          </div>
          )}

          {/* ── DETAIL DATA LENGKAP ── */}
          <div className="glass-box" style={{
            borderRadius:16, padding:20,
            boxShadow:'none' }}>
            <p style={{ margin:'0 0 16px', fontWeight:700,
              fontSize:14, color: 'var(--text-primary)' }}>
              {isShopee ? `Daftar Livestream (${filtered.length} sesi)` : `Detail Data Sesi (${filtered.length} sesi)`}
            </p>
            {filtered.length === 0 ? (
              <div style={{ textAlign:'center', padding:'40px 0', color: 'var(--text-muted)' }}>
                <p style={{ fontSize:14, margin:0 }}>
                  {isShopee ? 'Belum ada sesi untuk filter ini' : 'Belum ada data sesi'}
                </p>
              </div>
            ) : (
              <div className="table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      {(isShopee
                        ? ['Tanggal','Judul','Waktu','Durasi (Jam)','GMV','Pesanan','Penonton','Peak CCU','GPM','Live']
                        : ['Tanggal','Host','Brand','Sesi',
                        'Durasi (Jam)','GMV','GMV/Jam',
                        'Pesanan','Penonton',
                        ...(isTiktok ? ['CTR','ERR'] : []),
                        'GPM','Screenshot','Aksi']).map(h => (
                        <th key={h} style={{
                          textAlign: ['Tanggal','Host','Brand','Sesi','Judul','Waktu'].includes(h)
                            ? 'left' : 'right',
                          padding:'10px 12px', color: 'var(--text-primary)',
                          fontWeight:500, fontSize:11,
                          borderBottom:'1px solid var(--border-default)',
                          whiteSpace:'nowrap' }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {(isShopee
                      ? filtered.slice((halamanSesi-1)*BARIS, halamanSesi*BARIS)
                      : filtered.slice(0, 10)
                    ).map(row => {
                      const gmvPerJam = row.durasi_jam > 0
                        ? row.gmv / row.durasi_jam : 0
                      return (
                        <tr key={row.id}
                          style={{ borderBottom:'0.5px solid var(--border-subtle)' }}>
                          <td style={{ padding:'8px 12px', color: 'var(--text-secondary)',
                            whiteSpace:'nowrap' }}>{row.tanggal}</td>
                          <td style={{ padding:'8px 12px' }}>
                            <div style={{ display:'flex', alignItems:'center', gap:6 }}>
                              <div style={{
                                width:24, height:24, borderRadius:'50%',
                                background: 'var(--accent-primary)',
                                display:'flex', alignItems:'center',
                                justifyContent:'center', fontSize:10,
                                color: 'var(--primary-foreground)', fontWeight:700,
                              }}>
                                {(row.nama_host || '?').charAt(0)}
                              </div>
                              <span style={{ fontSize:12, fontWeight:500,
                                color: 'var(--text-primary)' }}>
                                {row.nama_host}
                              </span>
                            </div>
                          </td>
                          {!isShopee && (
                          <td style={{ padding:'8px 12px' }}>
                            <span style={{
                              fontSize:11, padding:'2px 8px', borderRadius:20,
                              background: 'var(--status-positive-bg)', color: 'var(--status-positive)', fontWeight:500,
                            }}>{row.brand || '-'}</span>
                          </td>
                          )}
                          <td style={{ padding:'8px 12px', color: 'var(--text-secondary)',
                            fontSize:11, maxWidth:160,
                            overflow:'hidden', textOverflow:'ellipsis',
                            whiteSpace:'nowrap' }}>
                            {row.jadwal_sesi}
                          </td>
                          <td style={{ padding:'8px 12px', textAlign:'right',
                            color: 'var(--text-secondary)' }}>
                            {Number(row.durasi_jam).toFixed(1)}</td>
                          <td style={{ padding:'8px 12px', textAlign:'right',
                            fontWeight:600, color: 'var(--text-primary)',
                            whiteSpace:'nowrap' }}>
                            {fmtRp(row.gmv)}</td>
                          {!isShopee && (
                          <td style={{ padding:'8px 12px', textAlign:'right',
                            color: 'var(--text-primary)', fontWeight:500,
                            whiteSpace:'nowrap' }}>
                            {fmtRp(gmvPerJam.toFixed(0))}</td>
                          )}
                          <td style={{ padding:'8px 12px', textAlign:'right',
                            color: 'var(--text-secondary)' }}>{fmt(row.pesanan)}</td>
                          <td style={{ padding:'8px 12px', textAlign:'right',
                            color: 'var(--text-secondary)' }}>{fmt(row.penonton)}</td>
                          {isShopee && (
                            <td style={{ padding:'8px 12px', textAlign:'right',
                              color: 'var(--text-secondary)' }}>{fmt(row.penonton_puncak)}</td>
                          )}
                          {isTiktok && (
                            <>
                              <td style={{ padding:'8px 12px', textAlign:'right',
                                color: 'var(--text-secondary)' }}>
                                {row.ctr_tiktok ? fmtPct(row.ctr_tiktok) : '-'}</td>
                              <td style={{ padding:'8px 12px', textAlign:'right',
                                color: 'var(--text-secondary)' }}>
                                {row.err_tiktok ? fmtPct(row.err_tiktok) : '-'}</td>
                            </>
                          )}
                          <td style={{ padding:'8px 12px', textAlign:'right',
                            color: 'var(--text-secondary)', whiteSpace:'nowrap' }}>
                            {row.gpm_tayangan ? fmtRp(row.gpm_tayangan) : '-'}</td>
                          <td style={{ padding:'8px 12px', textAlign:'center' }}>
                            {row.bukti_screenshot ? (
                              <a href={buktiScreenshotHref(row.bukti_screenshot)}
                                target="_blank" rel="noreferrer"
                                style={{ fontSize:11, color: 'var(--text-primary)',
                                  textDecoration:'none',
                                  background: 'var(--bg-elevated)',
                                  padding:'2px 8px', borderRadius:6 }}>
                                {isShopee ? 'Lihat Live' : 'Lihat'}
                              </a>
                            ) : (
                              <span style={{ fontSize:11, color: 'var(--text-muted)' }}>-</span>
                            )}
                          </td>
                          {!isShopee && (
                          <td style={{ padding:'8px 12px', textAlign:'right',
                            whiteSpace:'nowrap' }}>
                            <button onClick={() => handleEdit(row)}
                              style={{ fontSize:11, padding:'3px 10px',
                                borderRadius:6, border:'1px solid var(--border-default)',
                                background: 'var(--bg-surface)', cursor:'pointer',
                                marginRight:6, color: 'var(--text-primary)' }}>
                              Edit
                            </button>
                            <button onClick={() => handleDelete(row.id)}
                              style={{ fontSize:11, padding:'3px 10px',
                                borderRadius:6, border:'1px solid var(--status-negative)',
                                background: 'var(--status-negative-bg)', color: 'var(--status-negative)',
                                cursor:'pointer' }}>
                              Hapus
                            </button>
                          </td>
                          )}
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
                {isShopee && (
                <Pagination data={filtered}
                  halaman={halamanSesi} setHalaman={setHalamanSesi} />
                )}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )
}