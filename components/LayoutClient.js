'use client'
import { memo, useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { useTheme } from 'next-themes'
import { supabase } from '../lib/supabase'
import { applyProfileAccent } from '../lib/access/profile'
import { canAccessPath, homePath } from '../lib/access/roles'
import { isGaransiPublicPath } from '../lib/garansi/constants'
import { isShopeeAuthPublicPath, isShopifyAuthPublicPath, isTiktokShopAuthPublicPath } from '../lib/shopeeAuthPaths'
import Sidebar from './Sidebar'
import Topbar from './Topbar'
import MaintenanceScreen from './maintenance-screen'

const PageSlot = memo(function PageSlot({ children, pathname }) {
  return (
    <main className="app-main">
      <div key={pathname} className="page-enter app-page ds-page">{children}</div>
    </main>
  )
})

const SIDEBAR_STORAGE_KEY = 'kilap-sidebar-collapsed'
const SIDEBAR_AUTO_COLLAPSE_BELOW = 1440
const SIDEBAR_MOBILE_BELOW = 1024

function isPublicPage(pathname) {
  return (
    pathname === '/login'
    || pathname === '/maintenance'
    || isGaransiPublicPath(pathname)
    || isShopeeAuthPublicPath(pathname)
    || isShopifyAuthPublicPath(pathname)
    || isTiktokShopAuthPublicPath(pathname)
  )
}

function readStoredCollapsed() {
  try {
    const stored = window.localStorage.getItem(SIDEBAR_STORAGE_KEY)
    if (stored === '1') return true
    if (stored === '0') return false
  } catch {}
  return window.innerWidth < SIDEBAR_AUTO_COLLAPSE_BELOW
}

export default function LayoutClient({ children }) {
  const [collapsed, setCollapsed] = useState(false)
  const [narrow, setNarrow] = useState(false)
  const [isMobile, setIsMobile] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [activePlatform, setActivePlatform] = useState('shopee')
  const [authChecked, setAuthChecked] = useState(false)
  const [user, setUser] = useState(null)
  const [access, setAccess] = useState(null)
  const [site, setSite] = useState({
    name: 'KILAP',
    tagline: 'Marketplace Reporting',
    logoUrl: '',
    iconUrl: '/api/branding/icon',
    version: '1.0.0',
    maintenance: false,
  })
  const pathname = usePathname()
  const { setTheme } = useTheme()
  const appliedSavedTheme = useRef(false)
  const garansiGuest = isGaransiPublicPath(pathname)
  const shopeeAuthGuest = isShopeeAuthPublicPath(pathname)
  const shopifyAuthGuest = isShopifyAuthPublicPath(pathname)
  const tiktokAuthGuest = isTiktokShopAuthPublicPath(pathname)
  const publicGuest = garansiGuest || shopeeAuthGuest || shopifyAuthGuest || tiktokAuthGuest

  useEffect(() => {
    let raf = 0
    const apply = () => {
      const width = window.innerWidth
      const nextMobile = width < SIDEBAR_MOBILE_BELOW
      const nextNarrow = width < SIDEBAR_AUTO_COLLAPSE_BELOW
      setIsMobile((prev) => (prev === nextMobile ? prev : nextMobile))
      setNarrow((prev) => (prev === nextNarrow ? prev : nextNarrow))
      if (nextMobile) {
        setCollapsed((prev) => (prev === false ? prev : false))
        return
      }
      const nextCollapsed = readStoredCollapsed()
      setCollapsed((prev) => (prev === nextCollapsed ? prev : nextCollapsed))
    }
    const onResize = () => {
      if (raf) return
      raf = window.requestAnimationFrame(() => {
        raf = 0
        apply()
      })
    }
    apply()
    window.addEventListener('resize', onResize)
    return () => {
      window.removeEventListener('resize', onResize)
      if (raf) window.cancelAnimationFrame(raf)
    }
  }, [])

  useEffect(() => {
    setMobileOpen(false)
  }, [pathname])

  useEffect(() => {
    if (!mobileOpen) return undefined
    const onKey = (event) => {
      if (event.key === 'Escape') setMobileOpen(false)
    }
    window.addEventListener('keydown', onKey)
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = previousOverflow
    }
  }, [mobileOpen])

  function setCollapsedFromUser(next) {
    const value = Boolean(next)
    setCollapsed(value)
    if (typeof window !== 'undefined' && window.innerWidth >= SIDEBAR_MOBILE_BELOW) {
      try {
        window.localStorage.setItem(SIDEBAR_STORAGE_KEY, value ? '1' : '0')
      } catch {}
    }
  }

  useEffect(() => {
    let cancelled = false
    supabase.auth.getUser().then(({ data }) => {
      if (cancelled) return
      const nextUser = data?.user || null
      setUser(nextUser)
      setAuthChecked(true)
      if (!nextUser && !isPublicPage(pathname)) {
        window.location.href = '/login'
      }
    })
    const { data: listener } = supabase.auth.onAuthStateChange((_, session) => {
      if (cancelled) return
      setUser(session?.user || null)
    })
    return () => {
      cancelled = true
      listener?.subscription?.unsubscribe()
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    function loadSite() {
      Promise.all([
        fetch('/api/branding', { cache: 'no-store' }).then((res) => res.json()).catch(() => ({})),
        fetch('/api/release', { cache: 'no-store' }).then((res) => res.json()).catch(() => ({})),
      ]).then(([brand, release]) => {
        if (cancelled) return
        setSite({
          name: brand.name || 'KILAP',
          tagline: brand.tagline || 'Marketplace Reporting',
          logoUrl: brand.logoUrl || '',
          iconUrl: brand.iconUrl || '/api/branding/icon',
          version: release.version || '1.0.0',
          maintenance: Boolean(release.maintenance),
        })
      })
    }
    loadSite()
    window.addEventListener('kilap-branding-updated', loadSite)
    window.addEventListener('kilap-release-updated', loadSite)
    return () => {
      cancelled = true
      window.removeEventListener('kilap-branding-updated', loadSite)
      window.removeEventListener('kilap-release-updated', loadSite)
    }
  }, [])

  useEffect(() => {
    const href = site.iconUrl || '/api/branding/icon'
    const nodes = document.querySelectorAll('link[rel="icon"], link[rel="shortcut icon"]')
    if (nodes.length) {
      nodes.forEach((link) => { link.href = href })
      return
    }
    const link = document.createElement('link')
    link.rel = 'icon'
    link.href = href
    document.head.appendChild(link)
  }, [site.iconUrl])

  useEffect(() => {
    if (!user) {
      setAccess(null)
      appliedSavedTheme.current = false
      applyProfileAccent('default')
      return undefined
    }
    let cancelled = false
    function applyMe(json, fromProfileSave) {
      if (cancelled || !json) return
      const next = json?.role
        ? {
            role: json.role,
            isAdmin: Boolean(json.isAdmin),
            label: json.label,
            jobdesk: json.jobdesk,
            home: json.home,
            handle: json.handle || '',
            name: json.name || '',
            avatar: json.avatar || '',
            theme: json.theme || '',
            accent: json.accent || 'default',
          }
        : { role: 'ecommerce', isAdmin: false, home: '/penjualan' }
      setAccess(next)
      if (next.theme && (fromProfileSave || !appliedSavedTheme.current)) {
        setTheme(next.theme)
        appliedSavedTheme.current = true
      }
      applyProfileAccent(next.accent)
    }
    function loadMe(fromProfileSave) {
      fetch('/api/me', { cache: 'no-store' })
        .then((res) => {
          if (res.status === 401) {
            window.location.href = '/login'
            return null
          }
          return res.json()
        })
        .then((json) => applyMe(json, fromProfileSave))
        .catch(() => {
          if (!cancelled) setAccess({ role: 'ecommerce', isAdmin: false, home: '/penjualan' })
        })
    }
    loadMe(false)
    function onProfileUpdated(event) {
      const detail = event?.detail
      if (detail && typeof detail === 'object') {
        setAccess((prev) => (prev ? {
          ...prev,
          name: detail.name != null ? detail.name : prev.name,
          avatar: detail.avatar != null ? detail.avatar : prev.avatar,
          theme: detail.theme != null ? detail.theme : prev.theme,
          accent: detail.accent != null ? detail.accent : prev.accent,
          handle: detail.handle != null ? detail.handle : prev.handle,
        } : prev))
        if (detail.theme) {
          setTheme(detail.theme)
          appliedSavedTheme.current = true
        }
        if (detail.accent) applyProfileAccent(detail.accent)
      }
      loadMe(true)
    }
    window.addEventListener('kilap-profile-updated', onProfileUpdated)
    return () => {
      cancelled = true
      window.removeEventListener('kilap-profile-updated', onProfileUpdated)
    }
  }, [user, setTheme])

  useEffect(() => {
    if (!user || !access || publicGuest) return
    if (!canAccessPath(access, pathname)) {
      window.location.replace(access.home || homePath(access))
    }
  }, [user, access, pathname, publicGuest])

  if (pathname === '/login') {
    return (
      <div key={pathname} className="page-enter">
        {children}
      </div>
    )
  }

  if (!authChecked || (user && !access && !publicGuest && pathname !== '/maintenance')) {
    return (
      <div
        role="status"
        aria-live="polite"
        aria-label="Memuat"
        className="app-boot"
      >
        <div aria-hidden="true" className="app-boot-spinner" />
      </div>
    )
  }

  if (pathname === '/maintenance' || (site.maintenance && !access?.isAdmin && !(user && !access))) {
    return <MaintenanceScreen version={site.version} brandName={site.name} />
  }

  if (!user && publicGuest) {
    return (
      <div className="app-guest">
        <header className="app-guest-header">
          <div>
            <p className="app-guest-title">
              {pathname.startsWith('/shopee-live')
                ? 'Shopee Livestream API'
                : pathname.startsWith('/shopee-ams')
                  ? 'Shopee Affiliate API'
                : pathname.startsWith('/tiktok-shop')
                  ? 'TikTok Shop API'
                : pathname.startsWith('/shopify')
                  ? 'Shopify API'
                : shopeeAuthGuest ? 'Shopee Ads API' : 'Tracker Garansi'}
            </p>
            <p className="app-guest-sub">
              {pathname.startsWith('/shopee-live')
                ? 'Authorize app Live ke toko seller'
                : pathname.startsWith('/shopee-ams')
                  ? 'Authorize app Affiliate ke toko seller'
                : pathname.startsWith('/tiktok-shop')
                  ? 'Authorize app TikTok Shop ke toko seller'
                : pathname.startsWith('/shopify')
                  ? 'Authorize app Shopify ke toko seller'
                : shopeeAuthGuest
                  ? 'Authorize app Ads ke toko seller'
                  : 'Halaman khusus input proses garansi'}
            </p>
          </div>
          <p className="app-guest-brand">Kilap Premium</p>
        </header>
        <main className="app-main">
          <div key={pathname} className="page-enter app-page ds-page">{children}</div>
        </main>
      </div>
    )
  }

  if (!user) return null

  const railCollapsed = !isMobile && collapsed

  return (
    <div className="app-shell">
      {isMobile ? (
        <button
          type="button"
          className={`sidebar-backdrop${mobileOpen ? ' is-open' : ''}`}
          aria-label="Tutup menu"
          aria-hidden={!mobileOpen}
          tabIndex={mobileOpen ? 0 : -1}
          onClick={() => setMobileOpen(false)}
        />
      ) : null}
      <Sidebar
        collapsed={railCollapsed}
        setCollapsed={setCollapsedFromUser}
        narrow={narrow}
        isMobile={isMobile}
        drawerOpen={mobileOpen}
        onCloseDrawer={() => setMobileOpen(false)}
        activePlatform={activePlatform}
        setActivePlatform={setActivePlatform}
        access={access}
        branding={site}
      />
      <div className={`app-frame${railCollapsed ? ' is-collapsed' : ''}${isMobile ? ' is-mobile' : ''}`}>
        {site.maintenance && access?.isAdmin ? (
          <div className="maintenance-admin-banner" role="status">
            Mode maintenance aktif · v{site.version} · user biasa melihat halaman Maintenance
          </div>
        ) : null}
        <Topbar
          navOpen={mobileOpen}
          onOpenNav={() => setMobileOpen(true)}
          access={access}
        />
        <PageSlot pathname={pathname}>{children}</PageSlot>
      </div>
    </div>
  )
}
