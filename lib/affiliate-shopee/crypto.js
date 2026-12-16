import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto'

export const SENSITIVE_FIELDS = [
  'kontak',
  'alamat',
  'rek_tujuan',
  'payment_info',
  'shipping_info',
  'kontak_official',
  'penerima',
  'pic',
]

const ENC_TO_PLAIN = {
  kontak_enc: 'kontak',
  alamat_enc: 'alamat',
  rek_tujuan_enc: 'rek_tujuan',
  payment_enc: 'payment_info',
  shipping_enc: 'shipping_info',
  penerima_enc: 'penerima',
  pic_enc: 'pic',
}

const FIELD_KIND = {
  kontak: 'phone',
  alamat: 'address',
  rek_tujuan: 'bank',
  payment_info: 'bank',
  shipping_info: 'address',
  kontak_official: 'phone',
  penerima: 'address',
  pic: 'phone',
}

const PREFIX = 'enc:v1:'

function keyBytes() {
  const raw = String(process.env.AFFILIATE_DATA_KEY || '').trim()
  if (!raw) {
    const err = new Error('AFFILIATE_DATA_KEY belum diset.')
    err.status = 500
    throw err
  }
  if (/^[0-9a-f]{64}$/i.test(raw)) return Buffer.from(raw, 'hex')
  return createHash('sha256').update(raw).digest()
}

export function isEncrypted(value) {
  const text = bufferToText(value)
  return text.startsWith(PREFIX)
}

function bufferToText(value) {
  if (value == null || value === '') return ''
  if (Buffer.isBuffer(value)) return value.toString('utf8')
  if (typeof value === 'object' && value.type === 'Buffer' && Array.isArray(value.data)) {
    return Buffer.from(value.data).toString('utf8')
  }
  return String(value)
}

export function encryptSecret(value) {
  const text = String(value ?? '').trim()
  if (!text) return null
  if (isEncrypted(text)) return text
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', keyBytes(), iv)
  const encrypted = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return `${PREFIX}${iv.toString('base64url')}:${tag.toString('base64url')}:${encrypted.toString('base64url')}`
}

export function encryptSecretBuf(value) {
  const text = encryptSecret(value)
  return text ? Buffer.from(text, 'utf8') : null
}

export function decryptSecret(value) {
  const text = bufferToText(value).trim()
  if (!text) return ''
  if (!isEncrypted(text)) return text
  const parts = text.slice(PREFIX.length).split(':')
  if (parts.length !== 3) return ''
  try {
    const [ivB64, tagB64, dataB64] = parts
    const decipher = createDecipheriv('aes-256-gcm', keyBytes(), Buffer.from(ivB64, 'base64url'))
    decipher.setAuthTag(Buffer.from(tagB64, 'base64url'))
    return Buffer.concat([
      decipher.update(Buffer.from(dataB64, 'base64url')),
      decipher.final(),
    ]).toString('utf8')
  } catch {
    return ''
  }
}

export function last4Digits(value) {
  const digits = String(value || '').replace(/\D/g, '')
  return digits ? digits.slice(-4) : null
}

export function maskPhone(plain) {
  const digits = String(plain || '').replace(/\D/g, '')
  if (!digits) return ''
  if (digits.length < 7) return `${digits.slice(0, 2)}****`
  return `${digits.slice(0, 4)}****${digits.slice(-3)}`
}

export function maskBank(plain) {
  const text = String(plain || '').trim()
  if (!text) return ''
  const digits = text.replace(/\D/g, '')
  const bank = text.replace(/[0-9]/g, ' ').replace(/\s+/g, ' ').trim().split(' ')[0] || ''
  const tail = digits.slice(-4)
  return [bank, tail ? `****${tail}` : '****'].filter(Boolean).join(' ')
}

export function maskAddress(plain) {
  const parts = String(plain || '')
    .split(/[,\n]/)
    .map((part) => part.trim())
    .filter(Boolean)
  return parts[parts.length - 1] || '****'
}

export function maskSecret(value, kind = 'phone') {
  const text = String(value || '').trim()
  if (!text) return ''
  if (kind === 'bank') return maskBank(text)
  if (kind === 'address') return maskAddress(text)
  return maskPhone(text)
}

export function encryptFields(row, fields = SENSITIVE_FIELDS) {
  if (!row) return row
  const next = { ...row }
  for (const key of fields) {
    if (next[key] == null || next[key] === '') {
      if (next[key] === '') next[key] = null
      continue
    }
    next[key] = encryptSecret(next[key])
  }
  return next
}

export function revealFields(row, { isAdmin, fields = SENSITIVE_FIELDS } = {}) {
  if (!row) return row
  const next = { ...row }
  for (const [encKey, plainKey] of Object.entries(ENC_TO_PLAIN)) {
    if (next[encKey] == null) continue
    if (next[plainKey] == null || next[plainKey] === '') {
      next[plainKey] = decryptSecret(next[encKey])
    }
    delete next[encKey]
  }
  for (const key of fields) {
    if (!(key in next)) continue
    const plain = decryptSecret(next[key])
    next[key] = isAdmin ? plain : maskSecret(plain, FIELD_KIND[key] || 'phone')
  }
  return next
}

export function scrubAudit(row, fields = SENSITIVE_FIELDS) {
  if (!row || typeof row !== 'object') return row
  const next = { ...row }
  for (const key of fields) {
    if (next[key]) next[key] = '[redacted]'
  }
  for (const encKey of Object.keys(ENC_TO_PLAIN)) {
    if (next[encKey]) next[encKey] = '[redacted]'
  }
  return next
}
