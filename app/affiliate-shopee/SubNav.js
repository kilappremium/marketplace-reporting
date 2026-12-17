'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

export default function SubNav({ items }) {
  const pathname = usePathname()
  return (
    <nav className="aff-subnav" aria-label="Sheet tracker">
      {items.map((item) => {
        const active = pathname === item.href || pathname.startsWith(`${item.href}/`)
        return (
          <Link
            key={item.href}
            href={item.href}
            className={active ? 'is-active' : undefined}
          >
            {item.label}
          </Link>
        )
      })}
    </nav>
  )
}
