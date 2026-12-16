'use client'

import { useEffect, useMemo, useState } from 'react'
import SubNav from '../../SubNav'
import { DataTable } from '../../../../components/dashboard'
import { formatPct, formatRp, formatRoi } from '../../../../lib/affiliate-shopee/format'

const ITEMS = [
  { href: '/affiliate-shopee/paid/deal', label: 'Deal' },
  { href: '/affiliate-shopee/paid/performa', label: 'Performa' },
  { href: '/affiliate-shopee/paid/evaluasi', label: 'Evaluasi' },
  { href: '/affiliate-shopee/paid/spending', label: 'Spending' },
]

const EMPTY = {
  username: '',
  periode_label: '',
  bulan_1: '',
  bulan_2: '',
  gmv_bulan_1: '',
  gmv_bulan_2: '',
  total_content: '',
  drive_sales: '',
}

export default function EvaluasiPage() {
  const [form, setForm] = useState(EMPTY)
  const [preview, setPreview] = useState(null)
  const [rows, setRows] = useState([])
  const [creators, setCreators] = useState([])
  const [error, setError] = useState('')
  const [note, setNote] = useState('')

  function load() {
    fetch('/api/affiliate-shopee/evaluasi', { cache: 'no-store' })
      .then((res) => res.json())
      .then((json) => {
        if (json.error) throw new Error(json.error)
        setRows(json.rows || [])
        setCreators(json.creators || [])
      })
      .catch((err) => setError(err.message))
  }

  useEffect(() => { load() }, [])

  function setField(key, value) {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  async function calc(event) {
    event?.preventDefault()
    setError('')
    const res = await fetch('/api/affiliate-shopee/evaluasi', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        preview: true,
        gmv_bulan_1: Number(form.gmv_bulan_1) || 0,
        gmv_bulan_2: Number(form.gmv_bulan_2) || 0,
        total_content: Number(form.total_content) || 0,
        drive_sales: Number(form.drive_sales) || 0,
      }),
    })
    const json = await res.json()
    if (json.error) setError(json.error)
    else setPreview(json.computed)
  }

  async function save(event) {
    event.preventDefault()
    setError('')
    setNote('')
    const res = await fetch('/api/affiliate-shopee/evaluasi', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: form.username,
        periode_label: form.periode_label,
        bulan_1: form.bulan_1,
        bulan_2: form.bulan_2,
        gmv_bulan_1: Number(form.gmv_bulan_1) || 0,
        gmv_bulan_2: Number(form.gmv_bulan_2) || 0,
        total_content: Number(form.total_content) || 0,
        drive_sales: Number(form.drive_sales) || 0,
      }),
    })
    const json = await res.json()
    if (json.error) {
      setError(json.error)
      return
    }
    setNote('Evaluasi tersimpan.')
    setPreview(json.row?.computed || null)
    load()
  }

  const computed = preview
  const passLabel = useMemo(() => {
    if (!computed) return []
    return [
      ['GMV 2 bulan', computed.pass_gmv],
      ['Productive', computed.pass_productive],
      ['Stability', computed.pass_stability],
    ]
  }, [computed])

  return (
    <>
      <SubNav items={ITEMS} />
      <h1 className="text-page-title">Evaluasi paid</h1>
      <p style={{ color: 'var(--text-muted)', fontSize: 13, marginTop: 0 }}>
        Default lulus: GMV ≥ Rp 4.000.000, productive ≥ 60%, stability ≥ 60%. Pembagi 0 dihitung 0, bukan error.
      </p>
      {error ? <p style={{ color: 'var(--status-negative)' }}>{error}</p> : null}
      {note ? <p style={{ color: 'var(--status-positive, #3d9a5f)' }}>{note}</p> : null}

      <form className="widget-card" style={{ padding: 16, marginBottom: 16 }} onSubmit={save}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 12 }}>
          <label>Username
            <input list="aff-eval-creators" value={form.username} onChange={(e) => setField('username', e.target.value)} required />
          </label>
          <label>Periode
            <input value={form.periode_label} onChange={(e) => setField('periode_label', e.target.value)} placeholder="Juni - Juli 2026" required />
          </label>
          <label>Bulan 1
            <input type="date" value={form.bulan_1} onChange={(e) => setField('bulan_1', e.target.value)} required />
          </label>
          <label>Bulan 2
            <input type="date" value={form.bulan_2} onChange={(e) => setField('bulan_2', e.target.value)} required />
          </label>
          <label>GMV bulan 1
            <input type="number" value={form.gmv_bulan_1} onChange={(e) => setField('gmv_bulan_1', e.target.value)} />
          </label>
          <label>GMV bulan 2
            <input type="number" value={form.gmv_bulan_2} onChange={(e) => setField('gmv_bulan_2', e.target.value)} />
          </label>
          <label>Total content
            <input type="number" value={form.total_content} onChange={(e) => setField('total_content', e.target.value)} />
          </label>
          <label>Drive sales
            <input type="number" value={form.drive_sales} onChange={(e) => setField('drive_sales', e.target.value)} />
          </label>
        </div>
        <datalist id="aff-eval-creators">
          {creators.map((row) => <option key={row.id} value={row.username} />)}
        </datalist>
        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          <button type="button" className="filter-toolbar-ghost" onClick={calc}>Hitung</button>
          <button type="submit" className="filter-toolbar-cta">Simpan</button>
        </div>
      </form>

      {computed ? (
        <div className="aff-kpi-row" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}>
          <article className="widget-card aff-pipeline-item">
            <p className="aff-pipe-label">Total GMV</p>
            <p className="aff-pipe-value">{formatRp(computed.total_gmv)}</p>
          </article>
          <article className="widget-card aff-pipeline-item">
            <p className="aff-pipe-label">Status</p>
            <p className="aff-pipe-value" style={{ fontSize: 16 }}>{computed.final_status}</p>
          </article>
          <article className="widget-card aff-pipeline-item">
            <p className="aff-pipe-label">Score / Level</p>
            <p className="aff-pipe-value">{computed.score} / {computed.level}</p>
          </article>
          <article className="widget-card aff-pipeline-item">
            <p className="aff-pipe-label">ROI analog</p>
            <p className="aff-pipe-value">{formatRoi(computed.avg_gmv_per_content ? computed.total_gmv / computed.avg_gmv_per_content : null)}</p>
          </article>
        </div>
      ) : null}

      {computed ? (
        <p className="widget-card aff-empty">
          Growth {formatPct(computed.growth)} · Stability {formatPct(computed.stability)} · Productive {formatPct(computed.productive_rate)}
          <br />
          {passLabel.map(([label, pass]) => `${label}: ${pass ? 'PASS' : 'FAIL'}`).join(' · ')}
          <br />
          Offer video {computed.offer_range_video || '—'} · live {computed.offer_range_live || '—'}
          <br />
          {computed.notes}
        </p>
      ) : null}

      <section className="ds-table-card">
        <header className="ds-table-head"><h2 className="widget-title">Riwayat evaluasi</h2></header>
        <DataTable
          emptyMessage="Belum ada evaluasi."
          columns={[
            { key: 'username', label: 'Creator' },
            { key: 'periode_label', label: 'Periode' },
            { key: 'total_gmv', label: 'GMV', numeric: true, render: (row) => formatRp(row.computed?.total_gmv ?? row.total_gmv) },
            { key: 'final_status', label: 'Status', render: (row) => row.computed?.final_status || row.final_status },
            { key: 'level', label: 'Level', render: (row) => row.computed?.level ?? row.benchmark_level },
            { key: 'notes', label: 'Notes', render: (row) => row.computed?.notes || row.notes || '—' },
          ]}
          rows={rows}
          getRowKey={(row) => row.id}
        />
      </section>
    </>
  )
}
