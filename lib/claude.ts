import 'server-only'
import Anthropic from '@anthropic-ai/sdk'

export const claude = new Anthropic()
export const MODEL = process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5'
