'use client'
import { useEffect, useState } from 'react'
import { Unplug } from 'lucide-react'
import AnalyticsBoard from '../AnalyticsBoard'
import MarketplaceNav from '../MarketplaceNav'
import { EmptyState, ghostBtn, ui } from '../../../components/ui'

export default function TiktokShopMarketplacePage() {
  const [status, setStatus] = useState(null)

  useEffect(() => {
    fetch('/api/tiktok-shop-auth?action=status')
      .then((res) => res.json())
      .then(setStatus)
      .catch(() => setStatus({ connected: false }))
  }, [])

  if (status && !status.connected) {
    return (
      <div className="ds-page" style={ui.page}>
        <MarketplaceNav />
        <EmptyState
          icon={Unplug}
          title="TikTok Shop belum terhubung"
          sub="Authorize akun seller TikTok Shop. Pesanan ditarik otomatis setelah toko terhubung."
          action={(
            <a href="/tiktok-shop-auth" style={{ ...ghostBtn('var(--accent-hover)'), background: 'var(--accent-hover)', color: 'var(--primary-foreground)', border: 'none' }}>
              Hubungkan TikTok Shop
            </a>
          )}
        />
      </div>
    )
  }

  return <AnalyticsBoard lockedChannel="TikTok" />
}
