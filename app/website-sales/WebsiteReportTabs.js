'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { motion } from 'motion/react'
import { pressProps, spring } from '../../lib/motion'
import { PRESSABLE_CLASS, TabGroup } from '../../components/motion-ui'

const TABS = [
  { href: '/website-sales', label: 'Sales', exact: true },
  { href: '/website-sales/traffic', label: 'Traffic Source', exact: false },
]

const MotionLink = motion.create(Link)

export default function WebsiteReportTabs() {
  const pathname = usePathname()
  return (
    <TabGroup id="website-report">
      <div className="report-nav report-nav-line">
        {TABS.map((tab) => {
          const active = tab.exact ? pathname === tab.href : pathname.startsWith(tab.href)
          return (
            <MotionLink
              key={tab.href}
              href={tab.href}
              data-tone="website"
              className={`report-tab line ${PRESSABLE_CLASS} has-tab-indicator${active ? ' is-active' : ''}`}
              {...pressProps('button')}
            >
              {active ? (
                <motion.span
                  layoutId="tab-website-report"
                  className="report-tab-line-indicator"
                  transition={spring.snappy}
                />
              ) : null}
              <span className="report-tab-label">{tab.label}</span>
            </MotionLink>
          )
        })}
      </div>
    </TabGroup>
  )
}
