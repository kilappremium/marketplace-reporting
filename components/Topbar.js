'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  CalendarDays,
  Wallet,
  Store,
  Megaphone,
  Users,
  Radio,
  Settings,
  Shield,
  Menu,
  UserCog,
  UserRound,
  Sparkles,
} from 'lucide-react'
import ChannelLogo from './ChannelLogo'
import { IconBubble, KilapIcon } from './icon-bubble'
import { ThemeSwitcher } from './theme-switcher'

const PAGE_TITLES = {
  '/penjualan': { title: 'Penjualan Harian', sub: 'Ringkasan GMV Shopee, TikTok Shop, website, dan live', icon: Wallet },
  '/ads': { title: 'Laporan Iklan', sub: 'Shopee Ads · TikTok GMV Max · Meta Ads', icon: Megaphone },
  '/affiliate': { title: 'Laporan Affiliate', sub: 'Pilih platform Shopee atau TikTok', icon: Users },
  '/affiliate/shopee': { title: 'Shopee Affiliate', sub: 'Metrik utama AMS Seller Centre', icon: Users },
  '/affiliate/shopee/produk': { title: 'Performa Produk', sub: 'Penjualan, klik, komisi, dan ROI per produk', icon: Users },
  '/affiliate/shopee/affiliates': { title: 'Performa Affiliate', sub: 'Kontributor, GMV, dan estimasi komisi', icon: Users },
  '/affiliate/shopee/konten': { title: 'Performa Konten', sub: 'Video dan live yang menghasilkan pesanan', icon: Users },
  '/affiliate/shopee/komisi': { title: 'Performa Komisi', sub: 'Pesanan, produk, dan komisi affiliate', icon: Users },
  '/affiliate/tiktok': { title: 'TikTok Affiliate', sub: 'Performa Affiliate Center', icon: Users },
  '/affiliate/tiktok/kreator': { title: 'TikTok Affiliate · Kreator', sub: 'Daftar kreator Affiliate Center', icon: Users },
  '/affiliate/tiktok/sampel': { title: 'TikTok Affiliate · Sampel', sub: 'Pipeline sampel kreator', icon: Users },
  '/affiliate/tiktok/komunikasi': { title: 'TikTok Affiliate · Komunikasi', sub: 'Inbox percakapan dengan kreator', icon: Users },
  '/affiliate/tiktok/video': { title: 'TikTok Affiliate · Video', sub: 'Konten kreator yang menghasilkan GMV', icon: Users },
  '/affiliate/tracker': { title: 'Shopee Tracker', sub: 'Affiliate Shopee · overview, growth, dan input harian', logo: 'Shopee' },
  '/affiliate-shopee': { title: 'Shopee Tracker', sub: 'Affiliate Shopee · overview, growth, dan input harian', logo: 'Shopee' },
  '/affiliate-shopee/overview': { title: 'Shopee Tracker', sub: 'Rekapan KPI toko, media sosial, dan pipeline', logo: 'Shopee' },
  '/affiliate-shopee/growth': { title: 'Shopee Tracker · Growth', sub: 'Metrik AMS Shopee per hari, minggu, dan bulan', logo: 'Shopee' },
  '/affiliate-shopee/ams': { title: 'Shopee Tracker · Input AMS', sub: 'Manual, paste, atau import ekspor AMS', logo: 'Shopee' },
  '/affiliate-shopee/dashboard': { title: 'Shopee Tracker · Dashboard', sub: 'Performa media sosial per konten', logo: 'Shopee' },
  '/affiliate-shopee/produk': { title: 'Shopee Tracker · Produk', sub: 'Performa per produk', logo: 'Shopee' },
  '/affiliate-shopee/video-baru': { title: 'Shopee Tracker · Video baru', sub: 'Video making sales berstatus baru', logo: 'Shopee' },
  '/affiliate-shopee/video-lama': { title: 'Shopee Tracker · Video lama', sub: 'Video making sales berstatus lama', logo: 'Shopee' },
  '/affiliate-shopee/partner': { title: 'Shopee Tracker · Partner', sub: 'MCN dan clipper dari spreadsheet Susi', logo: 'Shopee' },
  '/affiliate/produk': { title: 'Performa Produk', sub: 'Penjualan, klik, komisi, dan ROI per produk', icon: Users },
  '/affiliate/affiliates': { title: 'Performa Affiliate', sub: 'Kontributor, GMV, dan estimasi komisi', icon: Users },
  '/affiliate/konten': { title: 'Performa Konten', sub: 'Video dan live yang menghasilkan pesanan', icon: Users },
  '/affiliate/komisi': { title: 'Performa Komisi', sub: 'Pesanan, produk, dan komisi affiliate', icon: Users },
  '/livestream': { title: 'Laporan Live', sub: 'Performa sesi live per platform', icon: Radio },
  '/livestream/shopee': { title: 'Shopee Live', sub: 'Laporan harian host · 2026', logo: 'Shopee' },
  '/livestream/tiktok': { title: 'TikTok Live', sub: 'Input dan laporan sesi live TikTok', logo: 'TikTok' },
  '/livestream/tiktok-shop': { title: 'TikTok Shop Live', sub: 'Data Seller Center, diperbarui otomatis', logo: 'TikTok' },
  '/livestream/tiktok-shop/live': { title: 'Live Realtime', sub: 'Preview live Shopee dan TikTok Shop yang sedang berjalan', icon: Radio },
  '/shopee-live-auth': { title: 'Hubungkan Shopee Live', sub: 'Hubungkan app live ke toko seller', icon: Radio },
  '/shopee-ams-auth': { title: 'Hubungkan Shopee Affiliate', sub: 'Hubungkan app affiliate ke toko seller', icon: Users },
  '/analytics': { title: 'Laporan Marketplace', sub: 'Penjualan harian per marketplace', icon: Store },
  '/analytics/shopee': { title: 'Shopee', sub: 'Detail laporan penjualan harian Shopee', logo: 'Shopee' },
  '/analytics/tiktok': { title: 'TikTok Shop', sub: 'Laporan penjualan TikTok Shop · API pesanan', logo: 'TikTok' },
  '/tiktok-shop-auth': { title: 'Hubungkan TikTok Shop', sub: 'Hubungkan app marketplace ke Seller Center', logo: 'TikTok' },
  '/analytics/lazada': { title: 'Lazada', sub: 'Laporan penjualan Lazada', logo: 'Lazada' },
  '/garansi': { title: 'Tracker Garansi', sub: 'Pencatatan proses garansi marketplace', icon: Shield },
  '/website-sales': { title: 'Website Report', sub: 'Sales · pesanan Shopify', logo: 'Shopify' },
  '/website-sales/traffic': { title: 'Website Report', sub: 'Traffic Source · sesi dan referrer', logo: 'Shopify' },
  '/shopify-connect': { title: 'Hubungkan Shopify', sub: 'Hubungkan toko Shopify ke laporan website', logo: 'Shopify' },
  '/input': { title: 'Input Data', sub: 'Tambah data baru ke sistem', icon: Settings },
  '/maintenance': { title: 'Maintenance', sub: 'Situs sedang dalam patch', icon: Settings },
  '/pengaturan': { title: 'Pengaturan', sub: 'Koneksi toko dan preferensi', icon: Settings },
  '/pengaturan/profil': { title: 'Profil', sub: 'Foto, nama tampilan, dan tema dashboard', icon: UserRound },
  '/pengaturan/ai': { title: 'Pemakaian AI', sub: 'Jatah kredit Claude dan riwayat analisa', icon: Sparkles },
  '/akses': { title: 'Akses User', sub: 'Tambah akun dan atur role sesuai jobdesk', icon: UserCog },
  '/akses/profil': { title: 'Profil', sub: 'Foto, nama tampilan, dan tema dashboard', icon: UserRound },
}

