import {
  googleFormStatus,
  syncGoogleFormSessions,
} from '../../../../lib/livestreamGoogleForm.js'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function GET() {
  try {
    const status = await googleFormStatus()
    return Response.json(status, {
      headers: { 'Cache-Control': 'no-store' },
    })
  } catch (err) {
    return Response.json({ error: err.message }, { status: 400 })
  }
}

export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}))
    const result = await syncGoogleFormSessions({
      sheetUrl: body.sheetUrl || body.url || undefined,
      saveUrl: body.saveUrl !== false,
    })
    return Response.json({
      ...result,
      message: `${result.sessions || 0} sesi dicek (${result.inserted || 0} baru, ${result.updated || 0} diperbarui, ${result.removed || 0} dihapus)`,
    }, {
      headers: { 'Cache-Control': 'no-store' },
    })
  } catch (err) {
    return Response.json({ error: err.message }, { status: 400 })
  }
}
