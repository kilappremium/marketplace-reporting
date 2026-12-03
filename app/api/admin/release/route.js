import { requireAdmin } from '../../../../lib/access/auth'
import {
  bumpMajorVersion,
  bumpPatchVersion,
  publicRelease,
  readRelease,
  writeRelease,
} from '../../../../lib/appRelease'

export const dynamic = 'force-dynamic'

function jsonError(err) {
  const status = err.status || 500
  return Response.json({ error: err.message || 'Terjadi kesalahan.' }, { status })
}

export async function GET() {
  try {
    await requireAdmin()
    const release = await readRelease()
    return Response.json(publicRelease(release), {
      headers: { 'Cache-Control': 'no-store' },
    })
  } catch (err) {
    return jsonError(err)
  }
}

export async function PATCH(request) {
  try {
    await requireAdmin()
    const body = await request.json().catch(() => ({}))
    const current = await readRelease()
    let version = current.version
    let maintenance = current.maintenance
    let note = current.note

    if (body.bump === 'patch') {
      version = bumpPatchVersion(version)
      maintenance = true
      note = 'Patch bulanan: audit report dan perbaikan.'
    } else if (body.bump === 'major') {
      version = bumpMajorVersion(version)
      maintenance = true
      note = 'Rilis besar: tema atau fitur baru.'
    }
    if (body.maintenance != null) maintenance = Boolean(body.maintenance)
    if (body.note != null) note = String(body.note).slice(0, 160)
    if (body.version && /^\d+\.\d+\.\d+$/.test(String(body.version))) {
      version = String(body.version)
    }

    const saved = await writeRelease({ version, maintenance, note })
    return Response.json({ ok: true, ...publicRelease(saved) }, {
      headers: { 'Cache-Control': 'no-store' },
    })
  } catch (err) {
    return jsonError(err)
  }
}
