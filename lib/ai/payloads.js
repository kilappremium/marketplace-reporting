import 'server-only'
import { getProvider } from '../marketplace/service.js'
import { isKilapHostSession } from '../livestreamShared.js'
import { withGrowth } from './growth.js'
import { buildWebsiteAnalysisPayload } from './websiteAnalysisData.js'
import { resolveAnalysisRole } from './roles.js'

const PAGE = 1000
const SHOPEE_HOST_YEAR = '2026'
const num = (value) => Number(value) || 0
const round = (value) => Math.round(num(value))

async function paged(supabase, table, columns, apply) {
  const rows = []
  for (let from = 0; ; from += PAGE) {
    let query = supabase.from(table).select(columns)
    query = apply(query)
    const { data, error } = await query.range(from, from + PAGE - 1)
    if (error) throw new Error(error.message)
    rows.push(...(data || []))
    if (!data || data.length < PAGE) return rows
  }
}

function adsMetrics(rows) {
  const biaya = rows.reduce((sum, row) => sum + num(row.biaya_iklan), 0)
  const omzet = rows.reduce((sum, row) => sum + num(row.omzet), 0)
  const impresi = rows.reduce((sum, row) => sum + num(row.impresi), 0)
  const klik = rows.reduce((sum, row) => sum + num(row.klik), 0)
  const pesanan = rows.reduce((sum, row) => sum + num(row.pesanan), 0)
  const atc = rows.reduce((sum, row) => sum + num(row.atc), 0)
  return {
    biaya_iklan: round(biaya),
    omzet: round(omzet),
    pesanan: round(pesanan),
    impresi: round(impresi),
    klik: round(klik),
    atc: round(atc),
    produk_terjual: round(rows.reduce((sum, row) => sum + num(row.produk_terjual), 0)),
    roi: biaya > 0 ? +(omzet / biaya).toFixed(2) : null,
    cpm: impresi > 0 ? +((biaya / impresi) * 1000).toFixed(0) : null,
    ctr: impresi > 0 ? +((klik / impresi) * 100).toFixed(2) : null,
    cpc: klik > 0 ? round(biaya / klik) : null,
    cvr: klik > 0 ? +((pesanan / klik) * 100).toFixed(2) : null,
    cpa: pesanan > 0 ? round(biaya / pesanan) : null,
    aov: pesanan > 0 ? round(omzet / pesanan) : null,
  }
}

function topNamed(rows, nameKey, valueKey, limit = 10) {
  const map = new Map()
  for (const row of rows) {
    const name = String(row[nameKey] || '').trim() || '-'
    map.set(name, (map.get(name) || 0) + num(row[valueKey]))
  }
  return [...map.entries()]
    .map(([name, value]) => ({ nama: name, nilai: round(value) }))
    .sort((a, b) => b.nilai - a.nilai)
    .slice(0, limit)
}

async function adsPayload(supabase, table, dates) {
  const columns = 'tanggal,nama_kampanye,biaya_iklan,omzet,pesanan,impresi,klik,atc,produk_terjual'
  const load = (start, end) => paged(supabase, table, columns, (query) => (
    query.gte('tanggal', start).lte('tanggal', end)
  ))
  const [current, previous] = await Promise.all([
    load(dates.curStart, dates.curEnd),
    load(dates.prevStart, dates.prevEnd),
  ])
  return {
    ringkasan: withGrowth({ current: adsMetrics(current), previous: adsMetrics(previous) }),
    top_kampanye: topNamed(current, 'nama_kampanye', 'omzet'),
  }
}

