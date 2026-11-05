import { createClient } from '@supabase/supabase-js'
import { fetchCampaignInsights, mapInsightRow } from '../../../lib/metaAdsInsights'

const META_AD_ACCOUNT_ID = process.env.META_AD_ACCOUNT_ID
const META_ACCESS_TOKEN = process.env.META_ACCESS_TOKEN

export async function POST(request) {
  try {
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY
    )

    const { tanggal_start, tanggal_end } = await request.json()

    if (!META_ACCESS_TOKEN) {
      return Response.json({ error: 'META_ACCESS_TOKEN tidak ditemukan' }, { status: 500 })
    }
    if (!META_AD_ACCOUNT_ID) {
      return Response.json({ error: 'META_AD_ACCOUNT_ID tidak ditemukan' }, { status: 500 })
    }

    const dateStart = tanggal_start || new Date().toISOString().split('T')[0]
    const dateEnd = tanggal_end || new Date().toISOString().split('T')[0]

    let rows
    try {
      const fetched = await fetchCampaignInsights({
        token: META_ACCESS_TOKEN,
        accountId: META_AD_ACCOUNT_ID,
        dateStart,
        dateEnd,
      })
      rows = fetched.rows
    } catch (err) {
      return Response.json({
        error: err.message,
        full_response: err.full_response || null,
      }, { status: 400 })
    }

    if (rows.length === 0) {
      return Response.json({ message: 'Tidak ada data pada periode ini', count: 0 })
    }

    const payload = rows.map(mapInsightRow)

    const { error } = await supabase
      .from('ads_meta')
      .upsert(payload, {
        onConflict: 'tanggal,nama_kampanye',
        ignoreDuplicates: false,
      })

    if (error) {
      return Response.json({ error: error.message }, { status: 500 })
    }

    return Response.json({
      success: true,
      message: `${payload.length} baris kampanye berhasil disinkronkan`,
      periode: `${dateStart} s/d ${dateEnd}`,
      count: payload.length,
    })

  } catch (err) {
    return Response.json({ error: 'Server error: ' + err.message }, { status: 500 })
  }
}

export async function GET() {
  return Response.json({
    status: 'Meta Ads Sync API aktif',
    meta_token_exists: !!process.env.META_ACCESS_TOKEN,
    meta_account_id_exists: !!process.env.META_AD_ACCOUNT_ID,
  })
}
