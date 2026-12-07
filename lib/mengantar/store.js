/**
 * Persist Mengantar orders.
 *
 * Primary: Supabase table mengantar_orders (new; does not alter produksi tables).
 * Also writes a compatible row into penjualan (automatic order input).
 * Fallback: JSON file under .data/ so the flow works without credentials.
 */

import fs from 'fs/promises'
import path from 'path'
import { createClient } from '@supabase/supabase-js'
import { mapToPenjualan, normalizeOrder } from './map.js'

const DATA_FILE = path.join(process.cwd(), '.data', 'mengantar-orders.json')

function getSupabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return null
  return createClient(url, key)
}

async function readFileStore() {
  try {
    const raw = await fs.readFile(DATA_FILE, 'utf8')
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

async function writeFileStore(rows) {
  await fs.mkdir(path.dirname(DATA_FILE), { recursive: true })
  await fs.writeFile(DATA_FILE, JSON.stringify(rows, null, 2), 'utf8')
}

function upsertLocal(rows, record) {
  const key = record.order_id || record.tracking_id
  const idx = rows.findIndex(
    (r) =>
      (key && (r.order_id === key || r.tracking_id === key)) ||
      r.id === record.id,
  )
  const next = {
    ...record,
    imported_at: record.imported_at || new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }
  if (idx >= 0) {
    rows[idx] = { ...rows[idx], ...next }
    return rows[idx]
  }
  rows.unshift(next)
  return next
}

async function upsertSupabaseOrder(supabase, record) {
  const row = {
    order_id: record.order_id,
    tracking_id: record.tracking_id,
    courier: record.courier,
    status: record.status,
    receiver_name: record.receiver_name,
    receiver_phone: record.receiver_phone,
    receiver_city: record.receiver_city,
    receiver_region: record.receiver_region,
    goods_desc: record.goods_desc,
    goods_amount: record.goods_amount,
    cod_amount: record.cod_amount,
    shipping_fee: record.shipping_fee,
    created_at_source: record.created_at_source,
    last_status_change: record.last_status_change,
    history: record.history || [],
    raw: record.raw || null,
    source: 'mengantar',
  }

  const { data, error } = await supabase
    .from('mengantar_orders')
    .upsert(row, { onConflict: 'order_id' })
    .select()
    .maybeSingle()

  if (error) throw error
  return data
}

async function insertPenjualan(supabase, record) {
  if (record.penjualan_imported) {
    return { skipped: true, reason: 'already_imported' }
  }

  const payload = mapToPenjualan(record.raw || record)
  const { data, error } = await supabase
    .from('penjualan')
    .insert(payload)
    .select()
    .maybeSingle()

  if (error) throw error

  if (data?.id && record.order_id) {
    await supabase
      .from('mengantar_orders')
      .update({ penjualan_id: data.id })
      .eq('order_id', record.order_id)
  }

  return { inserted: true, penjualan: data }
}

export async function listStoredOrders() {
  const supabase = getSupabaseAdmin()
  if (supabase) {
    const { data, error } = await supabase
      .from('mengantar_orders')
      .select('*')
      .order('imported_at', { ascending: false })
      .limit(200)

    if (!error && Array.isArray(data)) {
      return {
        orders: data.map((row) =>
          normalizeOrder(row.raw || row, {
            imported_at: row.imported_at,
            penjualan_id: row.penjualan_id,
            penjualan_imported: Boolean(row.penjualan_id),
            store: 'supabase',
          }),
        ),
        store: 'supabase',
      }
    }
  }

  const rows = await readFileStore()
  return { orders: rows, store: 'file' }
}

/**
 * Save Mengantar orders locally and, when Supabase is available,
 * into mengantar_orders + penjualan.
 */
export async function importOrders(rawOrders, { writePenjualan = true } = {}) {
  const supabase = getSupabaseAdmin()
  const local = await readFileStore()
  const results = []

  for (const raw of rawOrders || []) {
    const record = normalizeOrder(raw)
    if (!record.order_id && !record.tracking_id) {
      results.push({ ok: false, error: 'Order tanpa ORDER_ID / resi', record })
      continue
    }

    const existing = local.find(
      (r) =>
        (record.order_id && r.order_id === record.order_id) ||
        (record.tracking_id && r.tracking_id === record.tracking_id),
    )

    let penjualanResult = { skipped: true, reason: 'not_attempted' }
    let supabaseRow = null
    let supabaseError = null
    let penjualanError = null

    if (supabase) {
      try {
        supabaseRow = await upsertSupabaseOrder(supabase, record)
      } catch (err) {
        supabaseError = err.message
      }

      if (writePenjualan && !existing?.penjualan_imported) {
        try {
          penjualanResult = await insertPenjualan(supabase, {
            ...record,
            penjualan_imported: Boolean(existing?.penjualan_imported),
          })
        } catch (err) {
          penjualanError = err.message
          penjualanResult = { skipped: true, reason: err.message }
        }
      } else if (existing?.penjualan_imported) {
        penjualanResult = { skipped: true, reason: 'already_imported' }
      }
    } else if (writePenjualan && existing?.penjualan_imported) {
      penjualanResult = { skipped: true, reason: 'already_imported' }
    } else if (writePenjualan) {
      penjualanResult = {
        skipped: true,
        reason: 'supabase_unavailable',
        local_payload: mapToPenjualan(raw),
      }
    }

    const saved = upsertLocal(local, {
      ...record,
      penjualan_imported:
        Boolean(existing?.penjualan_imported) ||
        Boolean(penjualanResult?.inserted) ||
        Boolean(supabaseRow?.penjualan_id),
      penjualan_id:
        penjualanResult?.penjualan?.id ||
        supabaseRow?.penjualan_id ||
        existing?.penjualan_id ||
        null,
      store: supabaseRow ? 'supabase' : 'file',
    })

    results.push({
      ok: true,
      record: saved,
      created: !existing,
      penjualan: penjualanResult,
      supabase_error: supabaseError,
      penjualan_error: penjualanError,
    })
  }

  await writeFileStore(local)

  const created = results.filter((r) => r.ok && r.created).length
  const updated = results.filter((r) => r.ok && !r.created).length
  const penjualanInserted = results.filter((r) => r.penjualan?.inserted).length

  return {
    imported: results.filter((r) => r.ok).length,
    created,
    updated,
    penjualan_inserted: penjualanInserted,
    results,
    store: supabase ? 'supabase+file' : 'file',
  }
}
