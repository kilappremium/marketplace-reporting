export function toastClass(message) {
  const text = String(message || '')
  const ok = text.startsWith('ok:') || text.startsWith('✅')
  return `app-toast ${ok ? 'is-ok' : 'is-error'}`
}

export function toastText(message) {
  return String(message || '').replace(/^(ok:|✅|❌)\s*/, '')
}
