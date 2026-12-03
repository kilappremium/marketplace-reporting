import { createClient } from '@supabase/supabase-js'
import { fetchCampaignInsights, mapInsightRow } from './metaAdsInsights.js'

export function metaAdsAutoRange(now = new Date()) {
  const dateEnd = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(now)
  const [year, month] = dateEnd.split('-').map(Number)
  const previous = new Date(Date.UTC(year, month - 2, 1))
  const dateStart = `${previous.getUTCFullYear()}-${String(previous.getUTCMonth() + 1).padStart(2, '0')}-01`
  return { dateStart, dateEnd }
}

export async function syncMetaAds({ dateStart, dateEnd } = {}) {
  const token = process.env.META_ACCESS_TOKEN
  const accountId = process.env.META_AD_ACCOUNT_ID
  if (!token) throw new Error('META_ACCESS_TOKEN tidak ditemukan')
  if (!accountId) throw new Error('META_AD_ACCOUNT_ID tidak ditemukan')

  const range = metaAdsAutoRange()
  const start = dateStart || range.dateStart
  const end = dateEnd || range.dateEnd
  const fetched = await fetchCampaignInsights({
    token,
    accountId,
    dateStart: start,
    dateEnd: end,
  })
  const payload = fetched.rows.map(mapInsightRow)
  if (!payload.length) {
    return {
      success: true,
      message: 'Tidak ada data pada periode ini',
      periode: `${start} s/d ${end}`,
      count: 0,
    }
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
  )
  const { error } = await supabase
    .from('ads_meta')
    .upsert(payload, {
      onConflict: 'tanggal,nama_kampanye',
      ignoreDuplicates: false,
    })
  if (error) throw new Error(error.message)

  return {
    success: true,
    message: `${payload.length} baris kampanye berhasil disinkronkan`,
    periode: `${start} s/d ${end}`,
    count: payload.length,
  }
}
