const ADS_SHOP_PREFIX = 'ads:'
const LIVE_SHOP_PREFIX = 'live:'
const AMS_SHOP_PREFIX = 'ams:'

export function getShopPartnerCreds() {
  const partnerId = process.env.SHOPEE_PARTNER_ID
  const partnerKey = process.env.SHOPEE_PARTNER_KEY
  if (!partnerId || !partnerKey) {
    throw new Error('SHOPEE_PARTNER_ID or SHOPEE_PARTNER_KEY is not set.')
  }
  return {
    partnerId: String(partnerId),
    partnerKey: String(partnerKey),
    app: 'shop',
  }
}

export function hasAdsPartnerCreds() {
  return Boolean(process.env.SHOPEE_ADS_PARTNER_ID && process.env.SHOPEE_ADS_PARTNER_KEY)
}

export function getAdsPartnerCreds() {
  const partnerId = process.env.SHOPEE_ADS_PARTNER_ID
  const partnerKey = process.env.SHOPEE_ADS_PARTNER_KEY
  if (!partnerId || !partnerKey) {
    throw new Error(
      'SHOPEE_ADS_PARTNER_ID atau SHOPEE_ADS_PARTNER_KEY belum diset. Isi Partner Key app Ads di server.'
    )
  }
  return {
    partnerId: String(partnerId),
    partnerKey: String(partnerKey),
    app: 'ads',
  }
}

export function hasAmsPartnerCreds() {
  return Boolean(process.env.SHOPEE_AMS_PARTNER_ID && process.env.SHOPEE_AMS_PARTNER_KEY)
}

export function getAmsPartnerCreds() {
  const partnerId = process.env.SHOPEE_AMS_PARTNER_ID
  const partnerKey = process.env.SHOPEE_AMS_PARTNER_KEY
  if (!partnerId || !partnerKey) {
    throw new Error(
      'SHOPEE_AMS_PARTNER_ID atau SHOPEE_AMS_PARTNER_KEY belum diset. Isi Partner Key app Affiliate di server.'
    )
  }
  return {
    partnerId: String(partnerId),
    partnerKey: String(partnerKey),
    app: 'ams',
  }
}

export function hasLivePartnerCreds() {
  return Boolean(process.env.SHOPEE_LIVE_PARTNER_ID && process.env.SHOPEE_LIVE_PARTNER_KEY)
}

export function getLivePartnerCreds() {
  const partnerId = process.env.SHOPEE_LIVE_PARTNER_ID
  const partnerKey = process.env.SHOPEE_LIVE_PARTNER_KEY
  if (!partnerId || !partnerKey) {
    throw new Error(
      'SHOPEE_LIVE_PARTNER_ID atau SHOPEE_LIVE_PARTNER_KEY belum diset. Isi Partner Key app Livestream di server.'
    )
  }
  return {
    partnerId: String(partnerId),
    partnerKey: String(partnerKey),
    app: 'live',
  }
}

export function isAdsConnection(connection) {
  const shopId = String(connection?.shop_id || '')
  const adsPartnerId = String(process.env.SHOPEE_ADS_PARTNER_ID || '')
  return (
    shopId.startsWith(ADS_SHOP_PREFIX) ||
    (Boolean(adsPartnerId) && String(connection?.partner_id || '') === adsPartnerId)
  )
}

export function isLiveConnection(connection) {
  const shopId = String(connection?.shop_id || '')
  const livePartnerId = String(process.env.SHOPEE_LIVE_PARTNER_ID || '')
  return (
    shopId.startsWith(LIVE_SHOP_PREFIX) ||
    (Boolean(livePartnerId) && String(connection?.partner_id || '') === livePartnerId)
  )
}

export function isAmsConnection(connection) {
  const shopId = String(connection?.shop_id || '')
  const amsPartnerId = String(process.env.SHOPEE_AMS_PARTNER_ID || '')
  return (
    shopId.startsWith(AMS_SHOP_PREFIX) ||
    (Boolean(amsPartnerId) && String(connection?.partner_id || '') === amsPartnerId)
  )
}

export function realShopId(connectionOrShopId) {
  const shopId =
    connectionOrShopId && typeof connectionOrShopId === 'object'
      ? connectionOrShopId.shop_id
      : connectionOrShopId
  return String(shopId || '')
    .replace(new RegExp(`^${ADS_SHOP_PREFIX}`), '')
    .replace(new RegExp(`^${LIVE_SHOP_PREFIX}`), '')
    .replace(new RegExp(`^${AMS_SHOP_PREFIX}`), '')
}

export function adsConnectionShopId(shopId) {
  return `${ADS_SHOP_PREFIX}${realShopId(shopId)}`
}

export function liveConnectionShopId(shopId) {
  return `${LIVE_SHOP_PREFIX}${realShopId(shopId)}`
}

export function amsConnectionShopId(shopId) {
  return `${AMS_SHOP_PREFIX}${realShopId(shopId)}`
}

export function credsForConnection(connection) {
  if (isLiveConnection(connection)) return getLivePartnerCreds()
  if (isAdsConnection(connection)) return getAdsPartnerCreds()
  if (isAmsConnection(connection)) return getAmsPartnerCreds()
  return getShopPartnerCreds()
}
