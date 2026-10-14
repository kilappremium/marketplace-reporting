import { supabase } from './supabase'

const PAGE_SIZE = 1000

export const LIVESTREAM_PLATFORMS = ['Shopee', 'Tiktok']

export const LIVESTREAM_BRANDS = [
  'Kilap Premium',
  'Purfress',
  'Pusat Pengkilap',
  'KP Affiliate Internal',
]

export const LIVESTREAM_JADWAL = [
  'SHOPEE | Shift 1 (06.00 - 12.00)',
  'SHOPEE | Shift 2 (12.00 - 18.00)',
  'SHOPEE | Shift 3 (18.00 - 00.00)',
  'SHOPEE | Shift 4 (00.00 - 06.00)',
  'SHOPEE BAWAH | Shift 1 (11.00 - 15.00)',
  'SHOPEE BAWAH | Shift 2 (18.00 - 22.00)',
  'TIKTOK | Shift 1 (06.00 - 12.00)',
  'TIKTOK | Shift 2 (12.00 - 18.00)',
  'TIKTOK | Shift 3 (18.00 - 00.00)',
  'TIKTOK | Shift 4 (00.00 - 06.00)',
  'TIKTOK BAWAH | Shift 1 (11.00 - 15.00)',
  'TIKTOK BAWAH | Shift 2 (18.00 - 22.00)',
  'PURFRESS | Shift 1',
  'PURFRESS | Shift 2',
  'Part time',
]

export function normalizeJadwalSesi(value) {
  let text = String(value || '').trim().replace(/\s+/g, ' ')
  text = text.replace(/\(\s+/g, '(').replace(/\s+\)/g, ')')
  text = text.replace(/(\d)\s*-\s*(\d)/g, '$1 - $2')
  return text
}

export function uniqueSorted(values) {
  return [...new Set((values || []).filter(Boolean))].sort((a, b) =>
    String(a).localeCompare(String(b), 'id')
  )
}

export async function fetchLivestreamRows({
  select = '*',
  gte,
  lte,
} = {}) {
  const rows = []
  let from = 0

  while (true) {
    let query = supabase.from('livestream').select(select)
    if (gte) query = query.gte('tanggal', gte)
    if (lte) query = query.lte('tanggal', lte)
    const { data, error } = await query
      .order('tanggal', { ascending: false })
      .range(from, from + PAGE_SIZE - 1)

    if (error) throw error
    const batch = data || []
    rows.push(...batch)
    if (batch.length < PAGE_SIZE) break
    from += PAGE_SIZE
  }

  return rows.map((row) => ({
    ...row,
    jadwal_sesi: normalizeJadwalSesi(row.jadwal_sesi),
  }))
}
