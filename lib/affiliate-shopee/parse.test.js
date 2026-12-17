import test from 'node:test'
import assert from 'node:assert/strict'
import {
  normalizeUsername,
  normalizeVideoLink,
  normalizeContact,
  normalizePlatform,
  parseMoney,
  parseMoneyField,
  parseDateId,
  parseAmsPaste,
  parseDashboardPaste,
  parseVideoPaste,
  parseCount,
  parseView,
  parseSow,
  splitUsernames,
} from './parse.js'
import { aov, cvr, growthPct, netProfitProduct, gmvStabilityPct, evaluatePaid } from './metrics.js'
import { momGrowth, toKpiGrowth } from './format.js'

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

test('view 17K dan 1,2rb', () => {
  assert.equal(parseView('17K'), 17000)
  assert.equal(parseView('1,2rb'), 1200)
  assert.equal(parseView('1,5jt'), 1_500_000)
})

test('paste video view 17K', () => {
  const rows = parseVideoPaste('16/12/26\thttps://shp.ee/abc\tlitlebabyangel\tShopee Video\tMonsta Shine\t17K\tRp 10.000\t2\t1\tRp 1.000')
  assert.equal(rows[0].view, 17000)
  assert.equal(rows[0].terjual, 2)
})

test('paste AMS harian', () => {
  const rows = parseAmsPaste('16/12/26\tRp 10.000\t2\t1\t100\tRp 1.000\t3\t1')
  assert.equal(rows[0].tanggal, '2026-12-16')
  assert.equal(rows[0].gmv, 10000)
  assert.equal(rows[0].items_sold, 2)
})

test('paste dashboard media sosial', () => {
  const rows = parseDashboardPaste('16/12/26\tFacebook\tlitlebabyangel\thttps://facebook.com/reel/1\tMonsta Shine\t17K\tRp 10.000\t2')
  assert.equal(rows.length, 1)
  assert.equal(rows[0].tanggal, '2026-12-16')
  assert.equal(rows[0].platform, 'facebook')
  assert.equal(rows[0].view, 17000)
  assert.equal(rows[0].gmv, 10000)
  assert.equal(rows[0].terjual, 2)
})

test('GMV 4 juta tepat lulus', () => {
  const result = evaluatePaid({
    gmv1: 2_000_000,
    gmv2: 2_000_000,
    totalContent: 10,
    driveSales: 6,
  })
  assert.equal(result.pass_gmv, true)
})

test('metrik pembagi 0 dan margin kosong', () => {
  assert.equal(aov(100, 0), null)
  assert.equal(cvr(2, 0), null)
  assert.equal(growthPct(10, 0), 'baru')
  assert.equal(netProfitProduct(100, null, 10), null)
  assert.equal(netProfitProduct(1000, 20, 50), 150)
  assert.equal(gmvStabilityPct(60, 100), 0.6)
})

test('kpi growth badge memakai persen seperti halaman lain', () => {
  assert.equal(toKpiGrowth(0.084), 8.4)
  assert.equal(toKpiGrowth('baru'), null)
  assert.equal(momGrowth([{ gmv: 100 }, { gmv: 150 }], 'gmv'), 50)
})

test('evaluasi paid productive 40% lulus sesuai sheet', () => {
  const result = evaluatePaid({
    gmv1: 2_000_000,
    gmv2: 2_500_000,
    totalContent: 10,
    driveSales: 4,
  })
  assert.equal(result.pass_productive, true)
  assert.equal(result.pass_stability, true)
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
  assert.equal(result.score, 6)
  assert.equal(result.level, 4)
})

test('Rp1.534411 ditolak', () => {
  assert.equal(parseMoney('Rp1.534411'), null)
  assert.match(parseMoneyField('Rp1.534411').error, /tidak valid/)
})

test('kontak rumus Excel', () => {
  assert.equal(normalizeContact('=62-8586940386'), '628586940386')
  assert.equal(normalizeContact('+62 858.6940 386'), '628586940386')
})

test('SOW dan platform', () => {
  assert.deepEqual(parseSow('3 Shopee Video'), { sow: '3 Shopee Video', sow_qty: 3, sow_format: 'shopee_video' })
  assert.equal(parseSow('8x Shopee Live').sow_qty, 8)
  assert.equal(parseSow('8x Shopee Live').sow_format, 'shopee_live')
  assert.equal(normalizePlatform('Instagram Reels'), 'instagram')
})

test('username multi-akun', () => {
  assert.deepEqual(splitUsernames('@Ana\nKilapPremium'), ['ana', 'kilappremium'])
})

test('evaluasi paid pembagi 0 jadi 0', () => {
  const result = evaluatePaid({ gmv1: 0, gmv2: 100, totalContent: 0, driveSales: 2 })
  assert.equal(result.growth, 0)
  assert.equal(result.stability, 0)
  assert.equal(result.productive_rate, 0)
  assert.equal(result.pass_gmv, false)
  assert.equal(result.final_status, 'Not Yet')
})
