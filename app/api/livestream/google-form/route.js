import {
  formWebhookAuthorized,
  ingestGoogleFormBody,
} from '../../../../lib/livestreamGoogleForm.js'

export const dynamic = 'force-dynamic'

export async function GET() {
  return Response.json({
    status: 'Google Form livestream webhook aktif',
  }, {
    headers: { 'Cache-Control': 'no-store' },
  })
}

export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}))
    if (!formWebhookAuthorized(request, body)) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 })
    }
    const result = await ingestGoogleFormBody(body)
    return Response.json({
      ...result,
      message: `${result.sessions || 0} sesi host dari Google Form (${result.inserted || 0} baru, ${result.updated || 0} diperbarui, ${result.removed || 0} dihapus)`,
    }, {
      headers: { 'Cache-Control': 'no-store' },
    })
  } catch (err) {
    return Response.json({ error: err.message }, { status: 400 })
  }
}
