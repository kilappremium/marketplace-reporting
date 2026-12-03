'use client'
import { useCallback, useEffect, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'

const STORE_KEY = 'kilap-ams-filters'

const DEFAULTS = {
  period: '7d',
  channel: 'AllChannel',
  orderType: 'ConfirmedOrder',
  customStart: '',
  customEnd: '',
}

const DASHBOARD_CHANNELS = ['AllChannel', 'LiveStreaming', 'ShopeeVideo', 'SocialMedia', 'MetaAds']
const CONTENT_CHANNELS = ['ShopeeVideo', 'LiveStreaming', 'Facebook', 'Instagram']

function readStore() {
  try {
    const raw = sessionStorage.getItem(STORE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function writeStore(filters) {
  try {
    sessionStorage.setItem(STORE_KEY, JSON.stringify({
      period: filters.period,
      channel: filters.channel,
      orderType: filters.orderType,
      customStart: filters.customStart,
      customEnd: filters.customEnd,
    }))
  } catch {
    // ignore quota / private mode
  }
}

function readUrl() {
  if (typeof window === 'undefined') return {}
  const q = new URLSearchParams(window.location.search)
  const next = {}
  if (q.get('period')) next.period = q.get('period')
  if (q.get('channel')) next.channel = q.get('channel')
  if (q.get('orderType')) next.orderType = q.get('orderType')
  if (q.get('dateStart')) next.customStart = q.get('dateStart')
  if (q.get('dateEnd')) next.customEnd = q.get('dateEnd')
  return next
}

function normalize(page, filters) {
  const next = { ...DEFAULTS, ...filters }
  if (!['today', 'yesterday', '7d', '14d', 'month', 'custom'].includes(next.period)) {
    next.period = '7d'
  }
  if (next.orderType !== 'PlacedOrder') next.orderType = 'ConfirmedOrder'
  if (page === 'content') {
    if (!CONTENT_CHANNELS.includes(next.channel)) {
      next.channel = next.channel === 'LiveStreaming' ? 'LiveStreaming' : 'ShopeeVideo'
    }
  } else if (!DASHBOARD_CHANNELS.includes(next.channel)) {
    next.channel = 'AllChannel'
  }
  return next
}

export function amsFilterQuery(filters) {
  const q = new URLSearchParams()
  if (filters.period && filters.period !== '7d') q.set('period', filters.period)
  if (filters.channel && filters.channel !== 'AllChannel') q.set('channel', filters.channel)
  if (filters.orderType && filters.orderType !== 'ConfirmedOrder') q.set('orderType', filters.orderType)
  if (filters.customStart) q.set('dateStart', filters.customStart)
  if (filters.customEnd) q.set('dateEnd', filters.customEnd)
  return q.toString()
}

export function useAmsFilters({ page = 'dashboard' } = {}) {
  const router = useRouter()
  const pathname = usePathname()
  const [filters, setFilters] = useState(() => normalize(page, DEFAULTS))
  const [hydrated, setHydrated] = useState(false)

  useEffect(() => {
    const next = normalize(page, { ...readStore(), ...readUrl() })
    setFilters(next)
    writeStore(next)
    setHydrated(true)
  }, [page])

  const patch = useCallback((update) => {
    setFilters((prev) => {
      const raw = typeof update === 'function' ? update(prev) : { ...prev, ...update }
      const next = normalize(page, raw)
      writeStore(next)
      const qs = amsFilterQuery(next)
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false })
      return next
    })
  }, [page, pathname, router])

  return {
    period: filters.period,
    channel: filters.channel,
    orderType: filters.orderType,
    customStart: filters.customStart,
    customEnd: filters.customEnd,
    patch,
    hydrated,
    query: amsFilterQuery(filters),
  }
}
