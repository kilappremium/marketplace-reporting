'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'

const fmtRp = (n) => 'Rp ' + (Number(n) || 0).toLocaleString('id-ID')

const STATUS_COLOR = {
  Selesai: { bg: '#DCFCE7', text: '#166534' },
  Dikirim: { bg: '#DBEAFE', text: '#1E40AF' },
  Diproses: { bg: '#FEF3C7', text: '#92400E' },
  Dibatalkan: { bg: '#FEE2E2', text: '#991B1B' },
}

function Badge({ children, bg, color }) {
  return (
    <span style={{
      fontSize: 11, fontWeight: 600, padding: '2px 8px',
      borderRadius: 20, background: bg, color, whiteSpace: 'nowrap',
    }}>
      {children}
    </span>
  )
}

function StatusBadge({ status }) {
  const c = STATUS_COLOR[status] || { bg: '#F3F4F6', text: '#374151' }
  return <Badge bg={c.bg} color={c.text}>{status || '-'}</Badge>
}

function SourceBanner({ liveConfigured, source, liveError }) {
  const isLive = source === 'live'
  return (
    <div style={{
      marginBottom: 16, padding: '10px 14px', borderRadius: 8, fontSize: 13,
      background: isLive ? '#DCFCE7' : '#FFF7ED',
      color: isLive ? '#166534' : '#9A3412',
      border: isLive ? '1px solid #BBF7D0' : '1px solid #FED7AA',
    }}>
      {isLive ? (
        <>Sumber live: API publik Mengantar (data yang sama dengan Tracking Search).</>
      ) : (
        <>
          Mode contoh — {liveConfigured
            ? (liveError || 'API Mengantar tidak merespons.')
            : 'MENGANTAR_API_KEY belum diatur.'}
          {' '}Coba resi <b>JT6000001911</b>, <b>0419332600020061</b>, atau nama <b>Siti</b>.
        </>
      )}
    </div>
  )
}

function Timeline({ history }) {
  if (!history?.length) {
    return (
      <p style={{ fontSize: 13, color: '#999', margin: 0 }}>
        Riwayat tracking hanya muncul untuk pencarian per resi / order ID.
      </p>
    )
  }
  return (
    <ol style={{ listStyle: 'none', margin: 0, padding: 0 }}>
      {[...history].reverse().map((item, idx) => (
        <li key={`${item.date}-${idx}`} style={{
          display: 'flex', gap: 12, paddingBottom: 14,
          borderLeft: idx === 0 ? '2px solid #FF6B35' : '2px solid #FFE0CC',
          marginLeft: 6, paddingLeft: 16, position: 'relative',
        }}>
          <span style={{
            position: 'absolute', left: -5, top: 4,
            width: 8, height: 8, borderRadius: '50%',
            background: idx === 0 ? '#FF6B35' : '#FFB899',
          }} />
          <div>
            <p style={{ margin: 0, fontSize: 12, fontWeight: 600, color: '#1A1A1A' }}>
              {item.desc || item.code || 'Update'}
            </p>
            <p style={{ margin: '2px 0 0', fontSize: 11, color: '#999' }}>
              {item.date}
              {item.location ? ` · ${item.location}` : ''}
              {item.code ? ` · ${item.code}` : ''}
            </p>
          </div>
        </li>
      ))}
    </ol>
  )
}

