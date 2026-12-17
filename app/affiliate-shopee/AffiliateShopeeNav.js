'use client'
import { usePathname } from 'next/navigation'
import {
  BarChart3,
  Clapperboard,
  Folders,
  History,
  LayoutDashboard,
  LineChart,
  Package,
} from 'lucide-react'
import ReportNav from '../../components/ReportNav'
import SubNav from './SubNav'

const KELOLA_PREFIXES = [
  '/affiliate-shopee/pipeline',
  '/affiliate-shopee/creator',
  '/affiliate-shopee/paid',
  '/affiliate-shopee/settings',
  '/affiliate-shopee/partner',
  '/affiliate-shopee/kelola',
]

const KELOLA_TABS = [
  { href: '/affiliate-shopee/pipeline', label: 'Pipeline' },
  { href: '/affiliate-shopee/creator', label: 'Creator' },
  { href: '/affiliate-shopee/kelola/video', label: 'Video' },
  { href: '/affiliate-shopee/paid', label: 'Paid' },
  { href: '/affiliate-shopee/partner', label: 'Partner' },
  { href: '/affiliate-shopee/kelola/issues', label: 'To-do migrasi' },
  { href: '/affiliate-shopee/settings', label: 'Settings' },
]

const SETTINGS_TABS = [
  { href: '/affiliate-shopee/settings/produk', label: 'Master produk' },
  { href: '/affiliate-shopee/settings/benchmark', label: 'Benchmark' },
  { href: '/affiliate-shopee/settings/template-jadwal', label: 'Jadwal' },
]

export default function AffiliateShopeeNav() {
  const pathname = usePathname()
  const kelola = KELOLA_PREFIXES.some((path) => pathname === path || pathname.startsWith(`${path}/`))
  const tabs = [
    { href: '/affiliate-shopee/overview', label: 'Overview', icon: BarChart3 },
    { href: '/affiliate-shopee/growth', label: 'Growth', icon: LineChart },
    { href: '/affiliate-shopee/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { href: '/affiliate-shopee/produk', label: 'Produk', icon: Package },
    { href: '/affiliate-shopee/video-baru', label: 'Video baru', icon: Clapperboard },
    { href: '/affiliate-shopee/video-lama', label: 'Video lama', icon: History },
    { href: '/affiliate-shopee/pipeline', label: 'Kelola', icon: Folders, active: kelola },
  ]
  const settings = pathname === '/affiliate-shopee/settings' || pathname.startsWith('/affiliate-shopee/settings/')
  return (
    <>
      <ReportNav tabs={tabs} />
      {kelola ? <SubNav items={KELOLA_TABS} /> : null}
      {settings ? <SubNav items={SETTINGS_TABS} /> : null}
    </>
  )
}
