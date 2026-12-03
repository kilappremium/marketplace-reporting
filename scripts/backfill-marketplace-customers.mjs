import nextEnv from '@next/env'

nextEnv.loadEnvConfig(process.cwd())

const { backfillShopeeCustomerIndex } = await import('../lib/marketplace/providers/shopee.js')
const {
  backfillTiktokShopTraffic,
  backfillTiktokCustomerIndex,
} = await import('../lib/marketplace/providers/tiktok.js')

const traffic = await backfillTiktokShopTraffic()
console.log('TRAFFIC', JSON.stringify(traffic))

const tiktok = await backfillTiktokCustomerIndex()
console.log('TIKTOK_CUSTOMERS', JSON.stringify(tiktok))

const shopee = await backfillShopeeCustomerIndex()
console.log('SHOPEE_CUSTOMERS', JSON.stringify(shopee))
