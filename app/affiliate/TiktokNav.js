'use client'
import { BarChart3, Users, Package, MessageCircle, Video } from 'lucide-react'
import ReportNav from '../../components/ReportNav'

const TABS = [
  { href: '/affiliate/tiktok', label: 'Performa', exact: true, icon: BarChart3, color: 'var(--accent-hover)' },
  { href: '/affiliate/tiktok/kreator', label: 'Kreator', icon: Users, color: 'var(--accent-hover)' },
  { href: '/affiliate/tiktok/sampel', label: 'Sampel', icon: Package, color: 'var(--accent-hover)' },
  { href: '/affiliate/tiktok/komunikasi', label: 'Komunikasi', icon: MessageCircle, color: 'var(--accent-hover)' },
  { href: '/affiliate/tiktok/video', label: 'Video', icon: Video, color: 'var(--accent-hover)' },
]

export default function TiktokNav() {
  return <ReportNav tabs={TABS} />
}
