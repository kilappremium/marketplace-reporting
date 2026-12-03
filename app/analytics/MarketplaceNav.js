'use client'
import { Shield } from 'lucide-react'
import ReportNav from '../../components/ReportNav'

const TABS = [
  { href: '/analytics/shopee', label: 'Shopee', logo: 'Shopee', color: 'var(--accent-primary)' },
  { href: '/analytics/tiktok', label: 'TikTok Shop', logo: 'TikTok', color: 'var(--accent-hover)' },
  { href: '/garansi', label: 'Tracker garansi', icon: Shield, color: 'var(--accent-primary)' },
]

export default function MarketplaceNav() {
  return <ReportNav tabs={TABS} />
}
