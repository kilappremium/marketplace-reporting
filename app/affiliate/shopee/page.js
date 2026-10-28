'use client'
import { useEffect, useState } from 'react'
import AmsNav from '../AmsNav'
import AmsPanel from '../AmsPanel'

export default function ShopeeAffiliatePage() {
  const [amsAuthStatus, setAmsAuthStatus] = useState(null)
  const [amsSyncing, setAmsSyncing] = useState(false)
  const [amsSyncMsg, setAmsSyncMsg] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)

  useEffect(() => {
    fetch('/api/shopee-ams-auth?action=status')
      .then((res) => res.json())
      .then(setAmsAuthStatus)
      .catch(() => {})
  }, [])

  async function syncAms() {
    setAmsSyncing(true)
    setAmsSyncMsg('')
    try {
      const res = await fetch('/api/shopee-ams-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ shopOnly: true }),
      })
      const json = await res.json()
      if (json.error) throw new Error(json.error)
      setAmsSyncMsg(`ok:${json.message || 'Sync Affiliate selesai'} · ${json.periode || ''}`)
      setRefreshKey((key) => key + 1)
    } catch (err) {
      setAmsSyncMsg(`error:${err.message}`)
    }
    setAmsSyncing(false)
  }

  return (
    <div style={{
      maxWidth: 1280,
      margin: '0 auto',
      padding: '4px 4px 40px',
      fontFamily: 'sans-serif',
      background: 'transparent',
      minHeight: '100vh',
    }}>
      <AmsNav />
      {(!amsAuthStatus?.connected || amsSyncMsg) && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
          {!amsAuthStatus?.connected && (
            <a href="/shopee-ams-auth"
              style={{
                padding: '7px 14px',
                borderRadius: 8,
                fontSize: 12,
                fontWeight: 600,
                textDecoration: 'none',
                border: '1px solid #FFD0B5',
                background: '#FFF7F2',
                color: '#EE4D2D',
              }}>
              Hubungkan API Affiliate
            </a>
          )}
          {amsAuthStatus?.connected && (
            <button type="button" onClick={syncAms} disabled={amsSyncing}
              style={{
                padding: '7px 14px',
                borderRadius: 8,
                fontSize: 12,
                fontWeight: 600,
                cursor: amsSyncing ? 'default' : 'pointer',
                border: '1px solid #E5E7EB',
                background: '#fff',
                color: '#4B5563',
              }}>
              {amsSyncing ? 'Sync...' : 'Perbarui data AMS'}
            </button>
          )}
          {amsSyncMsg && (
            <span style={{ fontSize: 12, color: amsSyncMsg.startsWith('ok:') ? '#166534' : '#991B1B' }}>
              {amsSyncMsg.replace(/^(ok|error):/, '')}
            </span>
          )}
        </div>
      )}
      <AmsPanel refreshKey={refreshKey} onSync={syncAms} syncing={amsSyncing} connected={Boolean(amsAuthStatus?.connected)} />
    </div>
  )
}
