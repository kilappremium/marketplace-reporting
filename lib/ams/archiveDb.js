import { archiveMonthKey } from './archive.js'
import { runPool } from '../marketplace/bulkWrite.js'
import { keepImportedExtras, mergeAffiliateLists } from './affiliateImport.js'

export const AMS_ARCHIVE_PLATFORM = 'ams_archive'

function partnerKey({ type, channel, orderType }) {
  return [type || 'list', channel || 'AllChannel', orderType || 'ConfirmedOrder'].join('|')
}

function monthStart(month) {
  return `${archiveMonthKey(month)}-01`
}

function parseArchiveBody(raw) {
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed)) return { list: parsed, count: parsed.length }
    if (Array.isArray(parsed?.list)) return parsed
    if (Array.isArray(parsed?.composition)) {
      return { ...parsed, list: parsed.composition, count: parsed.composition.length }
    }
  } catch {
    return null
  }
  return null
}

export async function saveListToDb(supabase, {
  month,
  type,
  channel = 'AllChannel',
  orderType = 'ConfirmedOrder',
  list,
  composition,
}) {
  const incoming = Array.isArray(composition) ? composition : (Array.isArray(list) ? list : [])
  const kind = composition ? 'composition' : type
  const tanggal = monthStart(month)
  const nama = partnerKey({ type: kind, channel, orderType })
  let rows = incoming
  if (kind === 'affiliate') {
    const existing = await loadListFromDb(supabase, { month, type: 'affiliate', channel, orderType }).catch(() => [])
    rows = [...incoming, ...keepImportedExtras(existing, incoming)]
  }
  const body = {
    month: archiveMonthKey(month),
    type: kind,
    channel,
    order_type: orderType,
    saved_at: new Date().toISOString(),
    count: rows.length,
    list: rows,
    composition: composition || undefined,
  }
  const payload = {
    tanggal,
    nama_partner: nama,
    platform: AMS_ARCHIVE_PLATFORM,
    gmv: rows.length,
    keterangan_biaya: JSON.stringify(body),
  }
  const { data: existing, error: loadError } = await supabase
    .from('affiliate_paid')
    .select('id')
    .eq('platform', AMS_ARCHIVE_PLATFORM)
    .eq('tanggal', tanggal)
    .eq('nama_partner', nama)
    .limit(1)
  if (loadError) throw new Error(`Gagal baca arsip AMS: ${loadError.message}`)
  if (existing?.[0]?.id) {
    const { error } = await supabase.from('affiliate_paid').update(payload).eq('id', existing[0].id)
    if (error) throw new Error(`Gagal update arsip AMS: ${error.message}`)
    return { action: 'updated', count: rows.length, type: kind }
  }
  const { error } = await supabase.from('affiliate_paid').insert(payload)
  if (error) throw new Error(`Gagal simpan arsip AMS: ${error.message}`)
  return { action: 'inserted', count: rows.length, type: kind }
}

export async function loadListFromDb(supabase, {
  month,
  type,
  channel = 'AllChannel',
  orderType = 'ConfirmedOrder',
}) {
  const tanggal = monthStart(month)
  const nama = partnerKey({ type, channel, orderType })
  const { data, error } = await supabase
    .from('affiliate_paid')
    .select('keterangan_biaya,gmv')
    .eq('platform', AMS_ARCHIVE_PLATFORM)
    .eq('tanggal', tanggal)
    .eq('nama_partner', nama)
    .limit(1)
  if (error) throw new Error(`Gagal muat arsip AMS: ${error.message}`)
  const parsed = parseArchiveBody(data?.[0]?.keterangan_biaya)
  return parsed?.list || []
}

export async function listDbArchiveMonths(supabase) {
  const { data, error } = await supabase
    .from('affiliate_paid')
    .select('tanggal')
    .eq('platform', AMS_ARCHIVE_PLATFORM)
  if (error) throw new Error(`Gagal daftar bulan arsip AMS: ${error.message}`)
  return [...new Set((data || []).map((row) => archiveMonthKey(row.tanggal)).filter(Boolean))].sort()
}

function partnerNama(row) {
  return String(row?.affiliate_username || row?.affiliate_name || row?.affiliate_id || '').trim()
}

function num(value) {
  if (value == null || value === '' || value === '--') return 0
  const n = Number(String(value).replace(/,/g, ''))
  return Number.isFinite(n) ? n : 0
}

export function affiliateRowToPaid(tanggal, row) {
  const nama = partnerNama(row)
  if (!nama) return null
  const sales = num(row.sales)
  const commission = num(row.est_commission)
  return {
    tanggal,
    nama_partner: nama,
    platform: 'shopee',
    gmv: sales,
    cost: commission,
    komisi_shopee: commission,
    conv_rate: num(row.orders),
    items_sold: num(row.items_sold || row.gross_item_sold),
    roi: num(row.roi) || (commission > 0 ? sales / commission : 0),
    impresi: num(row.clicks),
    reach: num(row.total_buyers),
    sample_shopee: num(row.new_buyers),
  }
}

export async function mergeImportedAffiliateList(supabase, {
  month,
  orderType = 'ConfirmedOrder',
  list,
}) {
  const existing = await loadListFromDb(supabase, {
    month,
    type: 'affiliate',
    channel: 'AllChannel',
    orderType,
  }).catch(() => [])
  const merged = mergeAffiliateLists(existing, list)
  await saveListToDb(supabase, {
    month,
    type: 'affiliate',
    orderType,
    list: merged.list,
  })
  await upsertAffiliatePaidRows(supabase, month, merged.list)
  return merged
}

export async function upsertAffiliatePaidRows(supabase, month, list) {
  const tanggal = monthStart(month)
  const incoming = (list || []).map((row) => affiliateRowToPaid(tanggal, row)).filter(Boolean)
  if (!incoming.length) return { inserted: 0, updated: 0 }
  const { data: existing, error } = await supabase
    .from('affiliate_paid')
    .select('id,nama_partner')
    .eq('platform', 'shopee')
    .eq('tanggal', tanggal)
    .neq('nama_partner', '__ams_shop__')
  if (error) throw new Error(`Gagal baca affiliate_paid: ${error.message}`)
  const byName = new Map((existing || []).map((row) => [row.nama_partner, row.id]))
  const updates = []
  const inserts = []
  for (const row of incoming) {
    const id = byName.get(row.nama_partner)
    if (id) updates.push({ id, fields: row })
    else inserts.push(row)
  }
  for (let i = 0; i < inserts.length; i += 200) {
    const { error: insertError } = await supabase.from('affiliate_paid').insert(inserts.slice(i, i + 200))
    if (insertError) throw new Error(`Gagal insert affiliate arsip: ${insertError.message}`)
  }
  await runPool(updates, 16, async (item) => {
    const { error: updateError } = await supabase.from('affiliate_paid').update(item.fields).eq('id', item.id)
    if (updateError) throw new Error(`Gagal update affiliate arsip: ${updateError.message}`)
  })
  return { inserted: inserts.length, updated: updates.length }
}
