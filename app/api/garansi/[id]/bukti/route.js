import { requireGaransiActor } from '../../../../../lib/garansi/auth'
import { downloadGaransiImage } from '../../../../../lib/garansi/service'

export async function GET(_request, { params }) {
  try {
    await requireGaransiActor()
    const { id } = await params
    const { buffer, mime } = await downloadGaransiImage(id)
    return new Response(buffer, {
      status: 200,
      headers: {
        'Content-Type': mime,
        'Cache-Control': 'private, max-age=60',
      },
    })
  } catch (err) {
    const status = err.status || 500
    return Response.json({ error: err.message || 'Gagal membuka bukti.' }, { status })
  }
}
