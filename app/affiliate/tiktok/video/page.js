'use client'
import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../../../../lib/supabase'
import TiktokNav from '../../TiktokNav'
import {
  DateRangeBar,
  KpiStage,
  fmt,
  fmtRp,
  monthStartWib,
  pageShellStyle,
  parseNote,
  yesterdayWib,
} from '../TiktokAffiliateUi'
import ExportButtons, { SUMMARY_COLUMNS, summaryRow } from '../../../../components/ExportButtons'

export default function TiktokVideoPage() {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [q, setQ] = useState('')
  const [dateStart, setDateStart] = useState(monthStartWib())
  const [dateEnd, setDateEnd] = useState(yesterdayWib())
  useEffect(() => {
    let cancelled = false
    async function load() {
      setLoading(true)
      try {
        const all = []
        let from = 0
        while (true) {
          const { data, error: loadError } = await supabase
            .from('affiliate_paid')
            .select('tanggal,nama_partner,gmv,cost,items_sold,conv_rate,jumlah_konten,jumlah_live,keterangan_biaya')
            .eq('platform', 'tiktok_content')
            .gte('tanggal', dateStart)
            .lte('tanggal', dateEnd)
            .order('gmv', { ascending: false })
            .range(from, from + 999)
          if (loadError) throw loadError
          all.push(...(data || []))
          if (!data || data.length < 1000) break
          from += 1000
        }
        if (!cancelled) setRows(all)
      } catch (err) {
        if (!cancelled) setError(err.message)
      }
      if (!cancelled) setLoading(false)
    }
    load()
    return () => { cancelled = true }
  }, [dateStart, dateEnd])

  const videos = useMemo(() => {
    const map = {}
    for (const row of rows) {
      const note = parseNote(row)
      const id = row.nama_partner
      if (!map[id]) {
        map[id] = {
          id,
          type: note.type || (row.jumlah_live ? 'LIVE' : 'VIDEO'),
          creator: note.creator || '',
          product: note.product || '',
          gmv: 0,
          items: 0,
          pesanan: 0,
          tanggal: row.tanggal,
        }
      }
      map[id].gmv += Number(row.gmv) || 0
      map[id].items += Number(row.items_sold) || 0
      map[id].pesanan += Number(row.conv_rate) || 0
      if (row.tanggal < map[id].tanggal) map[id].tanggal = row.tanggal
    }
    return Object.values(map)
      .sort((a, b) => b.gmv - a.gmv)
      .filter((row) => {
        if (!q) return true
        const hay = `${row.creator} ${row.product} ${row.id}`.toLowerCase()
        return hay.includes(q.toLowerCase())
      })
  }, [rows, q])

  const dailyRows = useMemo(() => rows
    .filter((row) => {
      if (!q) return true
      const note = parseNote(row)
      const hay = `${note.creator || ''} ${note.product || ''} ${row.nama_partner || ''}`.toLowerCase()
      return hay.includes(q.toLowerCase())
    })
    .slice()
    .sort((a, b) => String(a.tanggal).localeCompare(String(b.tanggal)) || (Number(b.gmv) || 0) - (Number(a.gmv) || 0)), [rows, q])

  const videoCount = videos.filter((row) => row.type !== 'LIVE').length
  const liveCount = videos.filter((row) => row.type === 'LIVE').length
  const gmv = videos.reduce((sum, row) => sum + row.gmv, 0)

  return (
    <div className="ds-page" style={pageShellStyle()}>
      <TiktokNav />
      <div style={{
        display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap',
        alignItems: 'flex-end', margin: '4px 0 14px',
      }}>
        <div>
          <p style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>Video</p>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--accent-primary)' }}>
            Konten kreator yang menghasilkan GMV · GMT+7
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <DateRangeBar dateStart={dateStart} dateEnd={dateEnd} onStart={setDateStart} onEnd={setDateEnd}>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari kreator / produk / ID"
              style={{ height: 36, padding: '0 10px', borderRadius: 8, border: '1px solid var(--border-default)', fontSize: 13, minWidth: 200 }} />
          </DateRangeBar>
          <ExportButtons
            filename="tiktok-affiliate-video"
            sheets={[
              {
                name: 'Ringkasan',
                columns: SUMMARY_COLUMNS,
                rows: [
                  summaryRow('GMV dari kreator', gmv),
                  summaryRow('Video', videoCount),
                  summaryRow('Siaran LIVE', liveCount),
                ],
              },
              {
                name: 'Konten',
                columns: [
                  { label: 'Jenis', value: (row) => row.type === 'LIVE' ? 'Siaran LIVE' : 'Video' },
                  { label: 'ID', key: 'id' },
                  { label: 'Tanggal posting', key: 'tanggal' },
                  { label: 'Kreator', key: 'creator' },
                  { label: 'Info produk', key: 'product' },
                  { label: 'GMV dari kreator', value: (row) => Number(row.gmv) || 0 },
                  { label: 'Produk terjual', value: (row) => Number(row.items) || 0 },
                  { label: 'Pesanan', value: (row) => Number(row.pesanan) || 0 },
                  { label: 'Tayangan', value: (row) => Number(row.views) || 0 },
                ],
                rows: videos,
              },
              {
                name: 'Harian',
                columns: [
                  { label: 'Tanggal', key: 'tanggal' },
                  { label: 'Jenis', value: (row) => (parseNote(row).type === 'LIVE' || row.jumlah_live) ? 'Siaran LIVE' : 'Video' },
                  { label: 'ID', key: 'nama_partner' },
                  { label: 'Kreator', value: (row) => parseNote(row).creator || '' },
                  { label: 'Info produk', value: (row) => parseNote(row).product || '' },
                  { label: 'GMV dari kreator', value: (row) => Number(row.gmv) || 0 },
                  { label: 'Komisi', value: (row) => Number(row.cost) || 0 },
                  { label: 'Produk terjual', value: (row) => Number(row.items_sold) || 0 },
                  { label: 'Pesanan', value: (row) => Number(row.conv_rate) || 0 },
                ],
                rows: dailyRows,
              },
            ]}
            disabled={loading}
          />
        </div>
      </div>

      {error ? <p style={{ color: 'var(--status-negative)', fontSize: 13 }}>{error}</p> : null}

      <KpiStage
        lead={{ label: 'GMV dari kreator', value: fmtRp(gmv) }}
        items={[
          { label: 'Video', value: fmt(videoCount) },
          { label: 'Siaran LIVE', value: fmt(liveCount) },
        ]}
      />

      <div className="glass-box" style={{ padding: 20 }}>
        {loading ? (
          <p style={{ color: 'var(--accent-primary)', fontSize: 13 }}>Memuat video...</p>
        ) : videos.length === 0 ? (
          <p style={{ color: 'var(--accent-primary)', fontSize: 13 }}>
            Belum ada data video untuk rentang ini. Data ditarik otomatis dari Affiliate Center.
          </p>
        ) : (
          <div className="table-scroll">
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead>
                <tr style={{ background: '#FFF5F7' }}>
                  {['Informasi video', 'Tanggal posting', 'Kreator', 'Info produk', 'GMV dari kreator'].map((h) => (
                    <th key={h} style={{
                      padding: '8px 10px',
                      textAlign: h === 'GMV dari kreator' ? 'right' : 'left',
                      color: '#FE2C55', fontWeight: 600, fontSize: 11, borderBottom: '1px solid #FCE7EA',
                    }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {videos.slice(0, 200).map((row) => (
                  <tr key={row.id} style={{ borderBottom: '0.5px solid #FFF1F3' }}>
                    <td style={{ padding: '8px 10px' }}>
                      <strong>{row.type === 'LIVE' ? 'Siaran LIVE' : 'Video'}</strong>
                      <div style={{ fontSize: 11, color: 'var(--accent-primary)' }}>ID: {row.id}</div>
                    </td>
                    <td style={{ padding: '8px 10px', whiteSpace: 'nowrap' }}>{row.tanggal}</td>
                    <td style={{ padding: '8px 10px' }}>{row.creator || '—'}</td>
                    <td style={{ padding: '8px 10px' }}>{row.product || '—'}</td>
                    <td style={{ padding: '8px 10px', textAlign: 'right', whiteSpace: 'nowrap' }}>{fmtRp(row.gmv)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