async function marketplacePayload(supabase, channel, dates) {
  const columns = 'tanggal,channel,omzet,omzet_ads,omzet_affiliate,pesanan_masuk,pesanan_batal,pengunjung_toko,produk_diklik_ads,produk_dilihat_ads'
  const load = (start, end) => paged(supabase, 'penjualan_harian', columns, (query) => (
    query.eq('channel', channel).gte('tanggal', start).lte('tanggal', end)
  ))
  const [currentRows, previousRows] = await Promise.all([
    load(dates.curStart, dates.curEnd),
    load(dates.prevStart, dates.prevEnd),
  ])
  const pack = (rows) => {
    const omzet = round(rows.reduce((sum, row) => sum + num(row.omzet), 0))
    const pesanan = round(rows.reduce((sum, row) => sum + num(row.pesanan_masuk), 0))
    const batal = round(rows.reduce((sum, row) => sum + num(row.pesanan_batal), 0))
    const pengunjung = round(rows.reduce((sum, row) => sum + num(row.pengunjung_toko), 0))
    return {
      omzet,
      pesanan,
      pesanan_batal: batal,
      pengunjung_toko: pengunjung,
      omzet_ads: round(rows.reduce((sum, row) => sum + num(row.omzet_ads), 0)),
      omzet_affiliate: round(rows.reduce((sum, row) => sum + num(row.omzet_affiliate), 0)),
      aov: pesanan > 0 ? round(omzet / pesanan) : null,
      cr_toko: pengunjung > 0 ? +((pesanan / pengunjung) * 100).toFixed(2) : null,
      cancel_rate: pesanan > 0 ? +((batal / pesanan) * 100).toFixed(2) : null,
      days: rows.length,
    }
  }
  return {
    channel,
    ringkasan: withGrowth({ current: pack(currentRows), previous: pack(previousRows) }),
  }
}

function liveMetrics(rows) {
  const gmv = rows.reduce((sum, row) => sum + num(row.gmv), 0)
  const jam = rows.reduce((sum, row) => sum + num(row.durasi_jam), 0)
  const pesanan = rows.reduce((sum, row) => sum + num(row.pesanan), 0)
  const penonton = rows.reduce((sum, row) => sum + num(row.penonton), 0)
  return {
    sesi: rows.length,
    jam: +jam.toFixed(1),
    gmv: round(gmv),
    pesanan: round(pesanan),
    penonton: round(penonton),
    gmv_per_jam: jam > 0 ? round(gmv / jam) : null,
    aov: pesanan > 0 ? round(gmv / pesanan) : null,
  }
}

function topHosts(rows) {
  const map = new Map()
  for (const row of rows) {
    const name = String(row.nama_host || '-').trim() || '-'
    const cur = map.get(name) || { host: name, sesi: 0, jam: 0, gmv: 0, pesanan: 0 }
    cur.sesi += 1
    cur.jam += num(row.durasi_jam)
    cur.gmv += num(row.gmv)
    cur.pesanan += num(row.pesanan)
    map.set(name, cur)
  }
  return [...map.values()]
    .map((row) => ({
      host: row.host,
      sesi: row.sesi,
      jam: +row.jam.toFixed(1),
      gmv: round(row.gmv),
      pesanan: round(row.pesanan),
      gmv_per_jam: row.jam > 0 ? round(row.gmv / row.jam) : null,
    }))
    .sort((a, b) => b.gmv - a.gmv)
    .slice(0, 10)
}

function keepLiveRow(row, platform) {
  if (!isKilapHostSession(row)) return false
  if (platform !== 'Shopee') return true
  if (!String(row.tanggal || '').startsWith(SHOPEE_HOST_YEAR)) return false
  return !/purfress|pufress/i.test([row.brand, row.nama_host, row.jadwal_sesi].filter(Boolean).join(' '))
}

async function livestreamPayload(supabase, platform, dates) {
  const columns = 'tanggal,platform,nama_host,brand,jadwal_sesi,durasi_jam,gmv,pesanan,penonton,bukti_screenshot'
  const load = (start, end) => paged(supabase, 'livestream', columns, (query) => (
    query.eq('platform', platform).gte('tanggal', start).lte('tanggal', end)
  ))
  const [currentRaw, previousRaw] = await Promise.all([
    load(dates.curStart, dates.curEnd),
    load(dates.prevStart, dates.prevEnd),
  ])
  const current = currentRaw.filter((row) => keepLiveRow(row, platform))
  const previous = previousRaw.filter((row) => keepLiveRow(row, platform))
  return {
    platform,
    ringkasan: withGrowth({ current: liveMetrics(current), previous: liveMetrics(previous) }),
    per_host: topHosts(current),
  }
}

