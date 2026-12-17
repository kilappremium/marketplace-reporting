#!/usr/bin/env node
/**
 * Import seed-affiliate-shopee.json ke kilap_affiliate (satu transaksi).
 *   node scripts/import-affiliate-seed.mjs --file /path/to/seed.json --apply
 * Jangan commit file seed.
 */
import fs from 'node:fs'
import path from 'node:path'
import pg from 'pg'
import { encryptSecret, encryptSecretBuf, last4Digits } from '../lib/affiliate-shopee/crypto.js'
import { evaluatePaid, DEFAULT_PAID_SETTINGS } from '../lib/affiliate-shopee/metrics.js'
import { normalizeContact, normalizePlatform, normalizeUsername, normalizeVideoLink } from '../lib/affiliate-shopee/parse.js'

const args = process.argv.slice(2)
const apply = args.includes('--apply')
const fileArg = args.includes('--file') ? args[args.indexOf('--file') + 1] : ''
const file = fileArg && !fileArg.startsWith('--')
  ? fileArg
  : '/root/.cursor/projects/root/uploads/seed-affiliate-shopee__1__9d92.json'

const ACTOR = 'seed'
const EXPECTED = {
  creator: 1940,
  product: 50,
  video: 1029,
  social_perf: 302,
  social_gmv: 2408300,
  social_terjual: 32,
  social_view: 935115,
  reach_out: 1730,
  reach_esa: 288,
  reach_q3: 1442,
  deal: 292,
  sample_order: 23,
  sample_hpp: 799244,
  sample_ongkir: 140700,
  post: 743,
  seeding: 19,
  recovery: 151,
  rate_offer: 2,
  blacklist: 1,
  paid_deal: 5,
  paid_weekly: 32,
  paid_evaluation: 16,
  spending: 5,
  spending_nominal: 2640000,
  partner: 78,
  partner_mcn: 43,
  partner_clipper: 35,
  template: 12,
  resource_link: 17,
  schedule: 41,
  errors: 0,
  paid_oct: { 1: 1402667, 2: 1468738, 3: 1422390, 4: 578572 },
  paid_sept: { bimjarrr: 34246786, ridwan_keenan: 160727562, threeautocare: 28515875 },
  paid_okt_w1_kontrak_komisi: 2206474,
}

