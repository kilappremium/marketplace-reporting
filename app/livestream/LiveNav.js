'use client'
import { Radio } from 'lucide-react'
import ReportNav from '../../components/ReportNav'

const TABS = [
  { href: '/livestream/shopee', label: 'Shopee Live', logo: 'Shopee', color: 'var(--accent-primary)' },
  { href: '/livestream/tiktok-shop', label: 'TikTok Shop', logo: 'TikTok', color: 'var(--accent-hover)', exact: true },
  { href: '/livestream/tiktok-shop/live', label: 'Live realtime', icon: Radio, color: 'var(--status-negative)' },
]

export default function LiveNav() {
  return <ReportNav tabs={TABS} />
}
