import { createClient } from '@supabase/supabase-js'
import { affOne, affQuery } from './db'

const AMS_SHOP_PARTNER = '__ams_shop__'

function admin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) {
    const err = new Error('Koneksi data API Affiliate Shopee belum diset.')
    err.status = 500
    throw err
  }
  return createClient(url, key)
}

function mapPaid(row) {
  return {
    tanggal: String(row.tanggal).slice(0, 10),
    gmv: Number(row.gmv) || 0,
    komisi: Number(row.komisi_shopee ?? row.cost) || 0,
    pesanan: Number(row.conv_rate) || 0,
    klik: Number(row.impresi) || 0,
    affiliate_aktif: Number(row.reach) || 0,
  }
}

export async function fetchShopApiDaily(from, to) {
  const supabase = admin()
  const { data: paid, error } = await supabase
    .from('affiliate_paid')
    .select('tanggal,gmv,cost,komisi_shopee,conv_rate,impresi,reach')
    .eq('platform', 'shopee')
    .eq('nama_partner', AMS_SHOP_PARTNER)
    .gte('tanggal', from)
    .lte('tanggal', to)
    .order('tanggal', { ascending: true })
  if (error) throw new Error(`Gagal baca arsip API Affiliate: ${error.message}`)
  const byDate = new Map()
  for (const row of paid || []) byDate.set(String(row.tanggal).slice(0, 10), mapPaid(row))

  const { data: harian, error: harianError } = await supabase
    .from('penjualan_harian')
    .select('tanggal,omzet_affiliate,biaya_affiliate,pesanan_affiliate')
    .eq('channel', 'Shopee')
    .eq('source', 'shopee_api')
    .gte('tanggal', from)
    .lte('tanggal', to)
  if (harianError) throw new Error(`Gagal baca penjualan affiliate: ${harianError.message}`)
  for (const row of harian || []) {
    const tanggal = String(row.tanggal).slice(0, 10)
    if (byDate.has(tanggal) || !(Number(row.omzet_affiliate) > 0)) continue
    byDate.set(tanggal, {
      tanggal,
      gmv: Number(row.omzet_affiliate) || 0,
      komisi: Number(row.biaya_affiliate) || 0,
      pesanan: Number(row.pesanan_affiliate) || 0,
      klik: 0,
      affiliate_aktif: 0,
    })
  }
  return [...byDate.values()]
}

export async function syncApiDaily(from, to) {
  const rows = await fetchShopApiDaily(from, to)
  for (const row of rows) {
    const existing = await affOne(
      `SELECT id FROM aff_api_daily WHERE tanggal = $1 AND deleted_at IS NULL`,
      [row.tanggal],
    )
    if (existing) {
      await affQuery(
        `UPDATE aff_api_daily
         SET gmv = $2, pesanan = $3, komisi = $4, klik = $5, affiliate_aktif = $6, source = 'api'
         WHERE id = $1`,
        [existing.id, row.gmv, row.pesanan, row.komisi, row.klik, row.affiliate_aktif],
      )
    } else {
      await affQuery(
        `INSERT INTO aff_api_daily (tanggal, gmv, pesanan, komisi, klik, affiliate_aktif, source)
         VALUES ($1,$2,$3,$4,$5,$6,'api')`,
        [row.tanggal, row.gmv, row.pesanan, row.komisi, row.klik, row.affiliate_aktif],
      )
    }
  }
  return rows.length
}
