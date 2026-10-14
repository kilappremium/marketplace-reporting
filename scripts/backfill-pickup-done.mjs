import { backfillPickupDoneTimes } from '../lib/marketplace/providers/shopee.js'

const dateStart = process.argv[2] || '2026-06-25'
const dateEnd = process.argv[3] || '2026-08-05'

const result = await backfillPickupDoneTimes({ dateStart, dateEnd })
console.log(JSON.stringify(result, null, 2))
