const GRAPH_VERSION = 'v21.0'
const PAGE_LIMIT = 500

const PURCHASE_TYPES = [
  'omni_purchase',
  'purchase',
  'offsite_conversion.fb_pixel_purchase',
  'onsite_web_purchase',
]
const ATC_TYPES = [
  'omni_add_to_cart',
  'add_to_cart',
  'offsite_conversion.fb_pixel_add_to_cart',
]
const VIEW_PAGE_TYPES = [
  'landing_page_view',
  'omni_landing_page_view',
  'view_content',
  'offsite_conversion.fb_pixel_view_content',
]

export function pickAction(actions, types) {
  if (!actions) return 0
  for (const type of types) {
    const found = actions.find(a => a.action_type === type)
    if (found) return Number(found.value) || 0
  }
  return 0
}

export function mapInsightRow(row) {
  const biaya = Number(row.spend) || 0
  const impresi = Number(row.impressions) || 0
  const klik = Number(row.clicks) || 0
  const pesanan = pickAction(row.actions, PURCHASE_TYPES)
  const atc = pickAction(row.actions, ATC_TYPES)
  const viewPage = pickAction(row.actions, VIEW_PAGE_TYPES)
  const omzet = pickAction(row.action_values, PURCHASE_TYPES)

  const ctr = impresi > 0 ? (klik / impresi * 100) : 0
  const cpc = klik > 0 ? (biaya / klik) : 0
  const cpm = impresi > 0 ? (biaya / impresi * 1000) : 0
  const cvr = klik > 0 ? (pesanan / klik * 100) : 0
  const roi = biaya > 0 ? (omzet / biaya) : 0
  const cpa = pesanan > 0 ? (biaya / pesanan) : 0
  const aov = pesanan > 0 ? (omzet / pesanan) : 0
  const rasio_atc = klik > 0 ? (atc / klik * 100) : 0
  const view_page_rate = klik > 0 ? (viewPage / klik * 100) : 0

  return {
    tanggal: row.date_start,
    nama_kampanye: row.campaign_name || '',
    status: 'aktif',
    impresi: Math.round(impresi),
    klik: Math.round(klik),
    ctr: Number(ctr.toFixed(2)),
    cpc: Number(cpc.toFixed(0)),
    cpm: Number(cpm.toFixed(0)),
    view_page: Math.round(viewPage),
    view_page_rate: Number(view_page_rate.toFixed(2)),
    atc: Math.round(atc),
    rasio_atc: Number(rasio_atc.toFixed(2)),
    pesanan: Math.round(pesanan),
    cvr: Number(cvr.toFixed(2)),
    biaya_iklan: Number(biaya.toFixed(0)),
    omzet: Number(omzet.toFixed(0)),
    roi: Number(roi.toFixed(2)),
    cpa: Number(cpa.toFixed(0)),
    aov: Number(aov.toFixed(0)),
  }
}

export async function fetchCampaignInsights({ token, accountId, dateStart, dateEnd }) {
  const fields = [
    'campaign_name',
    'impressions',
    'clicks',
    'ctr',
    'cpc',
    'spend',
    'reach',
    'actions',
    'action_values',
    'cost_per_action_type',
  ].join(',')

  const params = new URLSearchParams({
    fields,
    time_range: JSON.stringify({ since: dateStart, until: dateEnd }),
    time_increment: '1',
    level: 'campaign',
    limit: String(PAGE_LIMIT),
    use_unified_attribution_setting: 'true',
    access_token: token,
  })

  let url = `https://graph.facebook.com/${GRAPH_VERSION}/${accountId}/insights?${params}`
  const rows = []
  let pages = 0

  while (url && pages < 50) {
    const res = await fetch(url)
    const json = await res.json()
    if (json.error) {
      const err = new Error(json.error.message)
      err.full_response = json
      throw err
    }
    rows.push(...(json.data || []))
    url = json.paging?.next || null
    pages += 1
  }

  return { rows, pages }
}
