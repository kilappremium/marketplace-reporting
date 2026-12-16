import test from 'node:test'
import assert from 'node:assert/strict'
import {
  normalizeUsername,
  normalizeVideoLink,
  parseMoney,
  parseDateId,
  parseDashboardPaste,
  parseCount,
} from './parse.js'
import { aov, cvr, growthPct, netProfitProduct, gmvStabilityPct, evaluatePaid } from './metrics.js'

test('username lowercase tanpa @', () => {
  assert.equal(normalizeUsername(' @KilapPremium '), 'kilappremium')
})

test('link video buang query', () => {
  assert.equal(
    normalizeVideoLink('https://shp.ee/abc?utm=1#x'),
    'https://shp.ee/abc',
  )
})

test('uang Indonesia', () => {
  assert.equal(parseMoney('Rp 1.234.567'), 1234567)
  assert.equal(parseMoney('1,5 jt'), 1_500_000)
  assert.equal(parseMoney('20 rb'), 20_000)
  assert.equal(parseCount('1.234'), 1234)
})

test('tanggal DD/MM/YY dan ISO', () => {
  assert.equal(parseDateId('16/12/26'), '2026-12-16')
  assert.equal(parseDateId('2026-12-16'), '2026-12-16')
})

test('paste dashboard dengan header', () => {
  const rows = parseDashboardPaste('Tanggal\tGMV\tPesanan\n16/12/26\tRp 10.000\t2')
  assert.equal(rows.length, 1)
  assert.equal(rows[0].tanggal, '2026-12-16')
  assert.equal(rows[0].gmv, 10000)
  assert.equal(rows[0].pesanan, 2)
})

test('metrik pembagi 0 dan margin kosong', () => {
  assert.equal(aov(100, 0), null)
  assert.equal(cvr(2, 0), null)
  assert.equal(growthPct(10, 0), 'baru')
  assert.equal(netProfitProduct(100, null, 10), null)
  assert.equal(netProfitProduct(1000, 20, 50), 150)
  assert.equal(gmvStabilityPct(60, 100), 0.6)
})

test('evaluasi paid pass di 60%', () => {
  const result = evaluatePaid({
    gmv1: 2_000_000,
    gmv2: 2_500_000,
    totalContent: 10,
    driveSales: 6,
  })
  assert.equal(result.total_gmv, 4_500_000)
  assert.equal(result.pass_gmv, true)
  assert.equal(result.pass_productive, true)
  assert.equal(result.pass_stability, true)
  assert.equal(result.final_status, 'Strong Paid Candidate')
})
