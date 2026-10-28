'use client'
import { usePathname } from 'next/navigation'

const PAGE_TITLES = {
  '/penjualan': { title: 'Dashboard Utama', sub: 'Ringkasan performa marketplace' },
  '/ads': { title: 'Performance Marketing', sub: 'Reporting Shopee Ads · TikTok Ads · Meta Ads' },
  '/affiliate': { title: 'Affiliate Report', sub: 'Pilih platform Shopee atau TikTok' },
  '/affiliate/shopee': { title: 'Shopee Affiliate', sub: 'Metrik Utama AMS Seller Centre' },
  '/affiliate/shopee/produk': { title: 'Performa Produk', sub: 'Cari penjualan, klik, komisi, dan ROI per produk' },
  '/affiliate/shopee/affiliates': { title: 'Performa Affiliate', sub: 'Cari kontributor, username, GMV, dan estimasi komisi' },
  '/affiliate/shopee/konten': { title: 'Performa Konten', sub: 'Cari video dan live yang menghasilkan pesanan' },
  '/affiliate/shopee/komisi': { title: 'Performa Komisi', sub: 'Cari pesanan, produk, dan komisi affiliate' },
  '/affiliate/tiktok': { title: 'TikTok Affiliate', sub: 'Laporan affiliate TikTok' },
  '/affiliate/produk': { title: 'Performa Produk', sub: 'Cari penjualan, klik, komisi, dan ROI per produk' },
  '/affiliate/affiliates': { title: 'Performa Affiliate', sub: 'Cari kontributor, username, GMV, dan estimasi komisi' },
  '/affiliate/konten': { title: 'Performa Konten', sub: 'Cari video dan live yang menghasilkan pesanan' },
  '/affiliate/komisi': { title: 'Performa Komisi', sub: 'Cari pesanan, produk, dan komisi affiliate' },
  '/livestream': { title: 'Livestream Reporting', sub: 'Performa sesi live per platform' },
  '/livestream/shopee': { title: 'Shopee Live', sub: 'API Live Open Platform · belum sama dengan Creator Center Insight' },
  '/livestream/tiktok': { title: 'TikTok Live', sub: 'Input dan laporan sesi live TikTok' },
  '/shopee-live-auth': { title: 'Hubungkan Shopee Live', sub: 'Authorize app Livestream ke toko seller' },
  '/shopee-ams-auth': { title: 'Hubungkan Shopee Affiliate', sub: 'Authorize app Affiliate ke toko seller' },
  '/analytics': { title: 'Marketplace Report', sub: 'Laporan penjualan per marketplace' },
  '/analytics/shopee': { title: 'Shopee', sub: 'Detail laporan penjualan harian Shopee' },
  '/analytics/tiktok': { title: 'TikTok Shop', sub: 'Laporan penjualan TikTok Shop · API pesanan' },
  '/tiktok-shop-auth': { title: 'Hubungkan TikTok Shop', sub: 'Authorize app marketplace ke Seller Center' },
  '/analytics/lazada': { title: 'Lazada', sub: 'Laporan penjualan Lazada' },
  '/garansi': { title: 'Tracker Garansi', sub: 'Pencatatan proses garansi marketplace' },
  '/website-sales': { title: 'Website Sales Report', sub: 'Ringkasan penjualan toko Shopify' },
  '/shopify-connect': { title: 'Hubungkan Shopify', sub: 'Authorize toko website ke Website Sales Report' },
  '/input': { title: 'Input Data', sub: 'Tambah data baru ke sistem' },
}

export default function Topbar() {
  const pathname = usePathname()
  const page = PAGE_TITLES[pathname] || { title: 'Kilap Reporting', sub: '' }
  const now = new Date()
  const tgl = now.toLocaleDateString('id-ID', { 
    weekday: 'long', year: 'numeric', 
    month: 'long', day: 'numeric' 
  })

  return (
    <header style={{
      height: 60,
      background: '#fff',
      borderBottom: '1px solid #FFE0CC',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: '0 24px',
      position: 'sticky',
      top: 0,
      zIndex: 99,
      boxShadow: '0 2px 8px rgba(255,100,0,0.06)',
    }}>
      <div>
        <p style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#1A1A1A' }}>
          {page.title}
        </p>
        <p style={{ margin: 0, fontSize: 11, color: '#999' }}>{page.sub}</p>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
        <div style={{ 
          display: 'flex', alignItems: 'center', gap: 6,
          background: '#FFF3ED', padding: '6px 12px',
          borderRadius: 20, border: '1px solid #FFE0CC',
        }}>
          <span style={{ fontSize: 11, color: '#FF6B35' }}>📅</span>
          <span style={{ fontSize: 11, color: '#FF6B35', fontWeight: 500 }}>{tgl}</span>
        </div>

        <div style={{
          width: 34, height: 34, borderRadius: '50%',
          background: 'linear-gradient(135deg, #FF6B35, #FF8C00)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 14, color: '#fff', fontWeight: 700, cursor: 'pointer',
        }}>K</div>
      </div>
    </header>
  )
}