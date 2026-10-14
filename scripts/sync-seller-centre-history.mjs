import { sync } from '../lib/marketplace/providers/shopee.js'

function addDays(iso, days) {
  const [year, month, day] = iso.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10)
}

const dateStart = process.argv[2] || '2026-01-01'
const dateEnd = process.argv[3] || '2026-10-07'
const windowDays = Number(process.argv[4] || 7)

const windows = []
let cursor = dateStart
while (cursor <= dateEnd) {
  const proposedEnd = addDays(cursor, windowDays - 1)
  const chunkEnd = proposedEnd < dateEnd ? proposedEnd : dateEnd
  windows.push({ dateStart: cursor, dateEnd: chunkEnd })
  cursor = addDays(chunkEnd, 1)
}

console.error(`HISTORY SYNC ${dateStart} .. ${dateEnd} windows=${windows.length} size=${windowDays}`)

const results = []
for (let i = 0; i < windows.length; i++) {
  const window = windows[i]
  const label = `${i + 1}/${windows.length} ${window.dateStart}..${window.dateEnd}`
  console.error(`START ${label}`)
  const started = Date.now()
  let lastError = null
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const result = await sync(window)
      const summary = {
        window: `${window.dateStart}..${window.dateEnd}`,
        success: true,
        attempt,
        total_orders: result.total_orders,
        upserted_orders: result.upserted_orders,
        escrow_ok: result.escrow_ok,
        escrow_failed: result.escrow_failed,
        sales_filled: result.sales_filled,
        sales_missing: result.sales_missing,
        affected_dates: result.affected_dates?.length || 0,
        updated_rows: result.updated_rows,
        inserted_rows: result.inserted_rows,
        ms: Date.now() - started,
      }
      results.push(summary)
      console.error(`DONE ${label} ${JSON.stringify(summary)}`)
      lastError = null
      break
    } catch (error) {
      lastError = error
      console.error(`RETRY ${label} attempt=${attempt} ${error.message}`)
    }
  }
  if (lastError) {
    const summary = {
      window: `${window.dateStart}..${window.dateEnd}`,
      success: false,
      error: lastError.message,
      ms: Date.now() - started,
    }
    results.push(summary)
    console.error(`FAIL ${label} ${lastError.message}`)
    throw lastError
  }
}

console.log(JSON.stringify({ dateStart, dateEnd, windows: results.length, results }, null, 2))
