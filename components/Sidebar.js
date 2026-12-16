'use client'
import { useState, useEffect, useRef } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { motion } from 'motion/react'
import {
  Wallet,
  Store,
  Megaphone,
  Users,
  Radio,
  Globe,
  Settings,
  LogOut,
  ChevronLeft,
  ChevronDown,
  Shield,
  UserCog,
  UserRound,
  Sparkles,
} from 'lucide-react'
import { KilapIcon } from './icon-bubble'
import { supabase } from '../lib/supabase'
import { menuItemAllowed } from '../lib/access/roles'
import ChannelLogo from './ChannelLogo'
import { pressProps, spring } from '../lib/motion'
import { NavActiveBar, PRESSABLE_CLASS } from './motion-ui'
import { useElasticOverscroll } from './elastic-overscroll'

const KEEP_CAPS = new Set(['DSO', 'GMV', 'CRM', 'LIVE', 'ROAS', 'KOL', 'MCN', 'API'])
const SMALL_WORDS = new Set(['dan', 'di', 'ke', 'dari', 'untuk', '&'])
const BRAND_WORDS = {
  tiktok: 'TikTok',
  shopee: 'Shopee',
  shopify: 'Shopify',
  meta: 'Meta',
  google: 'Google',
}

function titleCaseBrand(text) {
  const raw = String(text || '').trim()
  if (!raw || raw !== raw.toUpperCase()) return raw
  if (!/\s/.test(raw)) return raw
  return raw.split(/\s+/).map((word, index) => {
    const upper = word.toUpperCase()
    if (KEEP_CAPS.has(upper)) return upper
    const brand = BRAND_WORDS[word.toLowerCase()]
    if (brand) return brand
    const lower = word.toLowerCase()
    if (index > 0 && SMALL_WORDS.has(lower)) return lower
    return lower.charAt(0).toUpperCase() + lower.slice(1)
  }).join(' ')
}

function submenuLogo(sub) {
  const tone = sub?.tone || sub?.key
  if (tone === 'shopee') return 'Shopee'
  if (tone === 'tiktok') return 'TikTok'
  if (tone === 'lazada') return 'Lazada'
  if (tone === 'meta') return 'Meta'
  return null
}

const MENU = [
  {
    group: 'Overview',
    items: [
      { label: 'Dashboard Utama', href: '/penjualan', icon: Wallet },
    ],
  },
  {
    group: 'Marketing',
    items: [
      {
        label: 'Marketplace Report',
        href: '/analytics',
        icon: Store,
        submenu: [
          { label: 'Shopee', href: '/analytics/shopee', tone: 'shopee' },
          { label: 'TikTok Shop', href: '/analytics/tiktok', tone: 'tiktok' },
          { label: 'Tracker Garansi', href: '/garansi', icon: Shield },
        ],
      },
      {
        label: 'Performance Marketing Report',
        href: '/ads',
        icon: Megaphone,
        submenu: [
          { label: 'Shopee Ads', key: 'shopee' },
          { label: 'TikTok GMV Max', key: 'tiktok' },
          { label: 'Meta Ads', key: 'meta' },
        ],
      },
      {
        label: 'Affiliate Report',
        href: '/affiliate',
        icon: Users,
        submenu: [
          { label: 'Shopee', href: '/affiliate/shopee', tone: 'shopee' },
          { label: 'TikTok', href: '/affiliate/tiktok', tone: 'tiktok' },
          { label: 'Tracker Affiliate & MCN Shopee', href: '/affiliate/tracker' },
        ],
      },
      {
        label: 'Livestream Report',
        href: '/livestream',
        icon: Radio,
        submenu: [
          { label: 'Shopee Live', href: '/livestream/shopee', tone: 'shopee' },
          { label: 'TikTok Shop', href: '/livestream/tiktok-shop', tone: 'tiktok', exact: true },
          { label: 'Live Realtime', href: '/livestream/tiktok-shop/live', icon: Radio },
        ],
      },
      { label: 'Website Report', href: '/website-sales', icon: Globe },
    ],
  },
  {
    group: 'Lainnya',
    items: [
      { label: 'Pengaturan', href: '/pengaturan', icon: Settings, exact: true },
      { label: 'Profil', href: '/pengaturan/profil', icon: UserRound },
      { label: 'Pemakaian AI', href: '/pengaturan/ai', icon: Sparkles },
      { label: 'Akses User', href: '/akses', icon: UserCog, adminOnly: true, exact: true },
    ],
  },
]

