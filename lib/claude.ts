import 'server-only'
import Anthropic from '@anthropic-ai/sdk'

function env(name: string) {
  return process.env[name]
}

export const MODEL = env('ANTHROPIC_MODEL') || 'claude-sonnet-5-5'

export function anthropicKey() {
  return env('ANTHROPIC_API_KEY') || ''
}

export function getClaude() {
  const apiKey = anthropicKey()
  if (!apiKey) {
    throw Object.assign(new Error('ANTHROPIC_API_KEY belum diisi di server.'), { status: 500 })
  }
  return new Anthropic({ apiKey })
}
