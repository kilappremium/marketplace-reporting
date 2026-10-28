import {
  googleFormStatus,
  syncGoogleFormSessions,
} from '../../../../lib/livestreamGoogleForm.js'

export const dynamic = 'force-dynamic'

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
      message: `${result.sessions} sesi host disinkronkan (${result.inserted} baru, ${result.updated} diperbarui)`,
    }, {
      headers: { 'Cache-Control': 'no-store' },
    })
  } catch (err) {
    return Response.json({ error: err.message }, { status: 400 })
  }
}