export default function TrackingPage() {
  const [keyword, setKeyword] = useState('')
  const [trackingId, setTrackingId] = useState('')
  const [orderId, setOrderId] = useState('')
  const [courier, setCourier] = useState('')
  const [status, setStatus] = useState('')

  const [searching, setSearching] = useState(false)
  const [importing, setImporting] = useState(false)
  const [savingId, setSavingId] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const [source, setSource] = useState('mock')
  const [liveConfigured, setLiveConfigured] = useState(false)
  const [liveError, setLiveError] = useState(null)
  const [results, setResults] = useState([])
  const [selected, setSelected] = useState(null)
  const [stored, setStored] = useState([])

  const loadStored = useCallback(async () => {
    try {
      const res = await fetch('/api/mengantar/orders', { cache: 'no-store' })
      const json = await res.json()
      setStored(json.orders || [])
      if (typeof json.live_configured === 'boolean') {
        setLiveConfigured(json.live_configured)
      }
    } catch {
      /* listing is best-effort */
    }
  }, [])

  useEffect(() => {
    loadStored()
  }, [loadStored])

  async function runSearch(event) {
    event?.preventDefault?.()
    setSearching(true)
    setError('')
    setNotice('')
    try {
      const params = new URLSearchParams()
      if (trackingId.trim()) params.set('tracking_id', trackingId.trim())
      else if (orderId.trim()) params.set('order_id', orderId.trim())
      else if (keyword.trim()) params.set('keyword', keyword.trim())
      if (courier) params.set('courier', courier)
      if (status) params.set('status', status)

      const res = await fetch(`/api/mengantar/search?${params}`, { cache: 'no-store' })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Gagal mencari.')

      setSource(json.source || 'mock')
      setLiveConfigured(Boolean(json.live_configured))
      setLiveError(json.live_error || null)
      setResults(json.orders || [])
      setSelected((json.orders && json.orders[0]) || null)
      if (!(json.orders || []).length) {
        setNotice('Tidak ada kiriman yang cocok.')
      }
    } catch (err) {
      setError(err.message || 'Gagal mencari.')
      setResults([])
      setSelected(null)
    } finally {
      setSearching(false)
    }
  }

  async function importLatest() {
    setImporting(true)
    setError('')
    setNotice('')
    try {
      const res = await fetch('/api/mengantar/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ auto: true, size: 50 }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Gagal impor.')
      if (json.fetch?.source) setSource(json.fetch.source)
      if (json.fetch?.live_error) setLiveError(json.fetch.live_error)
      setLiveConfigured(Boolean(json.live_configured))
      setStored(json.orders || [])
      setNotice(
        `Impor otomatis: ${json.created} baru, ${json.updated} diperbarui` +
        (json.penjualan_inserted
          ? `, ${json.penjualan_inserted} masuk ke tabel penjualan.`
          : '. Tersimpan di daftar tracking (Supabase penjualan belum tersedia).'),
      )
    } catch (err) {
      setError(err.message || 'Gagal impor.')
    } finally {
      setImporting(false)
    }
  }

  async function saveOne(order) {
    const key = order.order_id || order.tracking_id
    setSavingId(key)
    setError('')
    setNotice('')
    try {
      const res = await fetch('/api/mengantar/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orders: [order.raw || order],
          writePenjualan: true,
        }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan.')
      setStored(json.orders || [])
      const inserted = json.penjualan_inserted > 0
      setNotice(
        inserted
          ? `Pesanan ${key} disimpan dan diinput ke penjualan.`
          : `Pesanan ${key} disimpan di tracking.` +
            (json.store === 'memory'
              ? ' (mode lokal — setel Supabase untuk menulis ke tabel penjualan)'
              : ''),
      )
    } catch (err) {
      setError(err.message || 'Gagal menyimpan.')
    } finally {
      setSavingId('')
    }
  }

  const storedIds = useMemo(() => {
    const set = new Set()
    stored.forEach((o) => {
      if (o.order_id) set.add(o.order_id)
      if (o.tracking_id) set.add(o.tracking_id)
    })
    return set
  }, [stored])

  const inputStyle = {
    padding: '8px 12px', borderRadius: 8, border: '1px solid #FFD4B8',
    fontSize: 13, color: '#1A1A1A', background: '#fff', outline: 'none',
    width: 'auto', minWidth: 0, boxSizing: 'border-box',
  }

  return (
    <div style={{ maxWidth: 1200, margin: '0 auto', fontFamily: 'sans-serif' }}>
      <div style={{
        display: 'flex', justifyContent: 'space-between',
        alignItems: 'flex-start', gap: 12, marginBottom: 16, flexWrap: 'wrap',
      }}>
        <div>
          <p style={{ margin: 0, fontSize: 20, fontWeight: 700, color: '#1A1A1A' }}>
            Tracking & Input Pesanan
          </p>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: '#999' }}>
            Cari kiriman Mengantar (resi, order ID, atau nama), lalu input otomatis ke pesanan Kilap.
          </p>
        </div>
        <button
          type="button"
          onClick={importLatest}
          disabled={importing}
          style={{
            padding: '8px 18px', borderRadius: 8, fontSize: 13, fontWeight: 600,
            cursor: importing ? 'default' : 'pointer', border: 'none',
            background: importing ? '#FFD4B8' : 'linear-gradient(135deg,#FF6B35,#FF8C00)',
            color: '#fff',
          }}
        >
          {importing ? 'Mengimpor...' : '⬇ Impor otomatis pesanan terbaru'}
        </button>
      </div>

      <SourceBanner
        liveConfigured={liveConfigured}
        source={source}
        liveError={liveError}
      />

      {notice && (
        <div style={{
          marginBottom: 16, padding: '10px 14px', borderRadius: 8, fontSize: 13,
          background: '#DCFCE7', color: '#166534', border: '1px solid #BBF7D0',
        }}>
          {notice}
        </div>
      )}
      {error && (
        <div style={{
          marginBottom: 16, padding: '10px 14px', borderRadius: 8, fontSize: 13,
          background: '#FEE2E2', color: '#991B1B', border: '1px solid #FECACA',
        }}>
          {error}
        </div>
      )}

      <form
        onSubmit={runSearch}
        style={{
          background: '#fff', border: '1px solid #FFE0CC', borderRadius: 12,
          padding: '14px 18px', marginBottom: 20,
          boxShadow: '0 1px 4px rgba(255,100,0,0.06)',
        }}
      >
        <p style={{ margin: '0 0 12px', fontSize: 12, fontWeight: 600, color: '#FF8C00' }}>
          Pencarian kiriman (seperti Tracking Search Mengantar)
        </p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
          <input
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="Nama / resi / order ID"
            style={{ ...inputStyle, flex: '1 1 220px', minWidth: 180 }}
          />
          <input
            value={trackingId}
            onChange={(e) => setTrackingId(e.target.value)}
            placeholder="Nomor resi (tracking_id)"
            style={{ ...inputStyle, flex: '1 1 180px', minWidth: 160 }}
          />
          <input
            value={orderId}
            onChange={(e) => setOrderId(e.target.value)}
            placeholder="Order ID Mengantar"
            style={{ ...inputStyle, flex: '1 1 160px', minWidth: 140 }}
          />
          <select value={courier} onChange={(e) => setCourier(e.target.value)} style={{ ...inputStyle, flex: '0 0 140px' }}>
            <option value="">Semua kurir</option>
            {['JNE', 'JT', 'SiCepat', 'spx', 'lion', 'iDexpress', 'Sap'].map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <select value={status} onChange={(e) => setStatus(e.target.value)} style={{ ...inputStyle, flex: '0 0 170px' }}>
            <option value="">Semua status</option>
            {['DELIVERED', 'ON DELIVERY', 'PENDING PICKUP', 'RTS'].map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <button
            type="submit"
            disabled={searching}
            style={{
              padding: '8px 18px', borderRadius: 8, fontSize: 13, fontWeight: 600,
              cursor: searching ? 'default' : 'pointer', border: 'none',
              background: searching ? '#FFD4B8' : 'linear-gradient(135deg,#FF6B35,#FF8C00)',
              color: '#fff', flex: '0 0 auto', width: 'auto',
            }}
          >
            {searching ? 'Mencari...' : 'Cari'}
          </button>
        </div>
      </form>

      <div className="tracking-split" style={{
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 1.2fr) minmax(280px, 0.8fr)',
        gap: 16,
        marginBottom: 24,
      }}>
        <div style={{
          background: '#fff', border: '1px solid #FFE0CC', borderRadius: 12,
          padding: 16, boxShadow: '0 1px 4px rgba(255,100,0,0.06)', minHeight: 280,
        }}>
          <p style={{ margin: '0 0 12px', fontWeight: 700, fontSize: 14 }}>
            Hasil pencarian ({results.length})
          </p>
          {results.length === 0 ? (
            <p style={{ color: '#999', fontSize: 13 }}>
              Belum ada hasil. Isi kata kunci lalu klik Cari, atau impor otomatis pesanan terbaru.
            </p>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                <thead>
                  <tr style={{ background: '#FFF3ED' }}>
                    {['Resi', 'Order', 'Penerima', 'Kurir', 'Status', ''].map((h) => (
                      <th key={h} style={{
                        padding: '8px 10px', color: '#FF6B35', fontWeight: 500,
                        textAlign: 'left', borderBottom: '1px solid #FFE0CC',
                      }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {results.map((row) => {
                    const active = selected && (
                      selected.order_id === row.order_id ||
                      selected.tracking_id === row.tracking_id
                    )
                    const saved = storedIds.has(row.order_id) || storedIds.has(row.tracking_id)
                    return (
                      <tr
                        key={row.order_id || row.tracking_id}
                        onClick={() => setSelected(row)}
                        style={{
                          cursor: 'pointer',
                          background: active ? '#FFF8F5' : 'transparent',
                          borderBottom: '0.5px solid #FFF3ED',
                        }}
                      >
                        <td style={{ padding: '8px 10px', fontFamily: 'monospace' }}>
                          {row.tracking_id || '-'}
                        </td>
                        <td style={{ padding: '8px 10px' }}>{row.order_id || '-'}</td>
                        <td style={{ padding: '8px 10px' }}>
                          <div style={{ fontWeight: 600 }}>{row.receiver_name || '-'}</div>
                          <div style={{ color: '#999' }}>{row.receiver_city}</div>
                        </td>
                        <td style={{ padding: '8px 10px' }}>{row.courier_label}</td>
                        <td style={{ padding: '8px 10px' }}>
                          <StatusBadge status={row.status_label} />
                        </td>
                        <td style={{ padding: '8px 10px' }}>
                          {saved ? (
                            <Badge bg="#DCFCE7" color="#166534">Tersimpan</Badge>
                          ) : (
                            <button
                              type="button"
                              onClick={(e) => { e.stopPropagation(); saveOne(row) }}
                              disabled={savingId === (row.order_id || row.tracking_id)}
                              style={{
                                padding: '4px 10px', borderRadius: 6, fontSize: 11,
                                fontWeight: 600, border: '1px solid #FFB899',
                                background: '#FFF3ED', color: '#FF6B35', cursor: 'pointer',
                              }}
                            >
                              Input
                            </button>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div style={{
          background: '#fff', border: '1px solid #FFE0CC', borderRadius: 12,
          padding: 16, boxShadow: '0 1px 4px rgba(255,100,0,0.06)',
        }}>
          <p style={{ margin: '0 0 12px', fontWeight: 700, fontSize: 14 }}>
            Detail tracking
          </p>
          {!selected ? (
            <p style={{ color: '#999', fontSize: 13 }}>Pilih baris di kiri untuk melihat riwayat.</p>
          ) : (
            <>
              <p style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>{selected.goods_desc || 'Paket'}</p>
              <p style={{ margin: '4px 0 12px', fontSize: 12, color: '#999' }}>
                {selected.tracking_id || 'Belum ada resi'} · {selected.order_id}
              </p>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
                <StatusBadge status={selected.status_label} />
                <Badge bg="#FFF0E6" color="#993C1D">{selected.courier_label}</Badge>
                {selected.is_cod && <Badge bg="#FEF3C7" color="#92400E">COD {fmtRp(selected.cod_amount)}</Badge>}
              </div>
              <p style={{ margin: '0 0 4px', fontSize: 13 }}>
                {selected.receiver_name} · {selected.receiver_phone}
              </p>
              <p style={{ margin: '0 0 12px', fontSize: 12, color: '#666' }}>
                {[selected.receiver_address, selected.receiver_city, selected.receiver_region]
                  .filter(Boolean).join(', ')}
              </p>
              <p style={{ margin: '0 0 16px', fontSize: 13, fontWeight: 600 }}>
                Nilai barang {fmtRp(selected.goods_amount)}
                {selected.shipping_fee ? ` · Ongkir ${fmtRp(selected.shipping_fee)}` : ''}
              </p>
              <Timeline history={selected.history} />
              <button
                type="button"
                onClick={() => saveOne(selected)}
                disabled={Boolean(savingId)}
                style={{
                  marginTop: 16, width: '100%', padding: '10px 0', borderRadius: 8,
                  border: 'none', fontWeight: 600, fontSize: 13, color: '#fff',
                  background: 'linear-gradient(135deg,#FF6B35,#FF8C00)',
                  cursor: 'pointer',
                }}
              >
                {storedIds.has(selected.order_id) || storedIds.has(selected.tracking_id)
                  ? 'Perbarui & input ulang'
                  : 'Simpan & input ke pesanan'}
              </button>
            </>
          )}
        </div>
      </div>

      <div style={{
        background: '#fff', border: '1px solid #FFE0CC', borderRadius: 12,
        padding: 20, boxShadow: '0 1px 4px rgba(255,100,0,0.06)',
      }}>
        <div style={{
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          marginBottom: 12, gap: 8, flexWrap: 'wrap',
        }}>
          <p style={{ margin: 0, fontWeight: 700, fontSize: 14 }}>
            Pesanan tersimpan ({stored.length})
          </p>
          <Link href="/input" style={{ fontSize: 12, color: '#FF6B35', fontWeight: 600 }}>
            Lihat form Input Data →
          </Link>
        </div>
        {stored.length === 0 ? (
          <p style={{ color: '#999', fontSize: 13, margin: 0 }}>
            Belum ada pesanan yang diimpor. Cari lalu klik Input, atau gunakan impor otomatis.
          </p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead>
                <tr style={{ background: '#FFF3ED' }}>
                  {['Tanggal', 'Resi', 'Produk', 'Penerima', 'Kurir', 'Nilai', 'Status', 'Penjualan'].map((h) => (
                    <th key={h} style={{
                      padding: '8px 10px', color: '#FF6B35', fontWeight: 500,
                      textAlign: 'left', borderBottom: '1px solid #FFE0CC',
                    }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {stored.map((row) => (
                  <tr key={row.order_id || row.tracking_id} style={{ borderBottom: '0.5px solid #FFF3ED' }}>
                    <td style={{ padding: '7px 10px', color: '#666', whiteSpace: 'nowrap' }}>
                      {(row.created_at_source || row.imported_at || '').slice(0, 10) || '-'}
                    </td>
                    <td style={{ padding: '7px 10px', fontFamily: 'monospace' }}>{row.tracking_id || '-'}</td>
                    <td style={{ padding: '7px 10px', fontWeight: 500 }}>{row.goods_desc || '-'}</td>
                    <td style={{ padding: '7px 10px' }}>{row.receiver_name || '-'}</td>
                    <td style={{ padding: '7px 10px' }}>{row.courier_label || row.courier}</td>
                    <td style={{ padding: '7px 10px', whiteSpace: 'nowrap' }}>{fmtRp(row.goods_amount)}</td>
                    <td style={{ padding: '7px 10px' }}><StatusBadge status={row.status_label} /></td>
                    <td style={{ padding: '7px 10px' }}>
                      {row.penjualan_imported
                        ? <Badge bg="#DCFCE7" color="#166534">Masuk</Badge>
                        : <Badge bg="#F3F4F6" color="#6B7280">Lokal</Badge>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <style>{`
        @media (max-width: 860px) {
          .tracking-split { grid-template-columns: 1fr !important; }
        }
      `}</style>
    </div>
  )
}
