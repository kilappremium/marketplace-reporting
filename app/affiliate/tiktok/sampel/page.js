'use client'
import { useEffect, useMemo, useState } from 'react'
import TiktokNav from '../../TiktokNav'
import {
  DateRangeBar,
  KpiStage,
  SAMPLE_STATUS_LABEL,
  fmt,
  fmtRp,
  monthStartWib,
  pageShellStyle,
  yesterdayWib,
} from '../TiktokAffiliateUi'
import ExportButtons, { SUMMARY_COLUMNS, summaryRow } from '../../../../components/ExportButtons'
import { cachedFetchJson } from '../../../../lib/clientQueryCache'

const FUNNEL = [
  { key: 'PENDING', label: 'Produk / pengajuan masuk' },
  { key: 'AWAITING_SHIPMENT', label: 'Penyiapan sampel gratis' },
  { key: 'SHIPPED', label: 'Sampel yang disetujui / terkirim' },
  { key: 'CONTENT_PENDING', label: 'Konten yang diposting' },
  { key: 'COMPLETED', label: 'Penjualan yang dihasilkan' },
]

export default function TiktokSamplePage() {
  const [data, setData] = useState(null)
  const [pipeline, setPipeline] = useState(null)
  const [pipelineLoading, setPipelineLoading] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [dateStart, setDateStart] = useState(monthStartWib())
  const [dateEnd, setDateEnd] = useState(yesterdayWib())
  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError('')
    cachedFetchJson(`/api/tiktok-affiliate-samples?dateStart=${dateStart}&dateEnd=${dateEnd}`, { ttl: 90_000 })
      .then((json) => {
        if (cancelled) return
        if (json.error) throw new Error(json.error)
        setData(json)
      })
      .catch((err) => {
        if (!cancelled) setError(err.message)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => { cancelled = true }
  }, [dateStart, dateEnd])

  function loadPipeline() {
    setPipelineLoading(true)
    fetch('/api/tiktok-affiliate-samples?pipeline=1')
      .then((res) => res.json())
      .then((json) => {
        if (json.error) throw new Error(json.error)
        setPipeline(json)
      })
      .catch(() => setPipeline(null))
      .finally(() => setPipelineLoading(false))
  }

  const counts = pipeline?.statusCounts || {}
  const shipped = Number(data?.shipped) || 0
  const pipelineShipped = Number(pipeline?.pipeline_shipped) || 0
  const contentPosted = (counts.CONTENT_PENDING || 0) + (counts.COMPLETED || 0) + (counts.OPS_COMPLETED || 0)
  const funnelMax = Math.max(1, ...FUNNEL.map((row) => counts[row.key] || 0), pipelineShipped)

  const creators = useMemo(() => (
    (data?.creators || [])
      .filter((row) => Number(row.samples) > 0)
      .map((row) => ({
        nama: row.nama,
        nickname: row.nickname || '',
        followers: 0,
        gmv: row.gmv,
        requested: 0,
        shipped: Number(row.samples) || 0,
        content: 0,
      }))
      .sort((a, b) => b.shipped - a.shipped || b.gmv - a.gmv)
  ), [data])

  return (
    <div className="ds-page" style={pageShellStyle()}>
      <TiktokNav />
      <div style={{
        display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap',
        alignItems: 'flex-end', margin: '4px 0 14px',
      }}>
        <div>
          <p style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>Sampel</p>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--accent-primary)' }}>
            Affiliate Center · GMT+7 · sampel terkirim mengikuti filter tanggal
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <DateRangeBar dateStart={dateStart} dateEnd={dateEnd} onStart={setDateStart} onEnd={setDateEnd} />
          <ExportButtons
            filename="tiktok-affiliate-sampel"
            sheets={[
              {
                name: 'Ringkasan',
                columns: SUMMARY_COLUMNS,
                rows: [
                  summaryRow('GMV konten', Number(data?.contentGmv) || 0),
                  summaryRow('Sampel terkirim', shipped),
                  summaryRow('Perkiraan COGS', Number(data?.sampleCogs) || 0),
                  summaryRow('Perkiraan ongkir', Number(data?.sampleShipping) || 0),
                  summaryRow('Jumlah konten sampel', Number(data?.sampleContent) || 0),
                  summaryRow('ROI 45 hari', Number(data?.sampleRoi) || 0),
                ],
              },
              {
                name: 'Kreator',
                columns: [
                  { label: 'Kreator', key: 'nama' },
                  { label: 'Nickname', key: 'nickname' },
                  { label: 'Pengikut', value: (row) => Number(row.followers) || 0 },
                  { label: 'GMV kreator', value: (row) => Number(row.gmv) || 0 },
                  { label: 'Sampel diminta', value: (row) => Number(row.requested) || 0 },
                  { label: 'Sampel terkirim', value: (row) => Number(row.shipped) || 0 },
                  { label: 'Konten sampel', value: (row) => Number(row.content) || 0 },
                ],
                rows: creators,
              },
            ]}
            disabled={loading}
          />
        </div>
      </div>

      {error ? <p style={{ color: 'var(--status-negative)', fontSize: 13 }}>{error}</p> : null}
      {loading ? <p style={{ color: 'var(--accent-primary)', fontSize: 13 }}>Memuat sampel...</p> : null}

      <KpiStage
        hint={`${dateStart} — ${dateEnd}`}
        lead={{
          label: 'GMV konten',
          value: loading ? '…' : (Number(data?.contentGmv) > 0 ? fmtRp(data.contentGmv) : '—'),
        }}
        items={[
          { label: 'Sampel terkirim', value: loading ? '…' : (shipped > 0 ? fmt(shipped) : '—') },
          { label: 'Perkiraan COGS', value: loading ? '…' : (Number(data?.sampleCogs) > 0 ? fmtRp(data.sampleCogs) : '—'), sub: 'Perkiraan Affiliate Center' },
          { label: 'Perkiraan ongkir', value: loading ? '…' : (Number(data?.shipped) > 0 || Number(data?.sampleContent) > 0 ? fmtRp(data.sampleShipping || 0) : '—'), sub: 'Perkiraan Affiliate Center' },
          { label: 'Jumlah konten sampel', value: loading ? '…' : (Number(data?.sampleContent) > 0 ? fmt(data.sampleContent) : '—'), sub: 'Konten yang diposting dari sampel' },
          { label: 'ROI 45 hari', value: loading ? '…' : (Number(data?.sampleRoi) > 0 ? Number(data.sampleRoi).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '—'), sub: 'Seller Center · konten 45 hari' },
          { label: 'Menunggu review', value: fmt(counts.PENDING || 0), sub: 'Pipeline saat ini, bukan periode' },
          { label: 'Siap dikirim', value: fmt(counts.AWAITING_SHIPMENT || 0), sub: 'Pipeline saat ini, bukan periode' },
        ]}
      />

      <div className="ds-split" style={{ marginBottom: 16 }}>
        <div className="glass-box" style={{ padding: 16 }}>
          <p style={{ margin: '0 0 12px', fontWeight: 600, fontSize: 14 }}>Konversi corong (pipeline saat ini)</p>
          {pipeline ? FUNNEL.map((row) => {
            const n = counts[row.key] || 0
            const width = Math.max(8, Math.round((n / funnelMax) * 100))
            return (
              <div key={row.key} style={{ marginBottom: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
                  <span>{row.label}</span>
                  <strong>{fmt(n)}</strong>
                </div>
                <div style={{ height: 8, background: '#FFF1F3', borderRadius: 99 }}>
                  <div style={{
                    width: `${width}%`, height: 8, borderRadius: 99,
                    background: 'var(--accent-primary)',
                  }} />
                </div>
              </div>
            )
          }) : (
            <button type="button" onClick={loadPipeline} disabled={pipelineLoading} style={{
              border: '1px solid var(--border-default)', background: 'var(--bg-surface)', borderRadius: 8, padding: '8px 12px', cursor: 'pointer',
            }}>
              {pipelineLoading ? 'Memuat pipeline…' : 'Muat pipeline saat ini'}
            </button>
          )}
        </div>
        <div className="glass-box" style={{ padding: 16 }}>
          <p style={{ margin: '0 0 12px', fontWeight: 600, fontSize: 14 }}>Status aplikasi</p>
          {Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([status, n]) => (
            <p key={status} style={{ margin: '6px 0', fontSize: 13, color: 'var(--text-secondary)' }}>
              {SAMPLE_STATUS_LABEL[status] || status}: <strong>{fmt(n)}</strong>
            </p>
          ))}
          {!Object.keys(counts).length && !loading ? (
            <p style={{ color: 'var(--accent-primary)', fontSize: 13 }}>Pipeline saat ini terpisah dari angka periode. Muat hanya jika perlu.</p>
          ) : null}
        </div>
      </div>

      <div className="glass-box" style={{ padding: 20 }}>
        <p style={{ margin: '0 0 14px', fontWeight: 600, fontSize: 14 }}>Detail kreator</p>
        <div className="table-scroll">
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
            <thead>
              <tr style={{ background: '#FFF5F7' }}>
                {['Kreator', 'GMV kreator', 'Sampel terkirim'].map((h) => (
                  <th key={h} style={{
                    padding: '8px 10px', textAlign: h === 'Kreator' ? 'left' : 'right',
                    color: '#FE2C55', fontWeight: 600, fontSize: 11, borderBottom: '1px solid #FCE7EA',
                  }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {creators.slice(0, 80).map((row) => (
                <tr key={row.nama} style={{ borderBottom: '0.5px solid #FFF1F3' }}>
                  <td style={{ padding: '8px 10px' }}>
                    <strong>{row.nama}</strong>
                    <div style={{ fontSize: 11, color: 'var(--accent-primary)' }}>{fmt(row.followers)} pengikut</div>
                  </td>
                  <td style={{ padding: '8px 10px', textAlign: 'right' }}>{fmtRp(row.gmv)}</td>
                  <td style={{ padding: '8px 10px', textAlign: 'right' }}>{fmt(row.shipped)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
