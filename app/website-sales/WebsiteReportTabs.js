'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'

const TABS = [
  { href: '/website-sales', label: 'Sales', exact: true },
  { href: '/website-sales/traffic', label: 'Traffic Source', exact: false },
]

export default function WebsiteReportTabs() {
  const pathname = usePathname()
  return (
    <div className="report-nav report-nav-line">
      {TABS.map((tab) => {
        const active = tab.exact ? pathname === tab.href : pathname.startsWith(tab.href)
        return (
          <Link
            key={tab.href}
            href={tab.href}
            data-tone="website"
            className={`report-tab line${active ? ' is-active' : ''}`}
          >
            {tab.label}
          </Link>
        )
      })}
    </div>
  )
}
