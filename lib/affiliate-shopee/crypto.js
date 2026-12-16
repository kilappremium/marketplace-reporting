import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto'

function maskSecret(value) {
  const text = String(value || '').trim()
  if (!text) return ''
  if (text.length <= 4) return '****'
  return `${text.slice(0, 4)}${'*'.repeat(Math.min(6, text.length - 4))}${text.slice(-3)}`
}

export const SENSITIVE_FIELDS = [
  'kontak',
  'alamat',
  'rek_tujuan',
  'payment_info',
  'shipping_info',
  'kontak_official',
]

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
  return String(value || '').startsWith(PREFIX)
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

export function decryptSecret(value) {
  const text = String(value ?? '').trim()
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
  for (const key of fields) {
    if (!(key in next)) continue
    const plain = decryptSecret(next[key])
    next[key] = isAdmin ? plain : maskSecret(plain)
  }
  return next
}

export function scrubAudit(row, fields = SENSITIVE_FIELDS) {
  if (!row || typeof row !== 'object') return row
  const next = { ...row }
  for (const key of fields) {
    if (next[key]) next[key] = '[redacted]'
  }
  return next
}
