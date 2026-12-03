'use client'
import { useEffect, useState } from 'react'
import AmsNav from '../AmsNav'
import AmsPanel from '../AmsPanel'
import { useAmsFilters } from '../useAmsFilters'

export default function ShopeeAffiliatePage() {
  const { query } = useAmsFilters({ page: 'dashboard' })
  const [amsAuthStatus, setAmsAuthStatus] = useState(null)

  useEffect(() => {
    fetch('/api/shopee-ams-auth?action=status')
      .then((res) => res.json())
      .then(setAmsAuthStatus)
      .catch(() => {})
  }, [])

  return (
    <div className="ds-page" style={{ width: '100%' }}>
      <AmsNav query={query} />
      {(!amsAuthStatus?.connected) && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
          {!amsAuthStatus?.connected && (
            <a href="/shopee-ams-auth"
              style={{
                padding: '7px 14px',
                borderRadius: 8,
                fontSize: 12,
                fontWeight: 600,
                textDecoration: 'none',
                border: '1px solid var(--border-default)',
                background: 'var(--accent-soft)',
                color: 'var(--accent-primary)',
              }}>
              Hubungkan API Affiliate
            </a>
          )}
        </div>
      )}
      <AmsPanel />
    </div>
  )
}
