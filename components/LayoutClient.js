'use client'
import { useState, useEffect } from 'react'
import { usePathname } from 'next/navigation'
import { supabase } from '../lib/supabase'
import { isGaransiPublicPath } from '../lib/garansi/constants'
import { isShopeeAuthPublicPath } from '../lib/shopeeAuthPaths'
import Sidebar from './Sidebar'
import Topbar from './Topbar'

function isPublicPage(pathname) {
  return pathname === '/login' || isGaransiPublicPath(pathname) || isShopeeAuthPublicPath(pathname)
}

export default function LayoutClient({ children }) {
  const [collapsed, setCollapsed]         = useState(false)
  const [activePlatform, setActivePlatform] = useState('shopee')
  const [authChecked, setAuthChecked]     = useState(false)
  const [user, setUser]                   = useState(null)
  const pathname = usePathname()
  const garansiGuest = isGaransiPublicPath(pathname)
  const shopeeAuthGuest = isShopeeAuthPublicPath(pathname)
  const publicGuest = garansiGuest || shopeeAuthGuest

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

  if (pathname === '/login') {
    return <>{children}</>
  }

  if (!authChecked) {
    return (
      <div style={{
        minHeight: '100vh', display: 'flex',
        alignItems: 'center', justifyContent: 'center',
        background: '#FFF8F5',
      }}>
        <div style={{
          width: 40, height: 40, borderRadius: '50%',
          border: '3px solid #FFE0CC',
          borderTop: '3px solid #FF6B35',
          animation: 'spin 1s linear infinite',
        }} />
        <style>{`@keyframes spin { to { transform: rotate(360deg) } }`}</style>
      </div>
    )
  }

  if (!user && publicGuest) {
    return (
      <div style={{ minHeight: '100vh', background: '#FFF8F5' }}>
        <header style={{
          height: 60, background: '#fff', borderBottom: '1px solid #FFE0CC',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '0 24px', position: 'sticky', top: 0, zIndex: 99,
          boxShadow: '0 2px 8px rgba(255,100,0,0.06)',
        }}>
          <div>
            <p style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#1A1A1A' }}>
              {pathname.startsWith('/shopee-live')
                ? 'Shopee Livestream API'
                : pathname.startsWith('/shopee-ams')
                  ? 'Shopee Affiliate API'
                : shopeeAuthGuest ? 'Shopee Ads API' : 'Tracker Garansi'}
            </p>
            <p style={{ margin: 0, fontSize: 11, color: '#9CA3AF' }}>
              {pathname.startsWith('/shopee-live')
                ? 'Authorize app Live ke toko seller'
                : pathname.startsWith('/shopee-ams')
                  ? 'Authorize app Affiliate ke toko seller'
                : shopeeAuthGuest
                  ? 'Authorize app Ads ke toko seller'
                  : 'Halaman khusus input proses garansi'}
            </p>
          </div>
          <p style={{ margin: 0, fontSize: 12, color: '#FF8C00', fontWeight: 600 }}>
            Kilap Premium
          </p>
        </header>
        <main style={{ maxWidth: 1180, margin: '0 auto', padding: '24px 16px 40px' }}>
          {children}
        </main>
      </div>
    )
  }

  if (!user) return null

  return (
    <div style={{ display: 'flex', minHeight: '100vh', background: '#FFF8F5' }}>
      <Sidebar
        collapsed={collapsed}
        setCollapsed={setCollapsed}
        activePlatform={activePlatform}
        setActivePlatform={setActivePlatform}
      />
      <div style={{
        marginLeft: collapsed ? 64 : 240,
        flex: 1, minHeight: '100vh',
        transition: 'margin-left 0.2s ease',
        display: 'flex', flexDirection: 'column',
      }}>
        <Topbar />
        <main style={{ flex: 1, padding: '24px' }}>
          {children}
        </main>
      </div>
    </div>
  )
}
