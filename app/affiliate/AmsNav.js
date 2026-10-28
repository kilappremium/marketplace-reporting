'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'

const TABS = [
  { href: '/affiliate/shopee', label: 'Metrik Utama', exact: true },
  { href: '/affiliate/shopee/produk', label: 'Performa Produk' },
  { href: '/affiliate/shopee/affiliates', label: 'Performa Affiliate' },
  { href: '/affiliate/shopee/konten', label: 'Performa Konten' },
  { href: '/affiliate/shopee/komisi', label: 'Performa Komisi' },
]

export default function AmsNav() {
  const pathname = usePathname()

  return (
    <div style={{
      display: 'flex',
      gap: 6,
      flexWrap: 'wrap',
      marginBottom: 16,
      padding: 6,
      background: '#fff',
      border: '1px solid #F0E4DC',
      borderRadius: 12,
    }}>
      {TABS.map((tab) => {
        const active = tab.exact ? pathname === tab.href : pathname === tab.href
        return (
          <Link
            key={tab.href}
            href={tab.href}
            style={{
              textDecoration: 'none',
              padding: '8px 14px',
              borderRadius: 8,
              fontSize: 13,
              fontWeight: active ? 700 : 500,
              color: active ? '#fff' : '#4B5563',
              background: active ? 'linear-gradient(135deg, #EE4D2D, #FF8C00)' : 'transparent',
              boxShadow: active ? '0 4px 10px rgba(238,77,45,0.18)' : 'none',
            }}
          >
            {tab.label}
          </Link>
        )
      })}
    </div>
  )
}