export default function Topbar({ navOpen = false, onOpenNav, access = null }) {
  const pathname = usePathname()
  const page = PAGE_TITLES[pathname]
    || (pathname.startsWith('/affiliate-shopee')
      ? { title: 'Shopee Tracker', sub: 'Affiliate Shopee · overview, growth, dan input harian', logo: 'Shopee' }
      : { title: 'Kilap Reporting', sub: '', icon: Wallet })
  const tgl = new Date().toLocaleDateString('id-ID', {
    weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
  })
  const Icon = page.icon || Wallet
  const whoName = String(access?.name || access?.handle || '').trim()
  const whoLetter = (whoName || 'A').charAt(0).toUpperCase()
  const whoRole = String(access?.label || '').trim()

  return (
    <header className="app-topbar">
      <div className="app-topbar-lead">
        <button
          type="button"
          className="topbar-menu-btn"
          aria-label="Buka menu"
          aria-expanded={navOpen}
          aria-controls="app-sidebar"
          onClick={onOpenNav}
        >
          <KilapIcon icon={Menu} tone="nav" />
        </button>
        {Array.isArray(page.logos) && page.logos.length ? (
          <span className="topbar-logos" aria-hidden="true">
            {page.logos.map((channel) => (
              <ChannelLogo key={channel} channel={channel} size={28} />
            ))}
          </span>
        ) : page.logo ? (
          <ChannelLogo channel={page.logo} size={36} />
        ) : (
          <IconBubble icon={Icon} tone="page" />
        )}
        <div className="app-topbar-copy">
          <p className="app-topbar-title text-page-title">{page.title}</p>
          {page.sub ? <p className="app-topbar-sub">{page.sub}</p> : null}
        </div>
      </div>

      <div className="topbar-actions">
        <ThemeSwitcher />
        <div className="topbar-date">
          <KilapIcon icon={CalendarDays} tone="nav" />
          <span>{tgl}</span>
        </div>
        {whoName ? (
          <Link
            href="/pengaturan/profil"
            className="topbar-who"
            prefetch={false}
            aria-label={`Profil ${whoName}`}
          >
            <span className="topbar-who-avatar" aria-hidden="true">
              {access?.avatar ? (
                <img src={access.avatar} alt="" className="sidebar-user-photo" />
              ) : whoLetter}
            </span>
            <span className="topbar-who-copy">
              <span className="topbar-who-name">{whoName}</span>
              {whoRole ? <span className="topbar-who-role">{whoRole}</span> : null}
            </span>
          </Link>
        ) : null}
      </div>
    </header>
  )
}
