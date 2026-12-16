'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { motion } from 'motion/react'
import ChannelLogo from './ChannelLogo'
import { KilapIcon } from './icon-bubble'
import { pressProps, spring } from '../lib/motion'
import { PRESSABLE_CLASS, TabGroup } from './motion-ui'

function tabTone(tab) {
  if (tab?.tone) return tab.tone
  const logo = String(tab?.logo || '')
  if (logo === 'Shopee') return 'shopee'
  if (logo === 'TikTok') return 'tiktok'
  if (logo === 'Lazada') return 'lazada'
  if (logo === 'Shopify' || logo === 'Website') return 'website'
  if (logo === 'Meta') return 'meta'
  return undefined
}

const MotionLink = motion.create(Link)

export default function ReportNav({ tabs = [] }) {
  const pathname = usePathname()

  return (
    <TabGroup id="report-nav">
      <div className="report-nav" role="navigation">
        {tabs.map((tab) => {
          const href = tab.href || ''
          const path = href.split('?')[0]
          const active = typeof tab.active === 'boolean'
            ? tab.active
            : tab.exact
              ? pathname === path
              : pathname === path || pathname.startsWith(`${path}/`)
          const Icon = tab.icon
          const tone = tabTone(tab)
          return (
            <MotionLink
              key={href || tab.label}
              href={href}
              prefetch={false}
              data-tone={tone || undefined}
              className={`report-tab ${PRESSABLE_CLASS} has-tab-indicator${active ? ' is-active' : ''}`}
              {...pressProps('button')}
            >
              {active ? (
                <motion.span
                  layoutId="tab-report-nav"
                  className="report-tab-indicator"
                  transition={spring.snappy}
                />
              ) : null}
              <span className="report-tab-label">
                {Array.isArray(tab.logos) && tab.logos.length ? (
                  <span className="report-tab-logos" aria-hidden="true">
                    {tab.logos.map((channel) => (
                      <ChannelLogo key={channel} channel={channel} size={14} mono={active} />
                    ))}
                  </span>
                ) : tab.logo ? (
                  <ChannelLogo channel={tab.logo} size={16} mono={active} />
                ) : Icon ? (
                  <KilapIcon icon={Icon} tone="nav" />
                ) : null}
                {tab.label}
              </span>
            </MotionLink>
          )
        })}
      </div>
    </TabGroup>
  )
}
