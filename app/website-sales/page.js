'use client'
import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'
import {
  lastDayOfMonth,
  previousComparisonRange,
} from '../../lib/marketplace/pengunjungPeriode'
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer
} from 'recharts'

const CHANNEL = 'Shopify'

const fmtRp  = n => 'Rp ' + (Number(n)||0).toLocaleString('id-ID')
const fmt    = n => (Number(n)||0).toLocaleString('id-ID')
const fmtPct = n => (Number(n)||0).toFixed(2) + '%'
const sum    = (arr, f) => arr.reduce((a,b) => a+(Number(b[f])||0), 0)
const growthPct = (curr, prev) => prev > 0 ? ((curr-prev)/prev*100) : 0

function todayWib() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' })
}

function previousMonthStartIso(today) {
  const [year, month] = String(today).slice(0, 7).split('-').map(Number)
  const prevMonth = month === 1 ? 12 : month - 1
  const prevYear = month === 1 ? year - 1 : year
  return `${prevYear}-${String(prevMonth).padStart(2, '0')}-01`
}

function isShopifyRow(row) {
  const channel = String(row?.channel || '')
  const source = String(row?.source || '')
  return channel === CHANNEL || source === 'shopify_api'
}

function GrowthBadge({ value, light, lowerIsBetter }) {
  const n = Number(value) || 0
  const up = n >= 0
  const good = lowerIsBetter ? n <= 0 : n >= 0
  return (
    <span style={{
      fontSize:11, fontWeight:600, padding:'2px 8px',
      borderRadius:20, display:'inline-flex',
      alignItems:'center', gap:3,
      background: light
        ? (good ? 'rgba(255,255,255,0.25)' : 'rgba(0,0,0,0.15)')
        : (good ? '#DCFCE7' : '#FEE2E2'),
      color: light ? '#fff' : (good ? '#166534' : '#991B1B'),
    }}>
      {up ? '▲' : '▼'} {Math.abs(n).toFixed(1)}%
      <span style={{ fontWeight:400, opacity:0.75, fontSize:10 }}>
        vs periode sblm
      </span>
    </span>
  )
}

function MetricCard({ label, value, growth, sub, highlight, warning, lowerIsBetter }) {
  return (
    <div style={{
      background: highlight
        ? 'linear-gradient(135deg,#96BF48,#5E8E3E)' : '#fff',
      border: warning ? '1px solid #FECACA'
        : highlight ? 'none' : '1px solid #D9F99D',
      borderRadius:12, padding:'16px 18px',
      boxShadow:'0 2px 8px rgba(94,142,62,0.08)',
    }}>
      <p style={{ margin:'0 0 4px', fontSize:12, fontWeight:500,
        color: highlight ? 'rgba(255,255,255,0.8)' : '#999' }}>
        {label}
      </p>
      <p style={{ margin:'0 0 8px', fontSize:22, fontWeight:700,
        lineHeight:1.2,
        color: highlight ? '#fff' : warning ? '#DC2626' : '#1A1A1A' }}>
        {value}
      </p>
      {growth !== undefined && (
        <GrowthBadge value={growth} light={highlight} lowerIsBetter={lowerIsBetter} />
      )}
      {sub && (
        <p style={{ margin:'4px 0 0', fontSize:10,
          color: highlight ? 'rgba(255,255,255,0.7)' : '#bbb' }}>
          {sub}
        </p>
      )}
    </div>
  )
}

