import fs from 'fs'
import path from 'path'
import { downloadNextMissingCompassFile, getAffiliateOverview } from '../lib/marketplace/providers/tiktok.js'

const workerFile = path.join(process.cwd(), 'data/compass/.sync-worker')
fs.mkdirSync(path.dirname(workerFile), { recursive: true })
fs.writeFileSync(workerFile, String(process.pid))

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

const pauseMs = 16 * 60 * 1000
const initialMs = Number(process.env.COMPASS_SYNC_INITIAL_MS || 0)
console.log('sync compass presets, jeda', pauseMs / 60000, 'menit antar file')
if (initialMs > 0) {
  console.log('jeda awal', Math.round(initialMs / 60000), 'menit')
  await sleep(initialMs)
}
for (let round = 1; round <= 40; round += 1) {
  const step = await downloadNextMissingCompassFile({ allowCreate: true, respectWorker: false })
  console.log('STEP', round, JSON.stringify(step))
  if (step.done) {
    console.log('SYNC DONE')
    break
  }
  if (step.ok && step.range) {
    const overview = await getAffiliateOverview({
      dateStart: step.range.dateStart,
      dateEnd: step.range.dateEnd,
      snapshotOnly: true,
    })
    console.log('CARDS', step.range.dateStart, step.range.dateEnd, JSON.stringify({
      gmv: overview.cards?.gmv || 0,
      items: overview.cards?.items || 0,
      refund: overview.cards?.refund || 0,
      commission: overview.cards?.commission || 0,
      videos: overview.cards?.videos || 0,
      lives: overview.cards?.lives || 0,
      posting: overview.cards?.postingCreators || 0,
      selling: overview.cards?.sellingCreators || 0,
      samples: overview.cards?.samples || 0,
      creators: overview.creatorCount || 0,
    }))
  }
  if (!step.done) await sleep(step.ok ? pauseMs : pauseMs)
}