function loadEnv() {
  for (const candidate of ['.env.production', '.env']) {
    const full = path.resolve(process.cwd(), candidate)
    if (!fs.existsSync(full)) continue
    for (const line of fs.readFileSync(full, 'utf8').split('\n')) {
      const match = line.match(/^([A-Z0-9_]+)=(.*)$/)
      if (match && !process.env[match[1]]) process.env[match[1]] = match[2].replace(/^['"]|['"]$/g, '')
    }
  }
}

function lock(value) {
  const text = String(value || '').trim()
  if (!text) return { plain: null, buf: null }
  return { plain: encryptSecret(text), buf: encryptSecretBuf(text) }
}

function num(value) {
  if (value == null || value === '') return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

export function compareVerify(got, expected = EXPECTED) {
  const diffs = []
  for (const [key, want] of Object.entries(expected)) {
    if (want && typeof want === 'object') {
      for (const inner of Object.keys(want)) {
        if (Number(got[key]?.[inner]) !== Number(want[inner])) {
          diffs.push({ key: `${key}_${inner}`, got: got[key]?.[inner], want: want[inner] })
        }
      }
      continue
    }
    if (Number(got[key]) !== Number(want)) diffs.push({ key, got: got[key], want })
  }
  return diffs
}

function seedLink(value) {
  return String(value || '').trim().replace(/\/$/, '')
}

async function importSeed(client, tables) {
  const one = async (text, params = []) => (await client.query(text, params)).rows[0] || null
  const run = (text, params = []) => client.query(text, params)
  const creators = new Map()

  async function creatorOf(username, extra = {}) {
    const handle = normalizeUsername(username) || '_unknown'
    if (creators.has(handle)) return creators.get(handle)
    const viaAlias = await one(
      `SELECT c.* FROM aff_creator c JOIN aff_creator_alias a ON a.creator_id = c.id AND a.deleted_at IS NULL
       WHERE a.alias = $1 AND c.deleted_at IS NULL`,
      [handle],
    )
    let row = viaAlias || await one(`SELECT * FROM aff_creator WHERE username = $1 AND deleted_at IS NULL`, [handle])
    const phone = normalizeContact(extra.kontak)
    const alamat = String(extra.alamat || '').trim()
    const k = lock(phone)
    const a = lock(alamat)
    if (!row) {
      row = await one(
        `INSERT INTO aff_creator (username, kontak, alamat, kontak_enc, alamat_enc, kontak_last4, kategori, channel, is_top_creator, ulang_tahun, is_blacklist, blacklist_alasan, notes, created_by, source)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING *`,
        [
          handle, k.plain, a.plain, k.buf, a.buf, last4Digits(phone), extra.kategori || null, extra.channel || null,
          Boolean(extra.is_top_creator), extra.ulang_tahun || null, Boolean(extra.is_blacklist), extra.blacklist_alasan || null,
          extra.rate_notes || extra.notes || null, ACTOR, extra.source || extra.sources?.[0] || 'seed',
        ],
      )
    }
    creators.set(handle, row)
    return row
  }

  async function productOf(name, extra = {}) {
    const nama = String(name || '').replace(/\s+/g, ' ').trim()
    if (!nama) return null
    const aliasKey = nama.toLowerCase()
    let product = await one(`SELECT * FROM aff_product WHERE lower(nama_produk) = lower($1) AND deleted_at IS NULL`, [nama])
    if (!product) {
      product = await one(
        `SELECT p.* FROM aff_product p JOIN aff_product_alias a ON a.product_id = p.id AND a.deleted_at IS NULL
         WHERE a.alias = $1 AND p.deleted_at IS NULL`,
        [aliasKey],
      )
    }
    if (!product) {
      if (!extra.create) return null
      product = await one(
        `INSERT INTO aff_product (nama_produk, gross_margin_pct, catatan_review, created_by, source) VALUES ($1,$2,$3,$4,$5) RETURNING *`,
        [nama, extra.gross_margin_pct ?? null, extra.catatan_review || null, ACTOR, extra.source || 'seed'],
      )
    }
    if (!(await one(`SELECT id FROM aff_product_alias WHERE alias = $1 AND deleted_at IS NULL`, [aliasKey]))) {
      await run(`INSERT INTO aff_product_alias (product_id, alias, created_by, source) VALUES ($1,$2,$3,$4)`, [product.id, aliasKey, ACTOR, extra.source || 'seed'])
    }
    return product
  }

  for (const row of tables.product || []) {
    const product = await productOf(row.nama_produk, { ...row, create: true })
    for (const alias of row.aliases || []) {
      const handle = String(alias || '').trim().toLowerCase()
      if (!handle) continue
      if (!(await one(`SELECT id FROM aff_product_alias WHERE alias = $1 AND deleted_at IS NULL`, [handle]))) {
        await run(`INSERT INTO aff_product_alias (product_id, alias, created_by, source) VALUES ($1,$2,$3,$4)`, [product.id, handle, ACTOR, 'seed'])
      }
    }
  }

  for (const row of tables.creator || []) {
    const creator = await creatorOf(row.username, row)
    for (const alias of row.aliases || []) {
      const handle = normalizeUsername(alias)
      if (!handle || handle === creator.username) continue
      if (!(await one(`SELECT id FROM aff_creator_alias WHERE alias = $1 AND deleted_at IS NULL`, [handle]))) {
        await run(`INSERT INTO aff_creator_alias (creator_id, alias, created_by, source) VALUES ($1,$2,$3,$4)`, [creator.id, handle, ACTOR, 'seed'])
      }
    }
  }

  for (const row of tables.video || []) {
    const link = seedLink(row.link)
    if (!link) continue
    const creator = row.username ? await creatorOf(row.username, { source: row.sources?.[0] }) : null
    let video = await one(`SELECT * FROM aff_video WHERE link_video = $1 AND deleted_at IS NULL`, [link])
    if (!video) {
      video = await one(
        `INSERT INTO aff_video (link_video, creator_id, platform, tanggal_post, tanggal_upload, status_video, status_set_by, created_by, source)
         VALUES ($1,$2,$3,$4,$4,$5,$6,$7,$8) RETURNING *`,
        [link, creator?.id || null, normalizePlatform(row.platform) || 'shopee_video', row.tanggal_post || row.bulan, row.status_video || 'lama', ACTOR, ACTOR, row.sources?.[0] || 'seed'],
      )
    }
    for (const name of row.products || []) {
      const product = await productOf(name)
      if (product) await run(`INSERT INTO aff_video_product (video_id, product_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`, [video.id, product.id])
    }
  }

  for (const row of tables.social_perf || []) {
    const link = seedLink(row.link) || normalizeVideoLink(row.link)
    const creator = row.username ? await creatorOf(row.username, { source: row.source }) : null
    let video = link ? await one(`SELECT * FROM aff_video WHERE link_video = $1 AND deleted_at IS NULL`, [link]) : null
    if (!video && link) {
      video = await one(`SELECT * FROM aff_video WHERE link_video = $1 AND deleted_at IS NULL`, [normalizeVideoLink(link)])
    }
    const saved = await one(
      `INSERT INTO aff_social_perf (periode_type, periode_start, platform, creator_id, video_id, view, gmv, terjual, created_by, source)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
      [row.periode_type || 'month', row.periode_start, normalizePlatform(row.platform) || row.platform, creator?.id || null, video?.id || null, num(row.view), num(row.gmv) || 0, num(row.terjual) || 0, ACTOR, row.source],
    )
    for (const name of row.products || []) {
      const product = await productOf(name)
      if (product) await run(`INSERT INTO aff_social_perf_product (perf_id, product_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`, [saved.id, product.id])
    }
  }

  for (const row of tables.reach_out || []) {
    const creator = await creatorOf(row.username, row)
    await run(
      `INSERT INTO aff_reach_out (tanggal, creator_id, kategori, status, program, koreksi, created_by, source)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [row.tanggal, creator.id, row.kategori || null, row.status || 'reach', row.program || null, row.koreksi || null, ACTOR, row.source],
    )
  }

  for (const row of tables.deal || []) {
    const creator = await creatorOf(row.username, row)
    const rec = lock(row.penerima)
    const deal = await one(
      `INSERT INTO aff_deal (creator_id, bulan, tanggal, tanggal_kirim, penerima_enc, sample, sample_text, sow, sow_qty, sow_format, done_post, status, created_by, source)
       VALUES ($1,$2,$3,$3,$4,$5,$5,$6,$7,$8,$9,'dealing',$10,$11) RETURNING *`,
      [creator.id, row.bulan, row.tanggal || row.bulan, rec.buf, row.sample_text || null, row.sow || null, row.sow_qty ?? null, row.sow_format || null, Boolean(row.done_post), ACTOR, row.source],
    )
    for (const name of row.products || []) {
      const product = await productOf(name)
      if (product) await run(`INSERT INTO aff_deal_product (deal_id, product_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`, [deal.id, product.id])
    }
  }

  for (const row of tables.sample_order || []) {
    const product = row.produk ? await productOf(row.produk) : null
    await run(
      `INSERT INTO aff_sample_order (tanggal, akun_shopee, marketplace, product_id, sku_text, qty, harga, hpp, ongkir, created_by, source)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$7,$8,$9,$10)`,
      [row.tanggal, row.akun_shopee || null, row.marketplace || null, product?.id || null, row.produk || null, row.qty || 1, num(row.hpp), num(row.ongkir), ACTOR, row.source],
    )
  }

  for (const row of tables.post || []) {
    const creator = await creatorOf(row.username, row)
    const link = seedLink(row.link) || normalizeVideoLink(row.link)
    let video = link ? await one(`SELECT * FROM aff_video WHERE link_video = $1 AND deleted_at IS NULL`, [link]) : null
    if (!video && link) {
      video = await one(`SELECT * FROM aff_video WHERE link_video = $1 AND deleted_at IS NULL`, [normalizeVideoLink(link)])
    }
    const product = row.products?.[0] ? await productOf(row.products[0]) : null
    await run(
      `INSERT INTO aff_post (creator_id, bulan, tanggal_post, link, sample, sample_text, platform, product_id, done_post, video_id, created_by, source)
       VALUES ($1,$2,$3,$4,$5,$5,$6,$7,$8,$9,$10,$11)`,
      [creator.id, row.bulan, row.tanggal_post, link || null, row.sample_text || null, row.platform || null, product?.id || null, Boolean(row.done_post), video?.id || null, ACTOR, row.source],
    )
  }

  for (const row of tables.seeding || []) {
    const creator = await creatorOf(row.username, row)
    const rec = lock(row.penerima)
    await run(
      `INSERT INTO aff_seeding (campaign, creator_id, platform, sample_text, penerima_enc, diterima, created_by, source)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [row.campaign, creator.id, row.platform || null, row.sample_text || null, rec.buf, Boolean(row.diterima), ACTOR, row.source],
    )
  }
  for (const row of tables.recovery || []) {
    const creator = await creatorOf(row.username, row)
    await run(
      `INSERT INTO aff_recovery (creator_id, jenis, platform, checklist, notes, created_by, source) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [creator.id, row.jenis || 'recovery', row.platform || null, Boolean(row.checklist), row.notes || null, ACTOR, row.source],
    )
  }
  for (const row of tables.rate_offer || []) {
    const creator = await creatorOf(row.username, row)
    await run(
      `INSERT INTO aff_rate_offer (creator_id, bulan, rate, notes, take_it, created_by, source) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [creator.id, row.bulan || null, num(row.rate), row.notes || null, Boolean(row.take_it), ACTOR, row.source],
    )
  }
  for (const row of tables.blacklist || []) {
    const creator = await creatorOf(row.username, { ...row, is_blacklist: true })
    await run(`UPDATE aff_creator SET is_blacklist = true, blacklist_alasan = COALESCE($2, blacklist_alasan) WHERE id = $1`, [creator.id, row.alasan || null])
  }

  for (const row of tables.paid_deal || []) {
    const creator = await creatorOf(row.username, row)
    const pay = lock(row.payment_info)
    const ship = lock(row.shipping_info)
    await run(
      `INSERT INTO aff_paid_deal (creator_id, jenis, status, sow, rate, ratecard, mou_file, periode_mulai, periode_selesai, payment_info, shipping_info, payment_enc, shipping_enc, created_by, source)
       VALUES ($1,$2,$3,$4,$5,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
      [creator.id, row.jenis || 'paid', row.status || null, row.sow || null, num(row.ratecard ?? row.rate), row.mou_file || null, row.periode_mulai || null, row.periode_selesai || null, pay.plain, ship.plain, pay.buf, ship.buf, ACTOR, row.source],
    )
  }
  for (const row of tables.paid_weekly || []) {
    const creator = await creatorOf(row.username, row)
    await run(
      `INSERT INTO aff_paid_weekly (creator_id, jenis, bulan, minggu_ke, gmv, komisi, item_sold, video, roi_sheet, koreksi, created_by, source)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [creator.id, row.jenis || null, row.bulan, row.minggu_ke, num(row.gmv) || 0, num(row.komisi), num(row.item_sold) || 0, num(row.video) || 0, num(row.roi_sheet), row.koreksi || null, ACTOR, row.source],
    )
  }
  for (const row of tables.paid_monthly_sheet_total || []) {
    const creator = await creatorOf(row.username, row)
    await run(
      `INSERT INTO aff_paid_monthly_sheet_total (creator_id, bulan, gmv, komisi, item_sold, video, created_by, source)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [creator.id, row.bulan, num(row.gmv), num(row.komisi), num(row.item_sold), num(row.video), ACTOR, row.source],
    )
  }

  for (const row of tables.benchmark_setting || []) {
    await run(
      `INSERT INTO aff_benchmark_setting (key, value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
      [row.key, num(row.value)],
    )
  }
  for (const row of tables.benchmark_level || []) {
    await run(
      `UPDATE aff_benchmark_level SET nama=$2, offer_video_min=$3, offer_video_max=$4, offer_live_min=$5, offer_live_max=$6, alasan=$7 WHERE level=$1`,
      [row.level, row.nama, num(row.offer_video_min), num(row.offer_video_max), num(row.offer_live_min), num(row.offer_live_max), row.alasan || null],
    )
  }

  const settingRows = (await client.query(`SELECT key, value FROM aff_benchmark_setting`)).rows
  const settings = { ...DEFAULT_PAID_SETTINGS }
  for (const item of settingRows) settings[item.key] = Number(item.value)
  const levels = (await client.query(`SELECT * FROM aff_benchmark_level ORDER BY level`)).rows
  for (const row of tables.paid_evaluation || []) {
    const creator = await creatorOf(row.username, row)
    const computed = evaluatePaid({
      gmv1: row.gmv_bulan_1,
      gmv2: row.gmv_bulan_2,
      totalContent: row.total_content,
      driveSales: row.drive_sales,
      settings,
      levels,
    })
    await run(
      `INSERT INTO aff_paid_evaluation (
         creator_id, periode_label, bulan_1, bulan_2, gmv_bulan_1, gmv_bulan_2, total_content, drive_sales,
         total_gmv, growth_gmv_pct, gmv_stability_pct, productive_rate_pct, avg_gmv_per_content,
         pass_gmv, pass_productive, pass_stability, total_pass, final_status, benchmark_level, notes, sheet_snapshot, created_by, source
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21::jsonb,$22,$23)`,
      [
        creator.id, row.periode_label, row.bulan_1, row.bulan_2, num(row.gmv_bulan_1), num(row.gmv_bulan_2), row.total_content, row.drive_sales,
        computed.total_gmv, computed.growth_gmv_pct, computed.gmv_stability_pct, computed.productive_rate_pct, computed.avg_gmv_per_content,
        computed.pass_gmv, computed.pass_productive, computed.pass_stability, computed.total_pass, computed.final_status,
        computed.level, computed.notes, JSON.stringify(row.sheet_snapshot || {}), ACTOR, row.source,
      ],
    )
  }

  for (const row of tables.spending || []) {
    const creator = row.username ? await creatorOf(row.username, row) : null
    const rek = lock(row.rek_tujuan)
    await run(
      `INSERT INTO aff_spending (tanggal, bulan, kategori, keterangan, rek_tujuan, rek_tujuan_enc, nominal, konfirmasi, creator_id, created_by, source)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [row.tanggal, row.bulan, row.kategori, row.keterangan || null, rek.plain, rek.buf, num(row.nominal) || 0, Boolean(row.konfirmasi), creator?.id || null, ACTOR, row.source],
    )
  }
  for (const row of tables.partner || []) {
    const kontak = lock(row.kontak)
    const pic = lock(row.pic)
    await run(
      `INSERT INTO aff_partner (tipe, nama, kontak, pic, progress, platform, paid_barter, date_deal, sku_text, link, room_campaign, pricelist, notes, kontak_enc, pic_enc, created_by, source)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
      [
        row.tipe, row.nama, kontak.plain, pic.plain, row.progress || null, row.platform || null, row.paid_barter || null, row.date_deal || null,
        row.sku_text || null, row.link || null, row.room_campaign || null, row.pricelist || null, row.notes || null, kontak.buf, pic.buf, ACTOR, row.source,
      ],
    )
  }
  for (const row of tables.template || []) {
    await run(`INSERT INTO aff_template (konteks, teks, created_by, source) VALUES ($1,$2,$3,$4)`, [row.konteks, row.teks, ACTOR, row.source])
  }
  for (const row of tables.resource_link || []) {
    await run(`INSERT INTO aff_resource_link (judul, url, created_by, source) VALUES ($1,$2,$3,$4)`, [row.judul, row.url || '', ACTOR, row.source])
  }
  for (const row of tables.schedule || []) {
    await run(`INSERT INTO aff_schedule (hari, jam, aktivitas, created_by, source) VALUES ($1,$2,$3,$4,$5)`, [row.hari, row.jam, row.aktivitas, ACTOR, row.source])
  }
  for (const row of tables._errors || []) {
    await run(
      `INSERT INTO aff_migration_issue (source, issue, value, created_by) VALUES ($1,$2,$3,$4)`,
      [row.source, row.issue, String(row.value ?? ''), ACTOR],
    )
  }
}

async function verify(client) {
  const count = async (sql, params = []) => Number((await client.query(sql, params)).rows[0]?.n || 0)
  const paidOct = {}
  const weeks = await client.query(
    `SELECT minggu_ke, SUM(gmv)::float AS gmv FROM aff_paid_weekly
     WHERE deleted_at IS NULL AND jenis = 'paid' AND bulan = '2026-10-01'
     GROUP BY 1`,
  )
  for (const row of weeks.rows) paidOct[row.minggu_ke] = row.gmv
  const paidSept = {}
  const sept = await client.query(
    `SELECT c.username, SUM(w.gmv)::float AS gmv
     FROM aff_paid_weekly w JOIN aff_creator c ON c.id = w.creator_id
     WHERE w.deleted_at IS NULL AND w.jenis = 'kontrak' AND w.bulan = '2026-09-01'
     GROUP BY 1`,
  )
  for (const row of sept.rows) paidSept[row.username] = row.gmv
  return {
    creator: await count(`SELECT COUNT(*)::int AS n FROM aff_creator WHERE deleted_at IS NULL AND username <> '_unknown'`),
    product: await count(`SELECT COUNT(*)::int AS n FROM aff_product WHERE deleted_at IS NULL`),
    video: await count(`SELECT COUNT(*)::int AS n FROM aff_video WHERE deleted_at IS NULL`),
    social_perf: await count(`SELECT COUNT(*)::int AS n FROM aff_social_perf WHERE deleted_at IS NULL`),
    social_gmv: await count(`SELECT COALESCE(SUM(gmv),0)::float AS n FROM aff_social_perf WHERE deleted_at IS NULL`),
    social_terjual: await count(`SELECT COALESCE(SUM(terjual),0)::int AS n FROM aff_social_perf WHERE deleted_at IS NULL`),
    social_view: await count(`SELECT COALESCE(SUM(view),0)::float AS n FROM aff_social_perf WHERE deleted_at IS NULL`),
    reach_out: await count(`SELECT COUNT(*)::int AS n FROM aff_reach_out WHERE deleted_at IS NULL`),
    reach_esa: await count(`SELECT COUNT(*)::int AS n FROM aff_reach_out WHERE deleted_at IS NULL AND program = 'ESA'`),
    reach_q3: await count(`SELECT COUNT(*)::int AS n FROM aff_reach_out WHERE deleted_at IS NULL AND program = 'Q3-Q4'`),
    deal: await count(`SELECT COUNT(*)::int AS n FROM aff_deal WHERE deleted_at IS NULL`),
    sample_order: await count(`SELECT COUNT(*)::int AS n FROM aff_sample_order WHERE deleted_at IS NULL`),
    sample_hpp: await count(`SELECT COALESCE(SUM(hpp),0)::float AS n FROM aff_sample_order WHERE deleted_at IS NULL`),
    sample_ongkir: await count(`SELECT COALESCE(SUM(ongkir),0)::float AS n FROM aff_sample_order WHERE deleted_at IS NULL`),
    post: await count(`SELECT COUNT(*)::int AS n FROM aff_post WHERE deleted_at IS NULL`),
    seeding: await count(`SELECT COUNT(*)::int AS n FROM aff_seeding WHERE deleted_at IS NULL`),
    recovery: await count(`SELECT COUNT(*)::int AS n FROM aff_recovery WHERE deleted_at IS NULL`),
    rate_offer: await count(`SELECT COUNT(*)::int AS n FROM aff_rate_offer WHERE deleted_at IS NULL`),
    blacklist: await count(`SELECT COUNT(*)::int AS n FROM aff_creator WHERE is_blacklist AND deleted_at IS NULL`),
    paid_deal: await count(`SELECT COUNT(*)::int AS n FROM aff_paid_deal WHERE deleted_at IS NULL`),
    paid_weekly: await count(`SELECT COUNT(*)::int AS n FROM aff_paid_weekly WHERE deleted_at IS NULL`),
    paid_evaluation: await count(`SELECT COUNT(*)::int AS n FROM aff_paid_evaluation WHERE deleted_at IS NULL`),
    spending: await count(`SELECT COUNT(*)::int AS n FROM aff_spending WHERE deleted_at IS NULL`),
    spending_nominal: await count(`SELECT COALESCE(SUM(nominal),0)::float AS n FROM aff_spending WHERE deleted_at IS NULL`),
    partner: await count(`SELECT COUNT(*)::int AS n FROM aff_partner WHERE deleted_at IS NULL`),
    partner_mcn: await count(`SELECT COUNT(*)::int AS n FROM aff_partner WHERE deleted_at IS NULL AND tipe = 'mcn'`),
    partner_clipper: await count(`SELECT COUNT(*)::int AS n FROM aff_partner WHERE deleted_at IS NULL AND tipe = 'clipper'`),
    template: await count(`SELECT COUNT(*)::int AS n FROM aff_template WHERE deleted_at IS NULL`),
    resource_link: await count(`SELECT COUNT(*)::int AS n FROM aff_resource_link WHERE deleted_at IS NULL`),
    schedule: await count(`SELECT COUNT(*)::int AS n FROM aff_schedule WHERE deleted_at IS NULL`),
    errors: await count(`SELECT COUNT(*)::int AS n FROM aff_migration_issue WHERE deleted_at IS NULL`),
    paid_oct: paidOct,
    paid_sept: paidSept,
    paid_okt_w1_kontrak_komisi: await count(
      `SELECT COALESCE(SUM(komisi),0)::float AS n FROM aff_paid_weekly
       WHERE deleted_at IS NULL AND jenis = 'kontrak' AND bulan = '2026-10-01' AND minggu_ke = 1`,
    ),
  }
}

async function main() {
  loadEnv()
  if (!fs.existsSync(file)) {
    console.error('Seed tidak ditemukan:', file)
    process.exit(1)
  }
  const seed = JSON.parse(fs.readFileSync(file, 'utf8'))
  const tables = seed.tables || seed
  console.log(apply ? 'APPLY' : 'DRY-RUN', file)
  console.log('meta', seed.meta || '')
  if (!apply) {
    const preview = {}
    for (const [key, rows] of Object.entries(tables)) preview[key] = Array.isArray(rows) ? rows.length : rows
    console.log(preview)
    return
  }
  const url = String(process.env.AFFILIATE_DATABASE_URL || '').trim()
  if (!url) throw new Error('AFFILIATE_DATABASE_URL belum diset.')
  const pool = new pg.Pool({ connectionString: url, max: 2 })
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    if (!process.env.SKIP_TRUNCATE) {
      await client.query(`
        DO $$
        DECLARE r record;
        BEGIN
          FOR r IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename LIKE 'aff_%'
          LOOP
            EXECUTE format('TRUNCATE TABLE %I RESTART IDENTITY CASCADE', r.tablename);
          END LOOP;
        END $$;
      `)
    }
    await importSeed(client, tables)
    const got = await verify(client)
    const diffs = compareVerify(got)
    if (diffs.length) {
      console.error('VERIFY FAIL', diffs)
      await client.query('ROLLBACK')
      process.exitCode = 1
      return
    }
    await client.query('COMMIT')
    const report = [
      '# Verifikasi import seed Affiliate Shopee',
      '',
      `Tanggal: ${new Date().toISOString()}`,
      `Sumber: ${seed.meta?.sumber || file}`,
      '',
      '| Tabel | DB | Kontrol |',
      '|---|---:|---:|',
      ...Object.entries(EXPECTED).filter(([, want]) => typeof want !== 'object').map(([key, want]) => `| ${key} | ${got[key]} | ${want} |`),
      '',
      'Paid Okt GMV W1–W4: ' + [1, 2, 3, 4].map((week) => got.paid_oct[week]).join(' · '),
      'Kontrak Sept GMV: bimjarrr ' + got.paid_sept.bimjarrr + ' · ridwan_keenan ' + got.paid_sept.ridwan_keenan + ' · threeautocare ' + got.paid_sept.threeautocare,
      'Kontrak Okt W1 komisi: ' + got.paid_okt_w1_kontrak_komisi,
      '',
      '**HASIL: LOLOS**',
      '',
    ].join('\n')
    fs.writeFileSync(path.resolve(process.cwd(), 'migration_verify.md'), report)
    console.log(report)
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
    await pool.end()
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(err)
    process.exit(1)
  })
}