export default function WebsiteSalesPage() {
  const [allData, setAllData]         = useState([])
  const [loading, setLoading]         = useState(true)
  const [error, setError]             = useState('')
  const [filterStart, setFilterStart] = useState(() => previousMonthStartIso(todayWib()))
  const [filterEnd, setFilterEnd]     = useState(() => todayWib())
  const [filterBrand, setFilterBrand] = useState('')
  const [rowLimit, setRowLimit]       = useState('100')
  const [syncLoading, setSyncLoading] = useState(false)
  const [syncMsg, setSyncMsg]         = useState('')

  useEffect(() => {
    fetchAll()
  }, [])

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    if (params.get('shopify') === 'connected') {
      setSyncMsg('✅ Toko Shopify terhubung. Klik Sync Shopify Sales untuk menarik pesanan.')
    }
  }, [])

  async function fetchAll() {
    setLoading(true)
    setError('')
    const today = todayWib()

    try {
      const { data, error: penjualanError } = await supabase
        .from('penjualan_harian')
        .select('*')
        .or('channel.eq.Shopify,source.eq.shopify_api')
        .gte('tanggal', '2026-01-01')
        .lte('tanggal', today)
        .order('tanggal', { ascending: false })

      if (penjualanError) throw new Error(penjualanError.message)
      setAllData((data || []).filter(isShopifyRow))
    } catch (err) {
      setError(err.message || 'Gagal memuat Website Sales Report.')
      setAllData([])
    } finally {
      setLoading(false)
    }
  }

  async function handleSyncShopify() {
    setSyncLoading(true)
    setSyncMsg('')
    try {
      const res = await fetch('/api/marketplace/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: 'shopify',
          dateStart: filterStart || previousMonthStartIso(todayWib()),
          dateEnd: filterEnd || todayWib(),
        }),
      })
      const json = await res.json()
      if (json.error) throw new Error(json.error)
      setSyncMsg(`✅ Sync Shopify berhasil · ${json.synced_days || 0} hari · ${json.total_orders || 0} pesanan · ${json.inserted_rows || 0} insert / ${json.updated_rows || 0} update`)
      await fetchAll()
    } catch (err) {
      setSyncMsg(`❌ Gagal sync Shopify: ${err.message}`)
    }
    setSyncLoading(false)
  }

  const brandOptions = [...new Set(allData.map(r => r.brand).filter(Boolean))].sort()
  const today = new Date()
  const bulanIni = `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}`
  const bulanTampil = (() => {
    const dates = allData.map(r => r.tanggal).filter(Boolean).sort()
    if (dates.some(d => d.startsWith(bulanIni))) return bulanIni
    const latest = dates[dates.length - 1]
    return latest ? String(latest).slice(0, 7) : bulanIni
  })()
  const todayStr = todayWib()
  const activeRange = filterStart && filterEnd
    ? { start: filterStart, end: filterEnd }
    : {
        start: `${bulanTampil}-01`,
        end: bulanTampil === bulanIni ? todayStr : lastDayOfMonth(bulanTampil),
      }
  const prevRange = previousComparisonRange(activeRange.start, activeRange.end)

  function applyFilters(arr, start, end) {
    return arr.filter(r => {
      if (!isShopifyRow(r) || !r.tanggal) return false
      if (start && end) {
        if (r.tanggal < start || r.tanggal > end) return false
      } else if (!r.tanggal.startsWith(bulanTampil)) {
        return false
      }
      if (filterBrand && r.brand !== filterBrand) return false
      return true
    })
  }

  function applyFiltersPrev(arr) {
    if (!prevRange) return []
    return arr.filter(r => {
      if (!isShopifyRow(r) || !r.tanggal) return false
      if (r.tanggal < prevRange.start || r.tanggal > prevRange.end) return false
      if (filterBrand && r.brand !== filterBrand) return false
      return true
    })
  }

  const filtered     = applyFilters(allData, filterStart, filterEnd)
  const filteredPrev = applyFiltersPrev(allData)

  const totalGmv        = sum(filtered, 'omzet')
  const prevGmv         = sum(filteredPrev, 'omzet')
  const pesananMasuk    = sum(filtered, 'pesanan_masuk')
  const prevPesanan     = sum(filteredPrev, 'pesanan_masuk')
  const produkTerjual   = sum(filtered, 'jumlah_produk_terjual')
  const prevProduk      = sum(filteredPrev, 'jumlah_produk_terjual')
  const pesananBatal    = sum(filtered, 'pesanan_batal')
  const prevBatal       = sum(filteredPrev, 'pesanan_batal')
  const omzetBatal      = sum(filtered, 'omzet_batal')
  const prevOmzetBatal  = sum(filteredPrev, 'omzet_batal')
  const aovOrder        = pesananMasuk > 0 ? totalGmv / pesananMasuk : 0
  const prevAov         = prevPesanan > 0 ? prevGmv / prevPesanan : 0
  const cancelRate      = pesananMasuk > 0 ? (pesananBatal / pesananMasuk) * 100 : 0
  const prevCancelRate  = prevPesanan > 0 ? (prevBatal / prevPesanan) * 100 : 0

  const grafikData = [...filtered]
    .sort((a, b) => String(a.tanggal || '').localeCompare(String(b.tanggal || '')))
    .map(r => ({
      label: String(r.tanggal || '').slice(5),
      omzet: Number(r.omzet) || 0,
    }))

  const visibleRows = rowLimit === 'all'
    ? filtered
    : filtered.slice(0, Number(rowLimit) || 100)

  const hasSalesData = allData.length > 0
  const tglLabel = new Date().toLocaleDateString('id-ID', {
    weekday:'long', year:'numeric', month:'long', day:'numeric'
  })
  const periodeLabel = filterStart && filterEnd
    ? `${filterStart} s/d ${filterEnd}`
    : bulanTampil === bulanIni
      ? `Bulan ini (${bulanIni})`
      : `Data terakhir (${bulanTampil})`
  const compareLabel = prevRange
    ? `${prevRange.start} s/d ${prevRange.end}`
    : ''

  const fmtAxis = v => {
    if (v >= 1000000000) return (v/1000000000).toFixed(1)+'M'
    if (v >= 1000000) return (v/1000000).toFixed(0)+'jt'
    if (v >= 1000) return (v/1000).toFixed(0)+'rb'
    return v
  }

  return (
    <div style={{ maxWidth:1200, margin:'0 auto', fontFamily:'sans-serif' }}>
      <div style={{ display:'flex', justifyContent:'space-between',
        alignItems:'center', marginBottom:20, flexWrap:'wrap', gap:10 }}>
        <div>
          <p style={{ margin:0, fontSize:20, fontWeight:700, color:'#1A1A1A' }}>
            Website Sales Report
          </p>
          <p style={{ margin:0, fontSize:12, color:'#999' }}>
            📅 {tglLabel} · Channel Shopify
          </p>
        </div>
        <div style={{ display:'flex', gap:8, flexWrap:'wrap' }}>
          <a href="/shopify-connect"
            style={{
              padding:'8px 18px', borderRadius:8, fontSize:13, fontWeight:600,
              textDecoration:'none', border:'1.5px solid #96BF48',
              background:'#fff', color:'#3D5A1F',
              display:'flex', alignItems:'center', gap:6,
            }}>
            Hubungkan Shopify
          </a>
          <button onClick={handleSyncShopify} disabled={syncLoading}
            style={{
              padding:'8px 18px', borderRadius:8, fontSize:13, fontWeight:600,
              cursor: syncLoading ? 'default' : 'pointer', border:'1.5px solid #96BF48',
              background: syncLoading ? '#E5E7EB' : '#F3F8E8', color:'#3D5A1F',
              display:'flex', alignItems:'center', gap:6,
            }}>
            {syncLoading ? 'Mensinkronkan...' : '🔄 Sync Shopify Sales'}
          </button>
        </div>
      </div>

      {syncMsg && (
        <div style={{
          marginBottom:16, padding:'10px 14px', borderRadius:8, fontSize:13,
          background: syncMsg.startsWith('✅') ? '#DCFCE7' : '#FEE2E2',
          color: syncMsg.startsWith('✅') ? '#166534' : '#991B1B',
          border: syncMsg.startsWith('✅') ? '1px solid #BBF7D0' : '1px solid #FECACA',
        }}>
          {syncMsg}
        </div>
      )}

      <div style={{ background:'#fff', border:'1px solid #D9F99D',
        borderRadius:12, padding:'14px 18px', marginBottom:20,
        display:'flex', alignItems:'center', gap:10, flexWrap:'wrap',
        boxShadow:'0 1px 4px rgba(94,142,62,0.06)' }}>
        <span style={{ fontSize:12, color:'#5E8E3E', fontWeight:600,
          whiteSpace:'nowrap' }}>Periode:</span>
        <input type="date" value={filterStart}
          onChange={e => setFilterStart(e.target.value)}
          style={{ padding:'6px 10px', borderRadius:8,
            border:'1px solid #D9F99D', fontSize:12, color:'#1A1A1A',
            background:'#fff', outline:'none' }} />
        <span style={{ fontSize:12, color:'#ccc' }}>—</span>
        <input type="date" value={filterEnd}
          onChange={e => setFilterEnd(e.target.value)}
          style={{ padding:'6px 10px', borderRadius:8,
            border:'1px solid #D9F99D', fontSize:12, color:'#1A1A1A',
            background:'#fff', outline:'none' }} />

        {(() => {
          const todayIso = todayWib()
          const bulanIniStart = `${todayIso.slice(0, 7)}-01`
          const bulanLaluStart = previousMonthStartIso(todayIso)
          const bulanLaluEnd = lastDayOfMonth(bulanLaluStart.slice(0, 7))
          const presets = [
            { id: 'last', label: 'Bulan kemarin', start: bulanLaluStart, end: bulanLaluEnd },
            { id: 'this', label: 'Bulan ini', start: bulanIniStart, end: todayIso },
            { id: 'both', label: '2 bulan', start: bulanLaluStart, end: todayIso },
          ]
          return presets.map((preset) => {
            const active = filterStart === preset.start && filterEnd === preset.end
            return (
              <button key={preset.id} type="button"
                onClick={() => { setFilterStart(preset.start); setFilterEnd(preset.end) }}
                style={{
                  padding:'5px 10px', borderRadius:20, fontSize:11, fontWeight:600,
                  cursor:'pointer',
                  border: active ? '1px solid #5E8E3E' : '1px solid #D9F99D',
                  background: active ? '#5E8E3E' : '#F7FEE7',
                  color: active ? '#fff' : '#3D5A1F',
                }}>
                {preset.label}
              </button>
            )
          })
        })()}

        <span style={{ fontSize:12, color:'#5E8E3E', fontWeight:600,
          whiteSpace:'nowrap', marginLeft:8 }}>Brand:</span>
        <select value={filterBrand}
          onChange={e => setFilterBrand(e.target.value)}
          style={{ padding:'6px 10px', borderRadius:8,
            border:'1px solid #D9F99D', fontSize:12, color:'#1A1A1A',
            background:'#fff', outline:'none' }}>
          <option value="">Semua Brand</option>
          {brandOptions.map(b => (
            <option key={b} value={b}>{b}</option>
          ))}
        </select>

        {(filterStart !== previousMonthStartIso(todayWib()) || filterEnd !== todayWib() || filterBrand) && (
          <button onClick={() => {
            setFilterStart(previousMonthStartIso(todayWib()))
            setFilterEnd(todayWib())
            setFilterBrand('')
          }}
            style={{ padding:'6px 12px', borderRadius:8, fontSize:12,
              border:'1px solid #D9F99D', background:'#F7FEE7',
              color:'#3D5A1F', cursor:'pointer', whiteSpace:'nowrap' }}>
            ✕ Reset semua
          </button>
        )}

        <span style={{ fontSize:11, color:'#84A15B',
          whiteSpace:'nowrap', marginLeft:'auto' }}>
          {periodeLabel}{compareLabel ? ` · vs ${compareLabel}` : ''}
        </span>
      </div>

      {loading ? (
        <div style={{ textAlign:'center', padding:'60px 0' }}>
          <div style={{
            width:40, height:40, borderRadius:'50%',
            border:'3px solid #D9F99D', borderTop:'3px solid #96BF48',
            animation:'spin 1s linear infinite', margin:'0 auto 12px',
          }} />
          <p style={{ color:'#999' }}>Memuat data Shopify...</p>
          <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
        </div>
      ) : error ? (
        <div style={{
          textAlign:'center', padding:'48px 20px',
          background:'#FEF2F2', border:'1px solid #FECACA', borderRadius:12,
        }}>
          <p style={{ margin:'0 0 8px', fontSize:16, fontWeight:600, color:'#991B1B' }}>
            Gagal memuat Website Sales Report
          </p>
          <p style={{ margin:'0 0 16px', fontSize:13, color:'#B91C1C' }}>
            {error}
          </p>
          <button onClick={fetchAll}
            style={{
              padding:'10px 20px', borderRadius:8, fontSize:13, fontWeight:600,
              cursor:'pointer', border:'none',
              background:'#96BF48', color:'#1A1A1A',
            }}>
            Coba lagi
          </button>
        </div>
      ) : !hasSalesData ? (
        <div style={{
          textAlign:'center', padding:'64px 20px',
          background:'#fff', border:'1px dashed #D9F99D', borderRadius:12,
        }}>
          <p style={{ margin:'0 0 8px', fontSize:16, fontWeight:600, color:'#1A1A1A' }}>
            Belum ada penjualan website.
          </p>
          <p style={{ margin:'0 0 16px', fontSize:13, color:'#999' }}>
            Hubungkan toko Shopify, lalu klik Sync Shopify Sales untuk menarik pesanan ke halaman ini.
          </p>
          <div style={{ display:'flex', gap:10, justifyContent:'center', flexWrap:'wrap' }}>
            <a href="/shopify-connect"
              style={{
                padding:'10px 20px', borderRadius:8, fontSize:13, fontWeight:600,
                textDecoration:'none', border:'1.5px solid #96BF48',
                background:'#fff', color:'#3D5A1F',
              }}>
              Hubungkan Shopify
            </a>
            <button onClick={handleSyncShopify} disabled={syncLoading}
              style={{
                padding:'10px 20px', borderRadius:8, fontSize:13, fontWeight:600,
                cursor: syncLoading ? 'default' : 'pointer', border:'none',
                background:'#96BF48', color:'#1A1A1A',
              }}>
              {syncLoading ? 'Mensinkronkan...' : '🔄 Sync Shopify Sales'}
            </button>
          </div>
        </div>
      ) : (
        <>
          <div style={{ display:'flex', gap:12, marginBottom:16,
            fontSize:12, color:'#999', flexWrap:'wrap' }}>
            <span>📊 {filtered.length} baris penjualan website (Shopify)</span>
            {filterBrand && <span>· Brand: <b style={{color:'#5E8E3E'}}>{filterBrand}</b></span>}
          </div>

          <div style={{ display:'grid',
            gridTemplateColumns:'repeat(auto-fit, minmax(200px,1fr))',
            gap:14, marginBottom:24 }}>
            <MetricCard label="GMV"
              value={fmtRp(totalGmv)}
              growth={growthPct(totalGmv, prevGmv)}
              sub={`Total periode filter · ${fmt(filtered.length)} hari`}
              highlight />
            <MetricCard label="Pesanan"
              value={fmt(pesananMasuk)}
              growth={growthPct(pesananMasuk, prevPesanan)}
              sub="pesanan_harian · channel Shopify" />
            <MetricCard label="Produk Terjual"
              value={fmt(produkTerjual)}
              growth={growthPct(produkTerjual, prevProduk)}
              sub="jumlah_produk_terjual dari order Shopify" />
            <MetricCard label="AOV Order"
              value={fmtRp(aovOrder.toFixed(0))}
              growth={growthPct(aovOrder, prevAov)}
              sub={`Total omzet ÷ ${fmt(pesananMasuk)} pesanan`} />
            <MetricCard label="Cancel Rate"
              value={fmtPct(cancelRate.toFixed(2))}
              growth={growthPct(cancelRate, prevCancelRate)}
              lowerIsBetter
              warning={cancelRate > 5}
              sub={`${fmt(pesananBatal)} batal ÷ ${fmt(pesananMasuk)} pesanan`} />
            <MetricCard label="Penjualan Dibatalkan"
              value={fmtRp(omzetBatal)}
              growth={growthPct(omzetBatal, prevOmzetBatal)}
              lowerIsBetter
              warning={omzetBatal > 0}
              sub="Omzet dari pesanan yang batal · vs periode sebelumnya" />
          </div>

          {grafikData.length > 0 && (
            <div style={{ background:'#fff', border:'1px solid #D9F99D',
              borderRadius:12, padding:20, marginBottom:24,
              boxShadow:'0 2px 8px rgba(94,142,62,0.06)' }}>
              <p style={{ margin:'0 0 4px', fontWeight:700,
                fontSize:14, color:'#1A1A1A' }}>
                Tren GMV Harian
              </p>
              <p style={{ margin:'0 0 16px', fontSize:12, color:'#999' }}>
                {periodeLabel} · penjualan website Shopify
              </p>
              <ResponsiveContainer width="100%" height={260}>
                <LineChart data={grafikData}
                  margin={{ top:5, right:10, left:10, bottom:5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#F7FEE7" />
                  <XAxis dataKey="label"
                    tick={{ fontSize:11, fill:'#999' }}
                    tickLine={false}
                    axisLine={{ stroke:'#D9F99D' }} />
                  <YAxis tickFormatter={fmtAxis}
                    tick={{ fontSize:11, fill:'#999' }}
                    tickLine={false} axisLine={false} width={65} />
                  <Tooltip
                    formatter={v => ['Rp '+Number(v).toLocaleString('id-ID'),'GMV']}
                    labelFormatter={l => 'Tanggal: '+l}
                    contentStyle={{ fontSize:12, borderRadius:8,
                      border:'1px solid #D9F99D' }} />
                  <Line type="monotone" dataKey="omzet"
                    stroke="#5E8E3E" strokeWidth={2.5}
                    dot={{ r:3, fill:'#96BF48', strokeWidth:0 }}
                    activeDot={{ r:5 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}

          <div style={{ background:'#fff', border:'1px solid #D9F99D',
            borderRadius:12, padding:20,
            boxShadow:'0 1px 4px rgba(94,142,62,0.06)' }}>
            <div style={{ display:'flex', justifyContent:'space-between',
              alignItems:'center', marginBottom:16, gap:12, flexWrap:'wrap' }}>
              <p style={{ margin:0, fontWeight:700,
                fontSize:14, color:'#1A1A1A' }}>
                Detail Penjualan Website ({filtered.length} baris)
              </p>
              <label style={{ display:'flex', alignItems:'center', gap:8,
                fontSize:12, color:'#666' }}>
                Tampilkan
                <select value={rowLimit}
                  onChange={e => setRowLimit(e.target.value)}
                  style={{ padding:'6px 10px', borderRadius:8,
                    border:'1px solid #D9F99D', fontSize:12, color:'#1A1A1A',
                    background:'#fff', outline:'none' }}>
                  <option value="20">20 baris</option>
                  <option value="50">50 baris</option>
                  <option value="100">100 baris</option>
                  <option value="all">Tampilkan seluruh baris</option>
                </select>
              </label>
            </div>
            {filtered.length === 0 ? (
              <p style={{ color:'#999', fontSize:13 }}>
                Tidak ada penjualan website pada periode ini.
              </p>
            ) : (
              <div style={{ overflowX:'auto' }}>
                <table style={{ width:'100%', borderCollapse:'collapse',
                  fontSize:12 }}>
                  <thead>
                    <tr style={{ background:'#F7FEE7' }}>
                      {['Tanggal','Brand','Channel','GMV','Pesanan','Produk',
                        'Cancel Rate','Penjualan Dibatalkan','AOV'].map(h => (
                        <th key={h} style={{ padding:'8px 10px',
                          color:'#3D5A1F', fontWeight:500, fontSize:11,
                          whiteSpace:'nowrap',
                          textAlign: h==='Tanggal'||h==='Brand'||h==='Channel'
                            ? 'left' : 'right',
                          borderBottom:'1px solid #D9F99D' }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {visibleRows.map(row => (
                      <tr key={row.id || `${row.tanggal}-${row.brand || ''}`}
                        style={{ borderBottom:'0.5px solid #F7FEE7' }}>
                        <td style={{ padding:'7px 10px', color:'#666',
                          whiteSpace:'nowrap' }}>{row.tanggal}</td>
                        <td style={{ padding:'7px 10px', color:'#1A1A1A',
                          fontWeight:500 }}>{row.brand || '-'}</td>
                        <td style={{ padding:'7px 10px' }}>
                          <span style={{ fontSize:11, padding:'2px 8px',
                            borderRadius:20, fontWeight:500,
                            background:'#F3F8E8', color:'#3D5A1F' }}>
                            {row.channel || CHANNEL}
                          </span>
                        </td>
                        <td style={{ padding:'7px 10px', textAlign:'right',
                          fontWeight:600, color:'#1A1A1A', whiteSpace:'nowrap' }}>
                          {fmtRp(row.omzet)}</td>
                        <td style={{ padding:'7px 10px', textAlign:'right',
                          color:'#666' }}>{fmt(row.pesanan_masuk)}</td>
                        <td style={{ padding:'7px 10px', textAlign:'right',
                          color:'#666' }}>{fmt(row.jumlah_produk_terjual)}</td>
                        <td style={{ padding:'7px 10px', textAlign:'right',
                          color: Number(row.cancel_rate)>5 ? '#DC2626':'#666' }}>
                          {fmtPct(Number(row.cancel_rate||0).toFixed(2))}</td>
                        <td style={{ padding:'7px 10px', textAlign:'right',
                          color: Number(row.omzet_batal) > 0 ? '#DC2626' : '#666',
                          whiteSpace:'nowrap' }}>
                          {fmtRp(row.omzet_batal)}</td>
                        <td style={{ padding:'7px 10px', textAlign:'right',
                          color:'#666', whiteSpace:'nowrap' }}>
                          {fmtRp(row.aov_order)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {visibleRows.length < filtered.length && (
                  <p style={{ margin:'10px 0 0', fontSize:12,
                    color:'#999', textAlign:'center' }}>
                    Menampilkan {visibleRows.length} dari {filtered.length} baris
                  </p>
                )}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )
}
