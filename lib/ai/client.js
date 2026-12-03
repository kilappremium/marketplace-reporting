/**
 * AI client used by /api/ai-analysis.
 * Prefers Claude Sonnet when ANTHROPIC_API_KEY is set, then falls back to Groq.
 */

export const CLAUDE_MODEL = process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5'

export const GROQ_MODELS = [
  process.env.GROQ_MODEL,
  'openai/gpt-oss-120b',
  'qwen/qwen3.8-27b',
  'openai/gpt-oss-20b',
].filter((model, index, list) => model && list.indexOf(model) === index)

export function aiStatus() {
  return {
    anthropic_key_exists: Boolean(process.env.ANTHROPIC_API_KEY),
    groq_key_exists: Boolean(process.env.GROQ_API_KEY),
    claude_model: CLAUDE_MODEL,
    groq_models: GROQ_MODELS,
    primary: process.env.ANTHROPIC_API_KEY ? `anthropic:${CLAUDE_MODEL}` : `groq:${GROQ_MODELS[0] || '-'}`,
  }
}

function supportsReasoning(model) {
  return String(model).startsWith('openai/gpt-oss')
}

function extractText(message) {
  return String(message?.content || message?.reasoning || '').trim()
}

async function generateWithClaude(prompt, options = {}) {
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) return null

  const max_tokens = options.max_tokens ?? 1000
  const temperature = options.temperature ?? 0.7
  const body = {
    model: CLAUDE_MODEL,
    max_tokens,
    temperature,
    messages: [{ role: 'user', content: prompt }],
  }
  if (options.systemPrompt) body.system = options.systemPrompt

  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify(body),
  })

  const data = await response.json()
  const text = (data.content || [])
    .filter((part) => part?.type === 'text' && part.text)
    .map((part) => part.text)
    .join('\n')
    .trim()

  if (response.ok && !data.error && text) {
    return { text, model_used: `anthropic:${CLAUDE_MODEL}` }
  }

  const err = new Error(data.error?.message || `Claude error ${response.status}`)
  err.status = response.status === 429 ? 429 : (response.status >= 400 ? response.status : 502)
  err.retryable = response.status === 429 || response.status >= 500
  throw err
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
  messages.push({ role: 'user', content: prompt })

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
 * @param {{ max_tokens?: number, temperature?: number, systemPrompt?: string, reasoning_effort?: string }} [options]
 * @returns {Promise<{ text: string, model_used: string }>}
 */
export async function generateAiText(prompt, options = {}) {
  if (!prompt) {
    throw new Error('Prompt tidak boleh kosong')
  }
  if (!process.env.ANTHROPIC_API_KEY && !process.env.GROQ_API_KEY) {
    throw Object.assign(
      new Error('ANTHROPIC_API_KEY atau GROQ_API_KEY tidak ditemukan'),
      { status: 500 }
    )
  }

  if (process.env.ANTHROPIC_API_KEY) {
    try {
      const claude = await generateWithClaude(prompt, options)
      if (claude) return claude
    } catch (err) {
      console.warn(`[AI] Claude Sonnet gagal (${err.status || 'error'}): ${err.message}. Fallback ke Groq...`)
      if (!process.env.GROQ_API_KEY) throw err
    }
  }

  return generateWithGroq(prompt, options)
}
