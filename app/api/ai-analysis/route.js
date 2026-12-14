import { generateAiText, aiStatus } from '../../../lib/ai/client.js'

export async function POST(request) {
  try {
    const body = await request.json()
    const { prompt } = body
    const requested = Number(body.max_tokens)
    const max_tokens = Number.isFinite(requested)
      ? Math.min(8192, Math.max(200, requested))
      : 4096
    const systemPrompt = typeof body.system === 'string' && body.system.trim()
      ? body.system.trim()
      : undefined

    if (!prompt) {
      return Response.json({ error: 'Prompt tidak boleh kosong' }, { status: 400 })
    }

    try {
      const result = await generateAiText(prompt, { max_tokens, systemPrompt })
      return Response.json({ text: result.text, model_used: result.model_used })
    } catch (err) {
      const status = err.status || 500
      if (status === 400) {
        return Response.json({
          error: err.message,
          full_response: err.full_response,
          status_code: status,
        }, { status: 400 })
      }
      if (status === 429) {
        return Response.json({ error: err.message }, { status: 429 })
      }
      if (String(err.message || '').includes('API_KEY tidak ditemukan')) {
        return Response.json({ error: err.message }, { status: 500 })
      }
      return Response.json({ error: err.message }, { status: status >= 400 ? status : 500 })
    }
  } catch (err) {
    console.error('[AI Analysis Error]', err)
    return Response.json({ error: 'Server error: ' + err.message }, { status: 500 })
  }
}

export async function GET() {
  return Response.json({
    status: 'API route aktif',
    ...aiStatus(),
  })
}
