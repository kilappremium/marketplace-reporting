'use client'
import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import scDailyLock from '../../data/sc-daily-lock.json'

const fmtRp  = n => 'Rp ' + (Number(n)||0).toLocaleString('id-ID')
const fmt    = n => (Number(n)||0).toLocaleString('id-ID')
const fmtPct = n => (Number(n)||0).toFixed(2) + '%'
const scLockDays = scDailyLock?.days || {}

function omzetBatalOf(row) {
  const locked = scLockDays[row?.tanggal]
  if (locked && locked.omzet_batal != null) return Number(locked.omzet_batal) || 0
  return Number(row?.omzet_batal) || 0
}

function todayWib() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' })
}

export default function AnalyticsPage() {
  const [allData, setAllData] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [filterStart, setFilterStart] = useState('')
  const [filterEnd, setFilterEnd] = useState('')
  const [filterBrand, setFilterBrand] = useState('')
  const [filterChannel, setFilterChannel] = useState('')
  const [rowLimit, setRowLimit] = useState('100')

  const today = new Date()
  const bulanIni = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`

  useEffect(() => {
    let cancelled = false
    async function load() {
      setLoading(true)
      setError('')
      try {
        const { data, error: fetchError } = await supabase
          .from('penjualan_harian')
          .select('*')
          .or('source.eq.shopee_api,source.is.null,channel.neq.Shopee')
          .gte('tanggal', '2026-01-01')
          .lte('tanggal', todayWib())
          .order('tanggal', { ascending: false })
        if (fetchError) throw new Error(fetchError.message)
        if (!cancelled) setAllData(data || [])
      } catch (err) {
        if (!cancelled) {
          setError(err.message || 'Gagal memuat data analytics.')
          setAllData([])
        }
      }
      if (!cancelled) setLoading(false)
    }
    load()
    return () => { cancelled = true }
  }, [])

  const brandOptions = [...new Set(allData.map((r) => r.brand).filter(Boolean))].sort()
  const channelOptions = [...new Set(allData.map((r) => r.channel).filter(Boolean))].sort()

  const bulanTampil = (() => {
    const dates = allData.map((r) => r.tanggal).filter(Boolean).sort()
    if (dates.some((d) => d.startsWith(bulanIni))) return bulanIni
    const latest = dates[dates.length - 1]
    return latest ? String(latest).slice(0, 7) : bulanIni
  })()

  const filtered = allData.filter((r) => {
    if (!r.tanggal) return false
    if (filterStart && filterEnd) {
      if (r.tanggal < filterStart || r.tanggal > filterEnd) return false
    } else if (!r.tanggal.startsWith(bulanTampil)) {
      return false
    }
    if (filterBrand && r.brand !== filterBrand) return false
    if (filterChannel && r.channel !== filterChannel) return false
    if ((r.channel || 'Shopee') === 'Shopee') {
      const source = r.source || 'shopee_api'
      if (source !== 'shopee_api') return false
    }
    return true
  })

  const visibleRows = rowLimit === 'all'
    ? filtered
    : filtered.slice(0, Number(rowLimit) || 100)

  const periodeLabel = filterStart && filterEnd
    ? `${filterStart} s/d ${filterEnd}`
    : bulanTampil === bulanIni
      ? `Bulan ini (${bulanIni})`
      : `Data terakhir (${bulanTampil})`

  return (
    <div style={{ maxWidth: 1200, margin: '0 auto', fontFamily: 'sans-serif' }}>
      <div style={{
        background: '#fff', border: '1px solid #FFE0CC', borderRadius: 12,
        padding: '14px 18px', marginBottom: 20,
        display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap',
        boxShadow: '0 1px 4px rgba(255,100,0,0.06)',
      }}>
        <span style={{ fontSize: 12, color: '#FF8C00', fontWeight: 600, whiteSpace: 'nowrap' }}>
          Periode:
        </span>
        <input type="date" value={filterStart}
          onChange={(e) => setFilterStart(e.target.value)}
          style={{
            padding: '6px 10px', borderRadius: 8, border: '1px solid #FFD4B8',
            fontSize: 12, color: '#1A1A1A', background: '#fff', outline: 'none',
          }} />
        <span style={{ fontSize: 12, color: '#ccc' }}>—</span>
        <input type="date" value={filterEnd}
          onChange={(e) => setFilterEnd(e.target.value)}
          style={{
            padding: '6px 10px', borderRadius: 8, border: '1px solid #FFD4B8',
            fontSize: 12, color: '#1A1A1A', background: '#fff', outline: 'none',
          }} />

        <span style={{ fontSize: 12, color: '#FF8C00', fontWeight: 600, whiteSpace: 'nowrap', marginLeft: 8 }}>
          Brand:
        </span>
        <select value={filterBrand} onChange={(e) => setFilterBrand(e.target.value)}
          style={{
            padding: '6px 10px', borderRadius: 8, border: '1px solid #FFD4B8',
            fontSize: 12, color: '#1A1A1A', background: '#fff', outline: 'none',
          }}>
          <option value="">Semua Brand</option>
          {brandOptions.map((b) => <option key={b} value={b}>{b}</option>)}
        </select>

        <span style={{ fontSize: 12, color: '#FF8C00', fontWeight: 600, whiteSpace: 'nowrap' }}>
          Channel:
        </span>
        <select value={filterChannel} onChange={(e) => setFilterChannel(e.target.value)}
          style={{
            padding: '6px 10px', borderRadius: 8, border: '1px solid #FFD4B8',
            fontSize: 12, color: '#1A1A1A', background: '#fff', outline: 'none',
          }}>
          <option value="">Semua Channel</option>
          {channelOptions.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>

        {(filterStart || filterEnd || filterBrand || filterChannel) && (
          <button onClick={() => {
            setFilterStart(''); setFilterEnd('')
            setFilterBrand(''); setFilterChannel('')
          }}
            style={{
              padding: '6px 12px', borderRadius: 8, fontSize: 12,
              border: '1px solid #FFE0CC', background: '#FFF3ED',
              color: '#FF6B35', cursor: 'pointer', whiteSpace: 'nowrap',
            }}>
            ✕ Reset semua
          </button>
        )}

        <span style={{ fontSize: 11, color: '#FFB899', whiteSpace: 'nowrap', marginLeft: 'auto' }}>
          {periodeLabel}
        </span>
      </div>

      <div style={{
        background: '#fff', border: '1px solid #FFE0CC', borderRadius: 12,
        padding: 20, boxShadow: '0 1px 4px rgba(255,100,0,0.06)',
      }}>
        <div style={{
          display: 'flex', justifyContent: 'space-between',
          alignItems: 'center', marginBottom: 16, gap: 12, flexWrap: 'wrap',
        }}>
          <p style={{ margin: 0, fontWeight: 700, fontSize: 14, color: '#1A1A1A' }}>
            Detail Marketplace Report ({filtered.length} baris)
          </p>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: '#666' }}>
            Tampilkan
            <select value={rowLimit} onChange={(e) => setRowLimit(e.target.value)}
              style={{
                padding: '6px 10px', borderRadius: 8, border: '1px solid #FFD4B8',
                fontSize: 12, color: '#1A1A1A', background: '#fff', outline: 'none',
              }}>
              <option value="20">20 baris</option>
              <option value="50">50 baris</option>
              <option value="100">100 baris</option>
              <option value="all">Tampilkan seluruh baris</option>
            </select>
          </label>
        </div>

        {loading ? (
          <p style={{ color: '#999', fontSize: 13 }}>Memuat data...</p>
        ) : error ? (
          <p style={{ color: '#991B1B', fontSize: 13 }}>{error}</p>
        ) : filtered.length === 0 ? (
          <p style={{ color: '#999', fontSize: 13 }}>Belum ada data penjualan untuk periode ini.</p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead>
                <tr style={{ background: '#FFF3ED' }}>
                  {['Tanggal', 'Brand', 'Channel', 'GMV', 'Visitor', 'Pesanan', 'Cancel Rate', 'Penjualan Dibatalkan', 'AOV', 'CVR'].map((h) => (
                    <th key={h} style={{
                      padding: '8px 10px', color: '#FF6B35', fontWeight: 500, fontSize: 11,
                      whiteSpace: 'nowrap',
                      textAlign: h === 'Tanggal' || h === 'Brand' || h === 'Channel' ? 'left' : 'right',
                      borderBottom: '1px solid #FFE0CC',
                    }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visibleRows.map((row) => (
                  <tr key={row.id} style={{ borderBottom: '0.5px solid #FFF3ED' }}>
                    <td style={{ padding: '7px 10px', color: '#666', whiteSpace: 'nowrap' }}>{row.tanggal}</td>
                    <td style={{ padding: '7px 10px', color: '#1A1A1A', fontWeight: 500 }}>{row.brand || '-'}</td>
                    <td style={{ padding: '7px 10px' }}>
                      <span style={{
                        fontSize: 11, padding: '2px 8px', borderRadius: 20, fontWeight: 500,
                        background: row.channel === 'Shopee' ? '#FFF0E6'
                          : row.channel === 'Tiktok' || row.channel === 'TikTok' ? '#F0F0FF'
                          : row.channel === 'Tokopedia' ? '#E6FBF0' : '#F3F4F6',
                        color: row.channel === 'Shopee' ? '#993C1D'
                          : row.channel === 'Tiktok' || row.channel === 'TikTok' ? '#3C3489'
                          : row.channel === 'Tokopedia' ? '#0C5C2E' : '#374151',
                      }}>{row.channel}</span>
                    </td>
                    <td style={{ padding: '7px 10px', textAlign: 'right', fontWeight: 600, color: '#1A1A1A', whiteSpace: 'nowrap' }}>
                      {fmtRp(row.omzet)}
                    </td>
                    <td style={{ padding: '7px 10px', textAlign: 'right', color: '#666' }}>
                      {fmt(row.pengunjung_toko)}
                    </td>
                    <td style={{ padding: '7px 10px', textAlign: 'right', color: '#666' }}>
                      {fmt(row.pesanan_masuk)}
                    </td>
                    <td style={{
                      padding: '7px 10px', textAlign: 'right',
                      color: Number(row.cancel_rate) > 5 ? '#DC2626' : '#666',
                    }}>
                      {fmtPct(Number(row.cancel_rate || 0).toFixed(2))}
                    </td>
                    <td style={{
                      padding: '7px 10px', textAlign: 'right', whiteSpace: 'nowrap',
                      color: omzetBatalOf(row) > 0 ? '#DC2626' : '#666',
                    }}>
                      {fmtRp(omzetBatalOf(row))}
                    </td>
                    <td style={{ padding: '7px 10px', textAlign: 'right', color: '#666', whiteSpace: 'nowrap' }}>
                      {fmtRp(row.aov_order)}
                    </td>
                    <td style={{ padding: '7px 10px', textAlign: 'right', color: '#666' }}>
                      {fmtPct(Number(row.visitor_cvr || 0).toFixed(2))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {visibleRows.length < filtered.length && (
              <p style={{ margin: '10px 0 0', fontSize: 12, color: '#999', textAlign: 'center' }}>
                Menampilkan {visibleRows.length} dari {filtered.length} baris
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
