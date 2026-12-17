import test from 'node:test'
import assert from 'node:assert/strict'
import { compareVerify } from './import-affiliate-seed.mjs'

test('verify seed counts lolos jika sama', () => {
  const got = {
    creator: 1940, product: 50, video: 1029, social_perf: 302,
    social_gmv: 2408300, social_terjual: 32, social_view: 935115,
    reach_out: 1730, reach_esa: 288, reach_q3: 1442, deal: 292,
    sample_order: 23, sample_hpp: 799244, sample_ongkir: 140700,
    post: 743, seeding: 19, recovery: 151, rate_offer: 2, blacklist: 1,
    paid_deal: 5, paid_weekly: 32, paid_evaluation: 16, spending: 5,
    spending_nominal: 2640000, partner: 78, partner_mcn: 43, partner_clipper: 35,
    template: 12, resource_link: 17, schedule: 41, errors: 0,
    paid_oct: { 1: 1402667, 2: 1468738, 3: 1422390, 4: 578572 },
    paid_sept: { bimjarrr: 34246786, ridwan_keenan: 160727562, threeautocare: 28515875 },
    paid_okt_w1_kontrak_komisi: 2206474,
  }
  assert.equal(compareVerify(got).length, 0)
})

test('verify seed counts gagal jika GMV beda', () => {
  const diffs = compareVerify({ social_gmv: 1, paid_oct: {} })
  assert.ok(diffs.some((row) => row.key === 'social_gmv'))
})
