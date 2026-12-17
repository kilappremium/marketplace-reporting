import test from 'node:test'
import assert from 'node:assert/strict'
import {
  MONTHLY_GMV_TARGET,
  assertDailyMatchesPeriod,
  buildDailyTable,
  monthProgress,
  pickCreatorRows,
  sumDaily,
} from './creatorDaily.js'

test('hari kosong tetap muncul bernilai 0', () => {
  const daily = buildDailyTable('2026-12-01', '2026-12-03', [
    { tanggal: '2026-12-01', sales: 1000, orders: 1, items_sold: 1, clicks: 10, est_commission: 100 },
  ])
  assert.equal(daily.length, 3)
  assert.equal(daily[1].tanggal, '2026-12-02')
  assert.equal(daily[1].gmv, 0)
  assert.equal(daily[1].orders, 0)
})

test('total harian sama dengan angka periode kreator yang sama', () => {
  const period = { sales: 4000, orders: 3, items_sold: 5, clicks: 40, est_commission: 400 }
  const daily = buildDailyTable('2026-12-01', '2026-12-02', [
    { tanggal: '2026-12-01', affiliate_username: 'ana', ...period, sales: 1500, orders: 1, items_sold: 2, clicks: 10, est_commission: 150 },
    { tanggal: '2026-12-02', affiliate_username: 'ana', sales: 2500, orders: 2, items_sold: 3, clicks: 30, est_commission: 250 },
  ])
  const check = assertDailyMatchesPeriod(daily, { gmv: 4000, orders: 3, items_sold: 5, clicks: 40, commission: 400 })
  assert.equal(check.ok, true)
  assert.deepEqual(sumDaily(daily), check.period)
})

test('pickCreatorRows hanya username/id yang sama', () => {
  const rows = pickCreatorRows([
    { affiliate_username: 'Ana', sales: 1 },
    { affiliate_username: 'budi', sales: 2 },
    { affiliate_id: '99', affiliate_username: 'citra', sales: 3 },
  ], { username: 'ana' })
  assert.equal(rows.length, 1)
  assert.equal(rows[0].sales, 1)
  assert.equal(pickCreatorRows([{ affiliate_id: '99', sales: 3 }], { affiliateId: '99' }).length, 1)
})

test('run-rate sisa bulan berjalan', () => {
  const progress = monthProgress(10_000_000, '2026-12-01', '2026-12-17')
  assert.equal(progress.target, MONTHLY_GMV_TARGET)
  assert.equal(progress.leftDays, 15)
  assert.equal(progress.remaining, 20_000_000)
  assert.equal(progress.runRate, 20_000_000 / 15)
  assert.equal(monthProgress(1, '2026-11-01', '2026-12-17').runRate, null)
})
