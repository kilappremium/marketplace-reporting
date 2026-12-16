import test from 'node:test'
import assert from 'node:assert/strict'

process.env.AFFILIATE_DATA_KEY = 'a'.repeat(64)

const { encryptSecret, decryptSecret, revealFields, scrubAudit, isEncrypted } = await import('./crypto.js')

test('ciphertext tidak berisi plaintext', () => {
  const plain = '08123456789'
  const locked = encryptSecret(plain)
  assert.equal(isEncrypted(locked), true)
  assert.equal(locked.includes(plain), false)
  assert.equal(decryptSecret(locked), plain)
})

test('admin lihat utuh, tim dimasking', () => {
  const row = { username: 'ana', kontak: encryptSecret('08123456789') }
  assert.equal(revealFields(row, { isAdmin: true }).kontak, '08123456789')
  assert.equal(revealFields(row, { isAdmin: false }).kontak.includes('*'), true)
  assert.equal(revealFields(row, { isAdmin: false }).kontak.includes('08123456789'), false)
})

test('audit log tidak simpan nilai sensitif', () => {
  const scrubbed = scrubAudit({ kontak: '0812', alamat: 'jl sudirman', gmv: 1 })
  assert.equal(scrubbed.kontak, '[redacted]')
  assert.equal(scrubbed.alamat, '[redacted]')
  assert.equal(scrubbed.gmv, 1)
})
