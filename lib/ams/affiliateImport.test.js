import test from 'node:test'
import assert from 'node:assert/strict'
import {
  affiliateRowKey,
  keepImportedExtras,
  mergeAffiliateLists,
  parseAffiliateImportPaste,
} from './affiliateImport.js'

test('parse paste Performa affiliate menimpa username yang sama', () => {
  const rows = parseAffiliateImportPaste(
    'Username\tPenjualan\tPesanan\n@Ana\tRp 10.000\t2\nkilappremium\tRp 5.000\t1',
  )
  assert.equal(rows.length, 2)
  assert.equal(rows[0].affiliate_username, 'Ana')
  assert.equal(rows[0].sales, 10000)
  assert.equal(rows[1].affiliate_username, 'kilappremium')
})

test('merge kreator yang sama tidak dobel', () => {
  const existing = [
    { affiliate_username: 'ana', sales: 1000, orders: 1, source: 'api' },
    { affiliate_username: 'budi', sales: 2000, orders: 2, source: 'api' },
  ]
  const incoming = [
    { affiliate_username: 'Ana', sales: 9000, orders: 4 },
    { affiliate_username: 'citra', sales: 3000, orders: 1 },
  ]
  const merged = mergeAffiliateLists(existing, incoming)
  assert.equal(merged.total, 3)
  assert.equal(merged.updated, 1)
  assert.equal(merged.inserted, 1)
  const ana = merged.list.find((row) => affiliateRowKey(row) === 'user:ana')
  assert.equal(ana.sales, 9000)
  assert.equal(ana.source, 'import')
  assert.equal(merged.list.filter((row) => affiliateRowKey(row) === 'user:ana').length, 1)
})

test('sync API tetap menyimpan kreator import yang belum ada di snapshot', () => {
  const existing = [
    { affiliate_username: 'ana', sales: 9, source: 'import' },
    { affiliate_username: 'budi', sales: 2, source: 'import' },
  ]
  const incoming = [{ affiliate_username: 'ana', sales: 11 }]
  const extras = keepImportedExtras(existing, incoming)
  assert.deepEqual(extras.map((row) => row.affiliate_username), ['budi'])
})
