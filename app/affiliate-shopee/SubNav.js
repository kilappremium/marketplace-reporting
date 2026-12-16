'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'

export default function SubNav({ items }) {
  const pathname = usePathname()
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, margin: '0 0 16px' }}>
      {items.map((item) => {
        const active = pathname === item.href || pathname.startsWith(`${item.href}/`)
        return (
          <Link
            key={item.href}
            href={item.href}
            className={active ? 'filter-toolbar-cta' : 'filter-toolbar-ghost'}
            style={{ textDecoration: 'none' }}
          >
            {item.label}
          </Link>
        )
      })}
    </div>
  )
}
