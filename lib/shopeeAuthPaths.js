export function isShopeeAuthPublicPath(pathname) {
  const path = String(pathname || '')
  return (
    path === '/shopee-auth' ||
    path === '/api/shopee-auth' ||
    path === '/shopee-live-auth' ||
    path === '/api/shopee-live-auth' ||
    path === '/shopee-ams-auth' ||
    path === '/api/shopee-ams-auth'
  )
}

export function isShopifyAuthPublicPath(pathname) {
  const path = String(pathname || '')
  return path === '/shopify-connect' || path === '/api/shopify/callback'
}

export function isTiktokShopAuthPublicPath(pathname) {
  const path = String(pathname || '')
  return (
    path === '/tiktok-shop-auth' ||
    path === '/api/tiktok-shop-auth' ||
    path === '/api/marketplace/callback'
  )
}
