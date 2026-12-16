/**
 * AI client for dashboard widgets (/api/ai-analysis).
 * Claude via the shared SDK in lib/claude.ts. Groq only if that key is missing.
 */
import 'server-only'
import Anthropic from '@anthropic-ai/sdk'
import { anthropicKey, getClaude, MODEL as CLAUDE_MODEL } from '../claude'

export { CLAUDE_MODEL }

export const GROQ_MODELS = [
  process.env.GROQ_MODEL,
  'openai/gpt-oss-120b',
  'qwen/qwen3.8-27b',
  'openai/gpt-oss-20b',
].filter((model, index, list) => model && list.indexOf(model) === index)

export function aiStatus() {
  const hasClaude = Boolean(anthropicKey())
  return {
    anthropic_key_exists: hasClaude,
    groq_key_exists: Boolean(process.env.GROQ_API_KEY),
    claude_model: CLAUDE_MODEL,
    groq_models: GROQ_MODELS,
    primary: hasClaude ? `anthropic:${CLAUDE_MODEL}` : `groq:${GROQ_MODELS[0] || '-'}`,
  }
}

function supportsReasoning(model) {
  return String(model).startsWith('openai/gpt-oss')
}

function extractText(message) {
  return String(message?.content || message?.reasoning || '').trim()
}

/** Claude only (no Groq fallback). Returns null when ANTHROPIC_API_KEY is not set. */
export async function generateWithClaude(prompt, options = {}) {
  if (!anthropicKey()) return null

  const max_tokens = options.max_tokens ?? 4096
  const body = {
    model: CLAUDE_MODEL,
    max_tokens,
    messages: options.messages?.length
      ? options.messages
      : [{ role: 'user', content: prompt }],
  }
  if (options.systemPrompt) body.system = options.systemPrompt

  try {
    const msg = await getClaude().messages.create(body)
    const text = msg.content
      .filter((part) => part.type === 'text' && part.text)
      .map((part) => part.text)
      .join('\n')
      .trim()
    if (!text) return null
    return {
      text,
      model_used: `anthropic:${CLAUDE_MODEL}`,
      model: msg.model || CLAUDE_MODEL,
      usage: {
        input_tokens: Number(msg.usage?.input_tokens) || 0,
        output_tokens: Number(msg.usage?.output_tokens) || 0,
      },
    }
  } catch (err) {
    const status = Number(err?.status) || 502
    const error = new Error(err?.message || 'Claude error')
    error.type = err?.error?.type || err?.type || ''
    error.status = status === 429 ? 429 : (status >= 400 ? status : 502)
    error.retryable = status === 429 || status >= 500
    if (err instanceof Anthropic.APIError) {
      error.status = err.status === 429 ? 429 : (err.status >= 400 ? err.status : 502)
    }
    throw error
  }
}

async function generateWithGroq(prompt, options = {}) {
  const apiKey = process.env.GROQ_API_KEY
  if (!apiKey) {
    throw Object.assign(new Error('GROQ_API_KEY tidak ditemukan'), { status: 500 })
  }

  const max_tokens = options.max_tokens ?? 1000
  const temperature = options.temperature ?? 0.7
  const messages = []
  if (options.systemPrompt) {
    messages.push({ role: 'system', content: options.systemPrompt })
  }
  if (options.messages?.length) {
    messages.push(...options.messages)
  } else {
    messages.push({ role: 'user', content: prompt })
  }

  let lastError = ''
  let sawRateLimit = false

  for (const model of GROQ_MODELS) {
    try {
      const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages,
          max_tokens,
          temperature,
          ...(supportsReasoning(model) ? {
            reasoning_effort: options.reasoning_effort || 'medium',
          } : {}),
        }),
      })

      const data = await response.json()
      const text = extractText(data.choices?.[0]?.message)

      if (response.ok && !data.error && text) {
        return { text, model_used: `groq:${model}` }
      }

      const code = data.error?.code || ''
      const errorMessage = String(data.error?.message || '')
      const retryable =
        code === 'rate_limit_exceeded' ||
        code === 'model_decommissioned' ||
        code === 'model_not_found' ||
        response.status === 429 ||
        /reasoning|unsupported|invalid/i.test(errorMessage)

      if (retryable) {
        if (code === 'rate_limit_exceeded' || response.status === 429) {
          sawRateLimit = true
        }
        console.warn(
          `[AI] Model ${model} tidak tersedia (${code || response.status}), mencoba model berikutnya...`
        )
        lastError = `${model}: ${data.error?.message || 'tidak tersedia'}`
        continue
      }

      if (response.ok && !text) {
        lastError = `${model}: response kosong`
        continue
      }

      throw Object.assign(
        new Error(data.error?.message || 'Unknown AI error'),
        { status: 400, full_response: data }
      )
    } catch (err) {
      if (err.status === 400) throw err
      console.error(`[AI] Fetch error untuk model ${model}:`, err.message)
      lastError = err.message
      continue
    }
  }

  throw Object.assign(
    new Error(
      sawRateLimit
        ? `Semua model AI sedang sibuk (rate limit). Coba lagi dalam beberapa menit. Detail: ${lastError}`
        : `Analisis AI gagal. Model Groq tidak tersedia. Detail: ${lastError}`
    ),
    { status: sawRateLimit ? 429 : 502 }
  )
}

/**
 * @param {string} prompt
 * @param {{ max_tokens?: number, temperature?: number, systemPrompt?: string, reasoning_effort?: string, messages?: Array<{role: string, content: string}> }} [options]
 * @returns {Promise<{ text: string, model_used: string }>}
 */
export async function generateAiText(prompt, options = {}) {
  const hasPrompt = Boolean(prompt) || Boolean(options.messages?.length)
  if (!hasPrompt) {
    throw new Error('Prompt tidak boleh kosong')
  }
  if (!anthropicKey() && !process.env.GROQ_API_KEY) {
    throw Object.assign(
      new Error('ANTHROPIC_API_KEY tidak ditemukan. Isi kunci Claude di .env.production lalu restart aplikasi.'),
      { status: 500 }
    )
  }

  if (anthropicKey()) {
    const claude = await generateWithClaude(prompt, options)
    if (claude) return claude
    throw Object.assign(new Error('Claude tidak mengembalikan teks'), { status: 502 })
  }

  return generateWithGroq(prompt, options)
}
