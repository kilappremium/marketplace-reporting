import { backfillSellerCentreSales } from '../lib/marketplace/providers/shopee.js'

const dateStart = process.argv[2] || '2026-09-01'
const dateEnd = process.argv[3] || '2026-10-07'

const result = await backfillSellerCentreSales({ dateStart, dateEnd })
console.log(JSON.stringify(result, null, 2))