async function affiliateShopeePayload(dates) {
  try {
    const shopee = getProvider('shopee')
    const [current, previous] = await Promise.all([
      shopee.getAmsOverview({ dateStart: dates.curStart, dateEnd: dates.curEnd, channel: 'AllChannel' }),
      shopee.getAmsOverview({ dateStart: dates.prevStart, dateEnd: dates.prevEnd, channel: 'AllChannel' }),
    ])
    return {
      platform: 'Shopee AMS',
      ringkasan: withGrowth({
        current: current?.metrics || {},
        previous: previous?.metrics || {},
      }),
      komposisi: (current?.composition || []).map((row) => ({
        kanal: row.label || row.id,
        omzet: round(row.sales),
        porsi: row.share != null ? +(Number(row.share) * 100).toFixed(1) : null,
      })),
    }
  } catch (err) {
    return {
      platform: 'Shopee AMS',
      error: String(err?.message || err),
      ringkasan: withGrowth({ current: {}, previous: {} }),
      komposisi: [],
    }
  }
}

async function affiliateTiktokPayload(dates) {
  let current
  let previous
  try {
    const tiktok = getProvider('tiktok')
    ;[current, previous] = await Promise.all([
      tiktok.getAffiliateOverview({ dateStart: dates.curStart, dateEnd: dates.curEnd, snapshotOnly: true }),
      tiktok.getAffiliateOverview({ dateStart: dates.prevStart, dateEnd: dates.prevEnd, snapshotOnly: true }),
    ])
  } catch (err) {
    return {
      platform: 'TikTok Affiliate',
      error: String(err?.message || err),
      ringkasan: withGrowth({ current: {}, previous: {} }),
      top_kreator: [],
    }
  }
  const cards = current?.cards || {}
  const prev = previous?.cards || {}
  const creators = (current?.creators || [])
    .map((row) => ({
      kreator: row.nama || row.nickname || '-',
      gmv: round(row.gmv),
      items: round(row.items),
      videos: round(row.videos || row.jumlah_konten),
      lives: round(row.lives || row.jumlah_live),
    }))
    .sort((a, b) => b.gmv - a.gmv)
    .slice(0, 10)
  return {
    platform: 'TikTok Affiliate',
    connected: Boolean(current?.connected),
    ringkasan: withGrowth({
      current: {
        gmv: round(cards.gmv),
        items: round(cards.items),
        commission: round(cards.commission),
        refund: round(cards.refund),
        videos: round(cards.videos),
        lives: round(cards.lives),
        posting_creators: round(cards.postingCreators),
        selling_creators: round(cards.sellingCreators),
      },
      previous: {
        gmv: round(prev.gmv),
        items: round(prev.items),
        commission: round(prev.commission),
        refund: round(prev.refund),
        videos: round(prev.videos),
        lives: round(prev.lives),
        posting_creators: round(prev.postingCreators),
        selling_creators: round(prev.sellingCreators),
      },
    }),
    top_kreator: creators,
  }
}

export async function buildAnalysisPayload(supabase, role, dates) {
  const id = resolveAnalysisRole(role)
  if (id === 'website') return buildWebsiteAnalysisPayload(supabase, dates)
  if (id === 'marketplace-shopee') return marketplacePayload(supabase, 'Shopee', dates)
  if (id === 'marketplace-tiktok') return marketplacePayload(supabase, 'TikTok', dates)
  if (id === 'ads-shopee') return adsPayload(supabase, 'ads_shopee', dates)
  if (id === 'ads-tiktok') return adsPayload(supabase, 'ads_tiktok', dates)
  if (id === 'ads-meta') return adsPayload(supabase, 'ads_meta', dates)
  if (id === 'livestream-shopee') return livestreamPayload(supabase, 'Shopee', dates)
  if (id === 'livestream-tiktok') return livestreamPayload(supabase, 'Tiktok', dates)
  if (id === 'affiliate-shopee') return affiliateShopeePayload(dates)
  if (id === 'affiliate-tiktok') return affiliateTiktokPayload(dates)
  return buildWebsiteAnalysisPayload(supabase, dates)
}
