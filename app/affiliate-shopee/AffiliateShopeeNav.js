'use client'
import { BarChart3, ClipboardList, GitBranch, LineChart, Settings2, Users, Wallet } from 'lucide-react'
import ReportNav from '../../components/ReportNav'

const TABS = [
  { href: '/affiliate-shopee/overview', label: 'Overview', icon: BarChart3 },
  { href: '/affiliate-shopee/growth', label: 'Growth', icon: LineChart },
  { href: '/affiliate-shopee/tracker/dashboard', label: 'Tracker', icon: ClipboardList },
  { href: '/affiliate-shopee/pipeline/reach-out', label: 'Pipeline', icon: GitBranch },
  { href: '/affiliate-shopee/creator', label: 'Creator', icon: Users },
  { href: '/affiliate-shopee/paid/evaluasi', label: 'Paid', icon: Wallet },
  { href: '/affiliate-shopee/settings/produk', label: 'Settings', icon: Settings2 },
]

export default function AffiliateShopeeNav() {
  return <ReportNav tabs={TABS} />
}
