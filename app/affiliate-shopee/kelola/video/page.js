'use client'
import { useEffect, useState } from 'react'
import { FilterPill, FilterSegGroup } from '../../../../components/dashboard/filter-toolbar'

const TABS = [
  { id: '', label: 'Semua' },
  { id: 'baru', label: 'Baru' },
  { id: 'lama', label: 'Lama' },
  { id: 'none', label: 'Belum diklasifikasi' },
]

export default function KelolaVideoPage() {
  const [rows, setRows] = useState([])
  const [status, setStatus] = useState('none')
  const [error, setError] = useState('')
  const [canClassify, setCanClassify] = useState(false)

  function load() {
    const qs = new URLSearchParams({ master: '1' })
    if (status) qs.set('status', status)
    fetch(`/api/affiliate-shopee/videos?${qs}`, { cache: 'no-store' })
      .then((res) => res.json())
      .then((json) => {
        if (json.error) throw new Error(json.error)
        setRows(json.rows || [])
        setCanClassify(Boolean(json.canClassify))
      })
      .catch((err) => setError(err.message))
  }

  useEffect(() => { load() }, [status])

  async function classify(row, next) {
    const res = await fetch('/api/affiliate-shopee/videos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'status', video_id: row.id, status: next }),
    })
    const json = await res.json()
    if (!res.ok) {
      setError(json.error || 'Gagal set status')
      return
    }
    load()
  }

  return (
    <>
      <h1 className="text-page-title" style={{ margin: '0 0 8px' }}>Kelola video</h1>
      <p style={{ margin: '0 0 16px', fontSize: 13, color: 'var(--accent-primary)' }}>
        Status baru/lama hanya admin. {rows.length} video.
      </p>
      {error ? <p style={{ color: 'var(--status-negative)' }}>{error}</p> : null}
      <FilterSegGroup id="kelola-video-status" label="Status">
        {TABS.map((tab) => (
          <FilterPill key={tab.id} active={status === tab.id} onClick={() => setStatus(tab.id)}>
            {tab.label}
          </FilterPill>
        ))}
      </FilterSegGroup>
      <div className="aff-sheet-scroller" style={{ marginTop: 16 }}>
        <table className="aff-sheet-table">
          <thead>
            <tr>
              {['Username', 'Platform', 'Link', 'Status', ''].map((label) => <th key={label}>{label}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td>{row.username || '—'}</td>
                <td>{row.platform}</td>
                <td><a href={row.link_video} target="_blank" rel="noreferrer">{row.link_video}</a></td>
                <td>{row.status_video || 'Belum'}</td>
                <td>
                  {canClassify ? (
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button type="button" className="filter-toolbar-ghost" onClick={() => classify(row, 'baru')}>Baru</button>
                      <button type="button" className="filter-toolbar-ghost" onClick={() => classify(row, 'lama')}>Lama</button>
                    </div>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
