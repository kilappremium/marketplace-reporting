import { getProvider } from '../../../lib/marketplace/service.js'

export const dynamic = 'force-dynamic'

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url)
    const result = await getProvider('tiktok').listSampleApplications({
      dateStart: searchParams.get('dateStart') || undefined,
      dateEnd: searchParams.get('dateEnd') || undefined,
      status: searchParams.get('status') || undefined,
      pipelineOnly: searchParams.get('pipeline') === '1',
    })
    return Response.json(result, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    return Response.json({ error: err.message }, { status: 400 })
  }
}
