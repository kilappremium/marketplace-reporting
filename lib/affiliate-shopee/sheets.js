import { affMany, affOne } from './db'
import { ensureCreator, publicRow, upsertProduct } from './store'
import { CREATOR_TABS, PAID_TABS, PIPELINE_TABS, SETTINGS_TABS } from './sheet-tabs'

export { CREATOR_TABS, PAID_TABS, PIPELINE_TABS, SETTINGS_TABS }

function text(value) {
  const out = String(value || '').trim()
  return out || null
}

function sheetSql(alias) {
  const col = alias ? `${alias}.source` : 'source'
  return `NULLIF(BTRIM(split_part(COALESCE(${col}, ''), '!', 1)), '')`
}

export const SHEETS = {
  deal: {
    title: 'DEALING Q3-Q4',
    hint: 'Sheet DEALING Q3 - Q4. 292 baris seed spreadsheet.',
    columns: [
      { key: 'tanggal', label: 'Tanggal', format: 'date' },
      { key: 'username', label: 'Username', input: true },
      { key: 'sample_text', label: 'Sample', input: true },
      { key: 'sow', label: 'SOW', input: true },
      { key: 'sow_qty', label: 'Qty', input: true },
      { key: 'sow_format', label: 'Format', input: true },
      { key: 'done_post', label: 'Posted' },
      { key: 'status', label: 'Status', input: true, filter: true },
      { key: 'sheet', label: 'Sheet', filter: true },
    ],
    list: () => affMany(
      `SELECT d.id, d.tanggal::text, d.bulan::text, c.username, d.sample_text, d.sow, d.sow_qty, d.sow_format, d.done_post, d.status,
              ${sheetSql('d')} AS sheet
       FROM aff_deal d
       LEFT JOIN aff_creator c ON c.id = d.creator_id
       WHERE d.deleted_at IS NULL
       ORDER BY COALESCE(d.tanggal, d.bulan) DESC, d.id DESC`,
    ),
    async insert(row, { user, source }) {
      const creator = await ensureCreator(row.username, { user, source })
      return affOne(
        `INSERT INTO aff_deal (creator_id, bulan, tanggal, sample_text, sow, sow_qty, sow_format, done_post, status, created_by, source)
         VALUES ($1, COALESCE($2::date, date_trunc('month', CURRENT_DATE)::date), $3, $4, $5, $6, $7, $8, COALESCE($9, 'dealing'), $10, $11)
         RETURNING *`,
        [creator.id, row.bulan || row.tanggal || null, row.tanggal || null, text(row.sample_text), text(row.sow), row.sow_qty || null, text(row.sow_format), Boolean(row.done_post), text(row.status), user || null, source || 'form'],
      )
    },
  },
  sample: {
    title: '(ESA) Sample',
    hint: 'Sheet (ESA) SAMPLE. 23 order sample, HPP dan ongkir masuk biaya tracker.',
    columns: [
      { key: 'tanggal', label: 'Tanggal', format: 'date', input: true },
      { key: 'akun_shopee', label: 'Akun Shopee', input: true },
      { key: 'marketplace', label: 'Marketplace', input: true, filter: true },
      { key: 'sku_text', label: 'Produk / SKU', input: true },
      { key: 'qty', label: 'Qty', input: true },
      { key: 'hpp', label: 'HPP', format: 'rp', input: true },
      { key: 'ongkir', label: 'Ongkir', format: 'rp', input: true },
      { key: 'sheet', label: 'Sheet', filter: true },
    ],
    list: () => affMany(
      `SELECT s.id, s.tanggal::text, s.akun_shopee, s.marketplace, COALESCE(s.sku_text, p.nama_produk, s.sku) AS sku_text, s.qty, s.hpp, s.ongkir,
              ${sheetSql('s')} AS sheet
       FROM aff_sample_order s
       LEFT JOIN aff_product p ON p.id = s.product_id
       WHERE s.deleted_at IS NULL
       ORDER BY s.tanggal DESC, s.id DESC`,
    ),
    async insert(row, { user, source }) {
      const product = row.sku_text ? await upsertProduct({ nama_produk: row.sku_text }, { user, source }) : null
      return affOne(
        `INSERT INTO aff_sample_order (tanggal, akun_shopee, marketplace, product_id, sku_text, qty, hpp, ongkir, created_by, source)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
        [row.tanggal, text(row.akun_shopee), text(row.marketplace), product?.id || null, text(row.sku_text), row.qty || 1, row.hpp || 0, row.ongkir || 0, user || null, source || 'form'],
      )
    },
  },
  post: {
    title: 'LINK Q3-Q4',
    hint: 'Sheet LINK Q3 - Q4. 743 baris link konten yang sudah tayang.',
    columns: [
      { key: 'tanggal_post', label: 'Tanggal', format: 'date', input: true },
      { key: 'username', label: 'Username', input: true },
      { key: 'platform', label: 'Platform', input: true, filter: true },
      { key: 'link', label: 'Link', input: true },
      { key: 'sample_text', label: 'Sample', input: true },
      { key: 'done_post', label: 'Done' },
      { key: 'sheet', label: 'Sheet', filter: true },
    ],
    list: () => affMany(
      `SELECT p.id, p.tanggal_post::text, p.bulan::text, c.username, p.platform, p.link, p.sample_text, p.done_post,
              ${sheetSql('p')} AS sheet
       FROM aff_post p
       LEFT JOIN aff_creator c ON c.id = p.creator_id
       WHERE p.deleted_at IS NULL
       ORDER BY COALESCE(p.tanggal_post, p.bulan) DESC, p.id DESC`,
    ),
    async insert(row, { user, source }) {
      const creator = await ensureCreator(row.username, { user, source })
      return affOne(
        `INSERT INTO aff_post (creator_id, bulan, tanggal_post, link, sample_text, platform, done_post, created_by, source)
         VALUES ($1, COALESCE($2::date, date_trunc('month', CURRENT_DATE)::date), $3, $4, $5, $6, true, $7, $8)
         RETURNING *`,
        [creator.id, row.bulan || row.tanggal_post || null, row.tanggal_post || null, text(row.link), text(row.sample_text), text(row.platform), user || null, source || 'form'],
      )
    },
  },
  creator: {
    title: 'Master creator',
    hint: '1940 username hasil migrasi spreadsheet.',
    columns: [
      { key: 'username', label: 'Username', input: true },
      { key: 'kategori', label: 'Kategori', input: true },
      { key: 'channel', label: 'Channel', input: true },
      { key: 'is_top_creator', label: 'Top' },
      { key: 'is_blacklist', label: 'Blacklist' },
      { key: 'notes', label: 'Notes', input: true },
    ],
    list: () => affMany(
      `SELECT id, username, kategori, channel, is_top_creator, is_blacklist, notes
       FROM aff_creator WHERE deleted_at IS NULL AND username <> '_unknown'
       ORDER BY username`,
    ),
    async insert(row, { user, source }) {
      return ensureCreator(row.username, { user, source, kategori: row.kategori, channel: row.channel })
    },
  },
  top_creator: {
    title: 'Top creator',
    hint: 'Creator bertanda top di spreadsheet.',
    columns: [
      { key: 'username', label: 'Username' },
      { key: 'kategori', label: 'Kategori' },
      { key: 'channel', label: 'Channel' },
    ],
    list: () => affMany(
      `SELECT id, username, kategori, channel FROM aff_creator
       WHERE deleted_at IS NULL AND is_top_creator = true ORDER BY username`,
    ),
  },
  recovery: {
    title: 'Recovery',
    hint: 'Sheet RECOVERY / trial live.',
    columns: [
      { key: 'username', label: 'Username', input: true },
      { key: 'jenis', label: 'Jenis', input: true },
      { key: 'platform', label: 'Platform', input: true },
      { key: 'checklist', label: 'Checklist' },
      { key: 'notes', label: 'Notes', input: true },
    ],
    list: () => affMany(
      `SELECT r.id, c.username, r.jenis, r.platform, r.checklist, r.notes
       FROM aff_recovery r
       LEFT JOIN aff_creator c ON c.id = r.creator_id
       WHERE r.deleted_at IS NULL
       ORDER BY r.id DESC`,
    ),
    async insert(row, { user, source }) {
      const creator = await ensureCreator(row.username, { user, source })
      const jenis = row.jenis === 'trial_live_q4' ? 'trial_live_q4' : 'recovery'
      return affOne(
        `INSERT INTO aff_recovery (creator_id, jenis, platform, checklist, notes, created_by, source)
         VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
        [creator.id, jenis, text(row.platform), Boolean(row.checklist), text(row.notes), user || null, source || 'form'],
      )
    },
  },
  seeding: {
    title: 'Seeding',
    hint: 'Sheet SEEDING campaign.',
    columns: [
      { key: 'campaign', label: 'Campaign', input: true },
      { key: 'username', label: 'Username', input: true },
      { key: 'platform', label: 'Platform', input: true },
      { key: 'sample_text', label: 'Sample', input: true },
      { key: 'diterima', label: 'Diterima' },
    ],
    list: () => affMany(
      `SELECT s.id, s.campaign, c.username, s.platform, s.sample_text, s.diterima
       FROM aff_seeding s
       LEFT JOIN aff_creator c ON c.id = s.creator_id
       WHERE s.deleted_at IS NULL
       ORDER BY s.id DESC`,
    ),
    async insert(row, { user, source }) {
      const creator = await ensureCreator(row.username, { user, source })
      return affOne(
        `INSERT INTO aff_seeding (campaign, creator_id, platform, sample_text, diterima, created_by, source)
         VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
        [text(row.campaign) || 'seeding', creator.id, text(row.platform), text(row.sample_text), Boolean(row.diterima), user || null, source || 'form'],
      )
    },
  },
  blacklist: {
    title: 'Blacklist',
    hint: 'Username yang tidak boleh di-reach.',
    columns: [
      { key: 'username', label: 'Username', input: true },
      { key: 'blacklist_alasan', label: 'Alasan', input: true },
    ],
    list: () => affMany(
      `SELECT id, username, blacklist_alasan FROM aff_creator
       WHERE deleted_at IS NULL AND is_blacklist = true ORDER BY username`,
    ),
    async insert(row, { user, source }) {
      const creator = await ensureCreator(row.username, { user, source })
      return affOne(
        `UPDATE aff_creator SET is_blacklist = true, blacklist_alasan = COALESCE($2, blacklist_alasan) WHERE id = $1 RETURNING id, username, blacklist_alasan`,
        [creator.id, text(row.blacklist_alasan)],
      )
    },
  },
  paid_deal: {
    title: 'Data Paid',
    hint: 'Sheet DATA PAID dan KONTRAK. 5 deal seed. Data sensitif dimasking untuk tim.',
    columns: [
      { key: 'username', label: 'Username', input: true, filter: true },
      { key: 'jenis', label: 'Jenis', input: true, filter: true },
      { key: 'status', label: 'Status', input: true, filter: true },
      { key: 'sow', label: 'SOW', input: true },
      { key: 'ratecard', label: 'Rate', format: 'rp', input: true },
      { key: 'periode_mulai', label: 'Mulai', format: 'date', input: true },
      { key: 'periode_selesai', label: 'Selesai', format: 'date', input: true },
      { key: 'sheet', label: 'Sheet', filter: true },
    ],
    list: ({ isAdmin } = {}) => affMany(
      `SELECT d.id, c.username, c.channel, d.jenis, d.status, d.sow, d.rate, d.ratecard, d.periode_mulai::text, d.periode_selesai::text, d.payment_info, d.shipping_info,
              ${sheetSql('d')} AS sheet
       FROM aff_paid_deal d
       LEFT JOIN aff_creator c ON c.id = d.creator_id
       WHERE d.deleted_at IS NULL
       ORDER BY d.id DESC`,
    ).then((rows) => rows.map((row) => publicRow(row, isAdmin))),
    async insert(row, { user, source }) {
      const creator = await ensureCreator(row.username, { user, source })
      const jenis = row.jenis === 'kontrak' ? 'kontrak' : 'paid'
      return affOne(
        `INSERT INTO aff_paid_deal (creator_id, jenis, status, sow, rate, ratecard, periode_mulai, periode_selesai, created_by, source)
         VALUES ($1,$2,$3,$4,$5,$5,$6,$7,$8,$9) RETURNING *`,
        [creator.id, jenis, text(row.status), text(row.sow), row.ratecard || row.rate || null, row.periode_mulai || null, row.periode_selesai || null, user || null, source || 'form'],
      )
    },
  },
  paid_weekly: {
    title: 'Paid GMV',
    hint: 'Sheet PAID GMV dan KONTRAK mingguan. Filter sheet untuk memisahkan Paid GMV vs Kontrak.',
    columns: [
      { key: 'username', label: 'Username', input: true, filter: true },
      { key: 'jenis', label: 'Jenis', input: true, filter: true },
      { key: 'bulan', label: 'Bulan', format: 'date', input: true },
      { key: 'minggu_ke', label: 'Minggu', input: true },
      { key: 'gmv', label: 'GMV', format: 'rp', input: true },
      { key: 'komisi', label: 'Komisi', format: 'rp', input: true },
      { key: 'item_sold', label: 'Item', input: true },
      { key: 'video', label: 'Video', input: true },
      { key: 'sheet', label: 'Sheet', filter: true },
    ],
    list: () => affMany(
      `SELECT w.id, c.username, w.jenis, w.bulan::text, w.minggu_ke, w.gmv, w.komisi, w.item_sold, w.video, w.roi_sheet,
              ${sheetSql('w')} AS sheet
       FROM aff_paid_weekly w
       LEFT JOIN aff_creator c ON c.id = w.creator_id
       WHERE w.deleted_at IS NULL
       ORDER BY w.bulan DESC, w.minggu_ke, c.username`,
    ),
    async insert(row, { user, source }) {
      const creator = await ensureCreator(row.username, { user, source })
      return affOne(
        `INSERT INTO aff_paid_weekly (creator_id, jenis, bulan, minggu_ke, gmv, komisi, item_sold, video, created_by, source)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
        [creator.id, text(row.jenis), row.bulan, row.minggu_ke || 1, row.gmv || 0, row.komisi || 0, row.item_sold || 0, row.video || 0, user || null, source || 'form'],
      )
    },
  },
  spending: {
    title: 'Spending',
    hint: 'Sheet SPENDING. 5 baris seed, total Rp 2.640.000. Rekening tujuan dimasking untuk tim.',
    columns: [
      { key: 'tanggal', label: 'Tanggal', format: 'date', input: true },
      { key: 'kategori', label: 'Kategori', input: true, filter: true },
      { key: 'keterangan', label: 'Keterangan', input: true },
      { key: 'nominal', label: 'Nominal', format: 'rp', input: true },
      { key: 'konfirmasi', label: 'Konfirmasi' },
      { key: 'sheet', label: 'Sheet', filter: true },
    ],
    list: ({ isAdmin } = {}) => affMany(
      `SELECT id, tanggal::text, bulan::text, kategori, keterangan, rek_tujuan, nominal, konfirmasi,
              ${sheetSql()} AS sheet
       FROM aff_spending WHERE deleted_at IS NULL ORDER BY tanggal DESC, id DESC`,
    ).then((rows) => rows.map((row) => publicRow(row, isAdmin))),
    async insert(row, { user, source }) {
      return affOne(
        `INSERT INTO aff_spending (tanggal, bulan, kategori, keterangan, nominal, konfirmasi, created_by, source)
         VALUES ($1, date_trunc('month', $1::date)::date, $2, $3, $4, $5, $6, $7) RETURNING *`,
        [row.tanggal, text(row.kategori), text(row.keterangan), row.nominal || 0, Boolean(row.konfirmasi), user || null, source || 'form'],
      )
    },
  },
  template: {
    title: 'Template chat',
    hint: 'Template pesan dari spreadsheet.',
    columns: [
      { key: 'konteks', label: 'Konteks', input: true },
      { key: 'teks', label: 'Teks', input: true },
    ],
    list: () => affMany(`SELECT id, konteks, teks FROM aff_template WHERE deleted_at IS NULL ORDER BY id`),
    async insert(row, { user, source }) {
      return affOne(
        `INSERT INTO aff_template (konteks, teks, created_by, source) VALUES ($1,$2,$3,$4) RETURNING *`,
        [text(row.konteks) || 'umum', text(row.teks) || '', user || null, source || 'form'],
      )
    },
  },
  resource: {
    title: 'Link resource',
    hint: 'Sheet RESOURCE / link kerja.',
    columns: [
      { key: 'judul', label: 'Judul', input: true },
      { key: 'url', label: 'URL', input: true },
    ],
    list: () => affMany(`SELECT id, judul, url FROM aff_resource_link WHERE deleted_at IS NULL ORDER BY id`),
    async insert(row, { user, source }) {
      return affOne(
        `INSERT INTO aff_resource_link (judul, url, created_by, source) VALUES ($1,$2,$3,$4) RETURNING *`,
        [text(row.judul) || 'resource', text(row.url) || '', user || null, source || 'form'],
      )
    },
  },
  schedule: {
    title: 'Jadwal',
    hint: 'Sheet JADWAL kerja tracker.',
    columns: [
      { key: 'hari', label: 'Hari', input: true },
      { key: 'jam', label: 'Jam', input: true },
      { key: 'aktivitas', label: 'Aktivitas', input: true },
    ],
    list: () => affMany(`SELECT id, hari, jam, aktivitas FROM aff_schedule WHERE deleted_at IS NULL ORDER BY id`),
    async insert(row, { user, source }) {
      return affOne(
        `INSERT INTO aff_schedule (hari, jam, aktivitas, created_by, source) VALUES ($1,$2,$3,$4,$5) RETURNING *`,
        [text(row.hari) || '—', text(row.jam) || '—', text(row.aktivitas) || '—', user || null, source || 'form'],
      )
    },
  },
  benchmark: {
    title: 'Benchmark',
    hint: 'Threshold evaluasi paid mengikuti rumus sheet: productive 40%, stability 50%.',
    columns: [
      { key: 'key', label: 'Key' },
      { key: 'value', label: 'Value' },
    ],
    list: () => affMany(`SELECT key, value FROM aff_benchmark_setting ORDER BY key`),
  },
}

export function sheetOf(id) {
  return SHEETS[id] || null
}
