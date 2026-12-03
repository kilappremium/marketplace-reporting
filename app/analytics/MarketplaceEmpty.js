'use client'
import { Unplug } from 'lucide-react'
import { EmptyState, ui } from '../../components/ui'
import MarketplaceNav from './MarketplaceNav'

export default function MarketplaceEmpty({ title, subtitle }) {
  return (
    <div className="ds-page" style={ui.page}>
      <MarketplaceNav />
      <EmptyState
        icon={Unplug}
        title={title || 'Belum terhubung'}
        sub={subtitle || 'Channel ini belum dikoneksikan. Data marketplace yang sudah aktif ada di menu Shopee.'}
      />
    </div>
  )
}
