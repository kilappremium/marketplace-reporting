'use client'
import { Gauge, Package, Users, Clapperboard, BadgePercent } from 'lucide-react'
import ReportNav from '../../components/ReportNav'

const TABS = [
  { href: '/affiliate/shopee', label: 'Metrik utama', exact: true, icon: Gauge, color: 'var(--accent-primary)' },
  { href: '/affiliate/shopee/produk', label: 'Performa produk', icon: Package, color: 'var(--accent-primary)' },
  { href: '/affiliate/shopee/affiliates', label: 'Performa affiliate', icon: Users, color: 'var(--accent-primary)' },
  { href: '/affiliate/shopee/konten', label: 'Performa konten', icon: Clapperboard, color: 'var(--accent-primary)' },
  { href: '/affiliate/shopee/komisi', label: 'Performa komisi', icon: BadgePercent, color: 'var(--accent-primary)' },
]

export default function AmsNav({ query = '' }) {
  const tabs = TABS.map((tab) => ({
    ...tab,
    href: query ? `${tab.href}?${query}` : tab.href,
  }))
  return <ReportNav tabs={tabs} />
}