function MenuGlyph({ icon: Icon }) {
  return (
    <span className="nav-glyph" aria-hidden="true">
      <KilapIcon icon={Icon} tone="nav" />
    </span>
  )
}

export default function Sidebar({
  collapsed,
  setCollapsed,
  narrow = false,
  isMobile = false,
  drawerOpen = false,
  onCloseDrawer,
  activePlatform,
  setActivePlatform,
  access = null,
  branding = null,
}) {
  const pathname = usePathname()
  const [openSubmenu, setOpenSubmenu] = useState(() => {
    if (pathname.startsWith('/analytics') || pathname.startsWith('/garansi')) return 'Marketplace Report'
    if (pathname.startsWith('/ads')) return 'Performance Marketing Report'
    if (pathname.startsWith('/affiliate')) return 'Affiliate Report'
    if (pathname.startsWith('/livestream')) return 'Livestream Report'
    return null
  })
  const [user, setUser] = useState(null)
  const [tip, setTip] = useState(null)
  const navRef = useRef(null)
  useElasticOverscroll(navRef)

  function showTip(event, label) {
    if (!label) return
    const node = event.currentTarget.querySelector('.nav-label, .nav-sub-label, .sidebar-foot-label, .sidebar-user-name')
    const overflow = Boolean(node && node.scrollWidth > node.clientWidth + 1)
    if (!collapsed && !overflow) return
    const rect = event.currentTarget.getBoundingClientRect()
    setTip({ label, top: rect.top + rect.height / 2, left: rect.right + 12 })
  }

  function hideTip() {
    setTip(null)
  }

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      setUser(data?.user || null)
    })
    const { data: listener } = supabase.auth.onAuthStateChange(
      (_, session) => setUser(session?.user || null)
    )
    return () => listener?.subscription?.unsubscribe()
  }, [])

  async function handleLogout() {
    await supabase.auth.signOut()
    window.location.href = '/login'
  }

  function handleMenuClick(item) {
    if (collapsed) {
      hideTip()
      setCollapsed(false)
      if (item.submenu) setOpenSubmenu(item.label)
      return
    }
    if (item.submenu) {
      setOpenSubmenu((prev) => (prev === item.label ? null : item.label))
    }
  }

  function openAdsPlatform(key) {
    if (!key || !['shopee', 'tiktok', 'meta'].includes(key)) return
    if (setActivePlatform) setActivePlatform(key)
    window.dispatchEvent(new CustomEvent('kilap-ads-platform', { detail: key }))
  }

  function submenuState(sub) {
    const href = sub.href || `/ads?platform=${sub.key}`
    const isActive = sub.href
      ? sub.exact
        ? pathname === sub.href
        : pathname === sub.href || pathname.startsWith(`${sub.href}/`)
      : activePlatform === sub.key && pathname.startsWith('/ads')
    return { href, isActive }
  }

  function handleNavigate() {
    hideTip()
    if (isMobile && onCloseDrawer) onCloseDrawer()
  }

  const displayName = String(access?.name || access?.handle || user?.email?.split('@')[0] || 'Akun').trim()
  const avatar = String(access?.avatar || '')
  const avatarLetter = (displayName || user?.email || 'U').charAt(0).toUpperCase()

  const sidebarClass = [
    'app-sidebar',
    collapsed ? 'is-collapsed' : '',
    isMobile ? 'is-mobile' : '',
    isMobile && drawerOpen ? 'is-drawer-open' : '',
  ].filter(Boolean).join(' ')

  return (
    <aside
      id="app-sidebar"
      className={sidebarClass}
      aria-label="Navigasi utama"
      aria-hidden={isMobile && !drawerOpen ? true : undefined}
      inert={isMobile && !drawerOpen ? true : undefined}
    >
      <div className="sidebar-brand">
        <div className="sidebar-brand-logo" aria-hidden="true">
          <Image src="/brand/kilap-logo-dark.png" alt="" width={108} height={111} priority className="brand-variant-light" />
          <Image src="/brand/kilap-logo-cream.png" alt="" width={108} height={111} priority className="brand-variant-dark" />
        </div>
        <div className="sidebar-brand-shield" aria-hidden="true">
          <Image src="/brand/kilap-shield-dark.png" alt="" width={32} height={32} priority className="brand-variant-light" />
          <Image src="/brand/kilap-shield-cream.png" alt="" width={32} height={32} priority className="brand-variant-dark" />
        </div>
        <div className="sidebar-brand-copy">
          <p className="sidebar-brand-name">{titleCaseBrand(branding?.name) || 'KILAP'}</p>
          <p className="sidebar-brand-sub">{titleCaseBrand(branding?.tagline) || 'Marketplace Reporting'}</p>
        </div>
      </div>

      <nav ref={navRef} onScroll={hideTip} className="sidebar-nav">
        {MENU.map((group) => {
          const items = group.items
            .map((item) => {
              if (!item.submenu) return item
              return {
                ...item,
                submenu: item.submenu.filter((sub) => !sub.href || menuItemAllowed(sub, access)),
              }
            })
            .filter((item) => menuItemAllowed(item, access) && (!item.submenu || item.submenu.length > 0))
          if (!items.length) return null
          return (
          <div key={group.group} className="sidebar-group">
            <p className="sidebar-group-label">{group.group}</p>
            {items.map((item) => {
              const Icon = item.icon
              const active = item.submenu
                ? item.submenu.some((sub) =>
                    sub.href
                      ? pathname === sub.href || pathname.startsWith(`${sub.href}/`)
                      : pathname.startsWith(item.href)
                  ) || pathname === item.href || pathname.startsWith(`${item.href}?`)
                : item.exact
                  ? pathname === item.href
                  : pathname === item.href ||
                    (item.href !== '/' && pathname.startsWith(item.href))
              const isOpen = openSubmenu === item.label
              const parentLit = active

              return (
                <div key={item.href}>
                  {item.submenu ? (
                    <motion.div
                      className={`nav-item ${PRESSABLE_CLASS}${parentLit ? ' is-active' : ''}${isOpen ? ' is-open' : ''}`}
                      role="button"
                      tabIndex={0}
                      onClick={() => handleMenuClick(item)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault()
                          handleMenuClick(item)
                        }
                      }}
                      onMouseEnter={(event) => showTip(event, item.label)}
                      onMouseLeave={hideTip}
                      {...pressProps('button')}
                    >
                      <NavActiveBar show={parentLit && !isOpen} />
                      <MenuGlyph icon={Icon} />
                      <span className="nav-label">{item.label}</span>
                      <motion.span
                        className="nav-chevron"
                        animate={{ rotate: isOpen ? 180 : 0 }}
                        transition={spring.snappy}
                      >
                        <KilapIcon icon={ChevronDown} tone="nav" />
                      </motion.span>
                    </motion.div>
                  ) : (
                    <Link
                      href={item.href}
                      prefetch={false}
                      className="nav-link"
                      onClick={() => {
                        handleNavigate()
                        if (collapsed && !narrow) setCollapsed(false)
                      }}
                    >
                      <motion.div
                        className={`nav-item ${PRESSABLE_CLASS}${active ? ' is-active' : ''}`}
                        onMouseEnter={(event) => showTip(event, item.label)}
                        onMouseLeave={hideTip}
                        {...pressProps('button')}
                      >
                        <NavActiveBar show={active} />
                        <MenuGlyph icon={Icon} />
                        <span className="nav-label">{item.label}</span>
                      </motion.div>
                    </Link>
                  )}

                  {item.submenu && isOpen && !collapsed && (
                    <div className="nav-sub">
                      {item.submenu.map((sub) => {
                        const { href, isActive } = submenuState(sub)
                        const logo = submenuLogo(sub)
                        const SubIcon = sub.icon
                        return (
                          <Link
                            key={sub.href || sub.key}
                            href={href}
                            prefetch={false}
                            className="nav-link"
                            onClick={() => {
                              if (sub.key) openAdsPlatform(sub.key)
                              handleNavigate()
                            }}
                          >
                            <motion.div
                              className={`nav-sub-item ${PRESSABLE_CLASS}${isActive ? ' is-active' : ''}`}
                              onMouseEnter={(event) => showTip(event, sub.label)}
                              onMouseLeave={hideTip}
                              {...pressProps('button')}
                            >
                              <NavActiveBar show={isActive} />
                              {logo ? (
                                <ChannelLogo channel={logo} size={16} />
                              ) : SubIcon ? (
                                <KilapIcon icon={SubIcon} tone="nav" className="nav-sub-icon" />
                              ) : (
                                <span className="nav-dot" />
                              )}
                              <span className="nav-sub-label">{sub.label}</span>
                            </motion.div>
                          </Link>
                        )
                      })}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
          )
        })}
      </nav>

      {user && (
        <div className="sidebar-foot">
          <div
            className="sidebar-user"
            onMouseEnter={(event) => showTip(event, displayName)}
            onMouseLeave={hideTip}
          >
            <div className="sidebar-user-avatar">
              {avatar ? (
                <img src={avatar} alt="" className="sidebar-user-photo" />
              ) : avatarLetter}
            </div>
            <div className="sidebar-user-copy">
              <p className="sidebar-user-name">
                {displayName}
              </p>
              <p className="sidebar-user-email">
                {user.email}
              </p>
            </div>
          </div>

          <motion.button
            type="button"
            className={`sidebar-foot-btn ${PRESSABLE_CLASS}`}
            onClick={handleLogout}
            onMouseEnter={(event) => showTip(event, 'Keluar')}
            onMouseLeave={hideTip}
            {...pressProps('button')}
          >
            <KilapIcon icon={LogOut} tone="nav" />
            <span className="sidebar-foot-label">Keluar</span>
          </motion.button>
        </div>
      )}

      <div className="sidebar-foot sidebar-foot-toggle">
        <motion.button
          type="button"
          className={`sidebar-foot-btn ${PRESSABLE_CLASS}`}
          aria-label={collapsed ? 'Bentangkan menu' : 'Ciutkan menu'}
          aria-expanded={!collapsed}
          aria-controls="app-sidebar"
          onClick={() => { hideTip(); setCollapsed(!collapsed) }}
          onMouseEnter={(event) => showTip(event, collapsed ? 'Bentangkan' : 'Ciutkan')}
          onMouseLeave={hideTip}
          {...pressProps('button')}
        >
          <motion.span
            className="sidebar-toggle-icon"
            animate={{ rotate: collapsed ? 180 : 0 }}
            transition={spring.snappy}
          >
            <KilapIcon icon={ChevronLeft} tone="nav" />
          </motion.span>
          <span className="sidebar-foot-label">Ciutkan</span>
        </motion.button>
        <p className="sidebar-version tabular-nums">v{branding?.version || '1.0.0'}</p>
      </div>
      {tip && (
        <div className="nav-tooltip" role="tooltip" style={{ top: tip.top, left: tip.left }}>
          {tip.label}
        </div>
      )}
    </aside>
  )
}
