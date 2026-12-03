export const DEFAULT_VERSION = '1.0.0'

export function parseVersion(value) {
  const match = String(value || '').trim().match(/^(\d+)\.(\d+)\.(\d+)$/)
  if (!match) return { major: 1, minor: 0, patch: 0 }
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
  }
}

export function formatVersion({ major, minor, patch }) {
  return `${major}.${minor}.${patch}`
}

export function bumpPatchVersion(value) {
  const next = parseVersion(value)
  next.patch += 1
  if (next.patch > 9) {
    next.minor += 1
    next.patch = 0
  }
  return formatVersion(next)
}

export function bumpMajorVersion(value) {
  const next = parseVersion(value)
  return formatVersion({ major: next.major + 1, minor: 0, patch: 0 })
}
