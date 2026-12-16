import pg from 'pg'
import { encryptSecret, encryptSecretBuf, last4Digits } from '../lib/affiliate-shopee/crypto.js'
import { normalizeContact, normalizeUsername, normalizeVideoLink } from '../lib/affiliate-shopee/parse.js'

const ACTOR = 'migrasi'
const { Pool } = pg

function lockContact(kontak, alamat) {
  const phone = normalizeContact(kontak)
  const address = String(alamat || '').trim()
  return {
    kontak: phone ? encryptSecret(phone) : null,
    kontak_enc: phone ? encryptSecretBuf(phone) : null,
    kontak_last4: last4Digits(phone),
    alamat: address ? encryptSecret(address) : null,
    alamat_enc: address ? encryptSecretBuf(address) : null,
  }
}

export async function applyMigration(extracted) {
  const url = String(process.env.AFFILIATE_DATABASE_URL || '').trim()
  if (!url) throw new Error('AFFILIATE_DATABASE_URL belum diset.')
  const pool = new Pool({ connectionString: url, max: 4 })
  const one = async (text, params = []) => (await pool.query(text, params)).rows[0] || null
  const run = (text, params = []) => pool.query(text, params)
  const counts = {}

  async function bySource(table, source) {
    return one(`SELECT * FROM ${table} WHERE source = $1 AND deleted_at IS NULL`, [source])
  }

  async function creatorOf(username, extra = {}) {
    const handle = normalizeUsername(username)
    if (!handle) throw new Error('Username kosong')
    const viaAlias = await one(
      `SELECT c.* FROM aff_creator c
       JOIN aff_creator_alias a ON a.creator_id = c.id AND a.deleted_at IS NULL
       WHERE a.alias = $1 AND c.deleted_at IS NULL`,
      [handle],
    )
    let creator = viaAlias || await one(`SELECT * FROM aff_creator WHERE username = $1 AND deleted_at IS NULL`, [handle])
    const locked = extra.kontak || extra.alamat ? lockContact(extra.kontak, extra.alamat) : null
    if (creator) {
      if (locked) {
        creator = await one(
          `UPDATE aff_creator SET
             kontak = COALESCE($2, kontak), alamat = COALESCE($3, alamat),
             kontak_enc = COALESCE($4, kontak_enc), alamat_enc = COALESCE($5, alamat_enc),
             kontak_last4 = COALESCE($6, kontak_last4)
           WHERE id = $1 RETURNING *`,
          [creator.id, locked.kontak, locked.alamat, locked.kontak_enc, locked.alamat_enc, locked.kontak_last4],
        )
      }
      return creator
    }
    const fresh = lockContact(extra.kontak, extra.alamat)
    return one(
      `INSERT INTO aff_creator (username, kontak, alamat, kontak_enc, alamat_enc, kontak_last4, source, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [handle, fresh.kontak, fresh.alamat, fresh.kontak_enc, fresh.alamat_enc, fresh.kontak_last4, extra.source || 'migrasi', ACTOR],
    )
  }

  async function addAlias(creatorId, alias, source) {
    const handle = normalizeUsername(alias)
    if (!handle) return
    const existing = await one(`SELECT * FROM aff_creator_alias WHERE alias = $1 AND deleted_at IS NULL`, [handle])
    if (existing) return
    await run(
      `INSERT INTO aff_creator_alias (creator_id, alias, created_by, source) VALUES ($1,$2,$3,$4)`,
      [creatorId, handle, ACTOR, source],
    )
  }

  async function resolveProduct(name, source) {
    const nama = String(name || '').replace(/\s+/g, ' ').trim()
    if (!nama) return null
    const alias = nama.toLowerCase()
    const via = await one(
      `SELECT p.* FROM aff_product p
       JOIN aff_product_alias a ON a.product_id = p.id AND a.deleted_at IS NULL
       WHERE a.alias = $1 AND p.deleted_at IS NULL`,
      [alias],
    )
    if (via) return via
    let product = await one(`SELECT * FROM aff_product WHERE lower(nama_produk) = lower($1) AND deleted_at IS NULL`, [nama])
    if (!product) {
      product = await one(
        `INSERT INTO aff_product (nama_produk, created_by, source) VALUES ($1,$2,$3) RETURNING *`,
        [nama, ACTOR, source],
      )
    }
    const existingAlias = await one(`SELECT * FROM aff_product_alias WHERE alias = $1 AND deleted_at IS NULL`, [alias])
    if (!existingAlias) {
      await run(
        `INSERT INTO aff_product_alias (product_id, alias, created_by, source) VALUES ($1,$2,$3,$4)`,
        [product.id, alias, ACTOR, source],
      )
    }
    return product
  }

  async function linkJoin(table, idCol, id, names, source) {
    for (const name of names || []) {
      const product = await resolveProduct(name, source)
      if (!product) continue
      await run(
        `INSERT INTO ${table} (${idCol}, product_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`,
        [id, product.id],
      )
    }
  }

  for (const row of extracted.BLACKLIST.rows) {
    const creator = await creatorOf(row.username, row)
    await run(
      `UPDATE aff_creator SET is_blacklist = true, blacklist_alasan = COALESCE($2, blacklist_alasan) WHERE id = $1`,
      [creator.id, row.blacklist_alasan || null],
    )
  }
  counts.blacklist = extracted.BLACKLIST.rows.length

  for (const row of extracted.TOP_CREATOR.rows) {
    const creator = await creatorOf(row.username, row)
    await run(`UPDATE aff_creator SET is_top_creator = true, channel = COALESCE($2, channel) WHERE id = $1`, [creator.id, row.channel || null])
    for (const alias of row.aliases) await addAlias(creator.id, alias, row.source)
    if (row.sample_text && !(await bySource('aff_seeding', `${row.source}:seed`))) {
      await run(
        `INSERT INTO aff_seeding (campaign, creator_id, sample_text, created_by, source) VALUES ($1,$2,$3,$4,$5)`,
        [row.campaign, creator.id, row.sample_text, ACTOR, `${row.source}:seed`],
      )
    }
  }
  counts.top_creator = extracted.TOP_CREATOR.rows.length

  for (const row of extracted.RATE.right) {
    const creator = await creatorOf(row.username, row)
    await run(`UPDATE aff_creator SET is_top_creator = true, ulang_tahun = COALESCE($2, ulang_tahun) WHERE id = $1`, [creator.id, row.ulang_tahun || null])
  }
  for (const row of extracted.RATE.left) {
    const creator = await creatorOf(row.username, row)
    if (!(await bySource('aff_rate_offer', row.source))) {
      await run(
        `INSERT INTO aff_rate_offer (creator_id, rate, notes, take_it, created_by, source) VALUES ($1,$2,$3,$4,$5,$6)`,
        [creator.id, row.rate, row.notes || null, row.take_it, ACTOR, row.source],
      )
    }
  }
  counts.rate = extracted.RATE.left.length

  for (const row of extracted.GRAPHENE.rows) {
    const creator = await creatorOf(row.username, row)
    if (!(await bySource('aff_seeding', row.source))) {
      await run(
        `INSERT INTO aff_seeding (campaign, creator_id, platform, sample_text, penerima_enc, diterima, created_by, source)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [row.campaign, creator.id, row.platform || null, row.sample_text || null, row.alamat ? encryptSecretBuf(row.alamat) : null, row.diterima, ACTOR, row.source],
      )
    }
  }
  counts.graphene = extracted.GRAPHENE.rows.length

  for (const row of extracted.RECOVERY.rows) {
    const creator = await creatorOf(row.username, row)
    if (!(await bySource('aff_recovery', row.source))) {
      await run(
        `INSERT INTO aff_recovery (creator_id, jenis, platform, checklist, notes, created_by, source)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [creator.id, row.jenis, row.platform || null, row.checklist || false, row.notes || null, ACTOR, row.source],
      )
    }
  }
  counts.recovery = extracted.RECOVERY.rows.length

  let reach = 0
  for (const row of [...extracted.ESA_REACH_OUT.rows, ...extracted.REACH_OUT_Q3Q4.rows]) {
    const creator = await creatorOf(row.username, row)
    const program = row.program || 'ESA'
    const existing = await one(
      `SELECT * FROM aff_reach_out WHERE tanggal=$1 AND creator_id=$2 AND COALESCE(program,'')=COALESCE($3,'') AND deleted_at IS NULL`,
      [row.tanggal, creator.id, program],
    )
    if (existing) {
      await run(
        `UPDATE aff_reach_out SET status=$2, kategori=COALESCE($3, kategori), source=COALESCE(source,$4) WHERE id=$1`,
        [existing.id, row.status || existing.status, row.kategori || null, row.source],
      )
    } else {
      await run(
        `INSERT INTO aff_reach_out (tanggal, creator_id, kategori, status, program, created_by, source)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [row.tanggal, creator.id, row.kategori || null, row.status || 'reach', program, ACTOR, row.source],
      )
    }
    reach += 1
  }
  counts.reach_out = reach

  let deals = 0
  for (const row of extracted.DEALING_Q3Q4.rows) {
    const creator = await creatorOf(row.username, row)
    let deal = await bySource('aff_deal', row.source)
    if (!deal) {
      deal = await one(
        `INSERT INTO aff_deal (creator_id, bulan, tanggal, tanggal_kirim, penerima_enc, sample, sample_text, sow, sow_qty, sow_format, done_post, status, created_by, source)
         VALUES ($1,$2,$3,$3,$4,$5,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
        [
          creator.id, row.bulan, row.tanggal || row.bulan,
          row.penerima ? encryptSecretBuf(row.penerima) : null,
          row.sample_text || null, row.sow || null, row.sow_qty, row.sow_format || null,
          row.done_post, row.status, ACTOR, row.source,
        ],
      )
    }
    await linkJoin('aff_deal_product', 'deal_id', deal.id, row.products, row.source)
    deals += 1
  }
  counts.deals = deals

  let samples = 0
  for (const row of extracted.ESA_SAMPLE.rows) {
    if (!(await bySource('aff_sample_order', row.source))) {
      const product = row.products?.[0] ? await resolveProduct(row.products[0], row.source) : null
      await run(
        `INSERT INTO aff_sample_order (tanggal, akun_shopee, marketplace, product_id, sku, sku_text, qty, harga, hpp, ongkir, created_by, source)
         VALUES ($1,$2,$3,$4,$5,$5,$6,$7,$7,$8,$9,$10)`,
        [row.tanggal, row.akun_shopee, row.marketplace || null, product?.id || null, row.sku_text || null, row.qty || 1, row.hpp, row.ongkir, ACTOR, row.source],
      )
    }
    samples += 1
  }
  counts.samples = samples

  let posts = 0
  for (const row of extracted.LINK_Q3Q4.rows) {
    const creator = await creatorOf(row.username, row)
    const link = normalizeVideoLink(row.link)
    let videoId = null
    if (link) {
      let video = await one(`SELECT * FROM aff_video WHERE link_video = $1 AND deleted_at IS NULL`, [link])
      if (!video) {
        video = await one(
          `INSERT INTO aff_video (link_video, creator_id, platform, created_by, source) VALUES ($1,$2,$3,$4,$5) RETURNING *`,
          [link, creator.id, row.platform || 'shopee_video', ACTOR, row.source],
        )
      }
      videoId = video.id
      await linkJoin('aff_video_product', 'video_id', video.id, row.products, row.source)
    }
    if (!(await bySource('aff_post', row.source))) {
      const product = row.products?.[0] ? await resolveProduct(row.products[0], row.source) : null
      await run(
        `INSERT INTO aff_post (creator_id, bulan, tanggal_post, link, sample, sample_text, sow, platform, product_id, done_post, video_id, created_by, source)
         VALUES ($1,$2,$3,$4,$5,$5,$6,$7,$8,$9,$10,$11,$12)`,
        [creator.id, row.bulan, row.tanggal_post, link || null, row.sample_text || null, row.platform, row.platform, product?.id || null, row.done_post, videoId, ACTOR, row.source],
      )
    }
    posts += 1
  }
  counts.posts = posts

  let videos = 0
  for (const row of extracted.DASHBOARD.rows) {
    const creator = await creatorOf(row.username, row)
    const link = normalizeVideoLink(row.link)
    if (link) {
      let video = await one(`SELECT * FROM aff_video WHERE link_video = $1 AND deleted_at IS NULL`, [link])
      if (!video) {
        video = await one(
          `INSERT INTO aff_video (link_video, creator_id, platform, created_by, source) VALUES ($1,$2,$3,$4,$5) RETURNING *`,
          [link, creator.id, row.platform || 'facebook', ACTOR, row.source],
        )
      }
      await linkJoin('aff_video_product', 'video_id', video.id, row.products, row.source)
      if (row.has_perf) {
        const existing = await one(
          `SELECT * FROM aff_video_perf WHERE video_id=$1 AND periode_type='month' AND periode_start=$2 AND deleted_at IS NULL`,
          [video.id, row.periode_start],
        )
        if (existing) {
          await run(`UPDATE aff_video_perf SET view=$2, gmv=$3, produk_terjual=$4 WHERE id=$1`, [existing.id, row.view, row.gmv || 0, row.produk_terjual || 0])
        } else {
          await run(
            `INSERT INTO aff_video_perf (periode_type, periode_start, video_id, view, gmv, produk_terjual, created_by, source)
             VALUES ('month',$1,$2,$3,$4,$5,$6,$7)`,
            [row.periode_start, video.id, row.view, row.gmv || 0, row.produk_terjual || 0, ACTOR, row.source],
          )
        }
      }
    }
    videos += 1
  }
  counts.dashboard_videos = videos

  for (const row of extracted.DATA_PAID.rows) {
    const creator = await creatorOf(row.username, row)
    const existing = await one(`SELECT * FROM aff_paid_deal WHERE creator_id=$1 AND jenis='paid' AND deleted_at IS NULL`, [creator.id])
    const payment = row.payment_info ? encryptSecret(row.payment_info) : null
    const shipping = row.shipping_info ? encryptSecret(row.shipping_info) : null
    if (existing) {
      await run(
        `UPDATE aff_paid_deal SET sow=$2, rate=$3, ratecard=$3, payment_info=$4, shipping_info=$5,
           payment_enc=$6, shipping_enc=$7 WHERE id=$1`,
        [existing.id, row.sow, row.rate, payment, shipping, row.payment_info ? encryptSecretBuf(row.payment_info) : null, row.shipping_info ? encryptSecretBuf(row.shipping_info) : null],
      )
    } else {
      await run(
        `INSERT INTO aff_paid_deal (creator_id, jenis, sow, rate, ratecard, payment_info, shipping_info, payment_enc, shipping_enc, created_by, source)
         VALUES ($1,'paid',$2,$3,$3,$4,$5,$6,$7,$8,$9)`,
        [creator.id, row.sow, row.rate, payment, shipping, row.payment_info ? encryptSecretBuf(row.payment_info) : null, row.shipping_info ? encryptSecretBuf(row.shipping_info) : null, ACTOR, row.source],
      )
    }
  }
  counts.data_paid = extracted.DATA_PAID.rows.length

  const kontrakDeal = {}
  for (const row of extracted.KONTRAK.rows) {
    const creator = await creatorOf(row.username, row)
    if (!kontrakDeal[row.username]) {
      let deal = await one(`SELECT * FROM aff_paid_deal WHERE creator_id=$1 AND jenis='kontrak' AND deleted_at IS NULL`, [creator.id])
      const payment = row.payment_info ? encryptSecret(row.payment_info) : null
      if (!deal) {
        deal = await one(
          `INSERT INTO aff_paid_deal (creator_id, jenis, status, sow, rate, ratecard, mou_file, payment_info, payment_enc, created_by, source)
           VALUES ($1,'kontrak',$2,$3,$4,$4,$5,$6,$7,$8,$9) RETURNING *`,
          [creator.id, row.status, row.sow, row.ratecard, row.mou_file || null, payment, row.payment_info ? encryptSecretBuf(row.payment_info) : null, ACTOR, `migrasi:KONTRAK!${row.username}`],
        )
      }
      kontrakDeal[row.username] = { creator, deal }
    }
    const { creator: c, deal } = kontrakDeal[row.username]
    const existing = await one(
      `SELECT * FROM aff_paid_weekly WHERE creator_id=$1 AND bulan=$2 AND minggu_ke=$3 AND deleted_at IS NULL`,
      [c.id, row.bulan, row.minggu_ke],
    )
    if (existing) {
      await run(
        `UPDATE aff_paid_weekly SET gmv=$2, komisi=$3, item_sold=$4, video=$5, roi_sheet=$6, paid_deal_id=$7 WHERE id=$1`,
        [existing.id, row.gmv || 0, row.komisi, row.item_sold || 0, row.video || 0, row.roi_sheet, deal.id],
      )
    } else {
      await run(
        `INSERT INTO aff_paid_weekly (creator_id, paid_deal_id, bulan, minggu_ke, gmv, komisi, item_sold, video, roi_sheet, created_by, source)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [c.id, deal.id, row.bulan, row.minggu_ke, row.gmv || 0, row.komisi, row.item_sold || 0, row.video || 0, row.roi_sheet, ACTOR, row.source],
      )
    }
  }
  counts.kontrak_weekly = extracted.KONTRAK.rows.length

  for (const row of extracted.PAID_GMV.rows) {
    const creator = await creatorOf(row.username, row)
    const existing = await one(
      `SELECT * FROM aff_paid_weekly WHERE creator_id=$1 AND bulan=$2 AND minggu_ke=$3 AND deleted_at IS NULL`,
      [creator.id, row.bulan, row.minggu_ke],
    )
    if (existing) {
      await run(
        `UPDATE aff_paid_weekly SET gmv=$2, komisi=$3, item_sold=$4, video=$5, roi_sheet=$6 WHERE id=$1`,
        [existing.id, row.gmv || 0, row.komisi || 0, row.item_sold || 0, row.video || 0, row.roi_sheet],
      )
    } else {
      await run(
        `INSERT INTO aff_paid_weekly (creator_id, bulan, minggu_ke, gmv, komisi, item_sold, video, roi_sheet, created_by, source)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [creator.id, row.bulan, row.minggu_ke, row.gmv || 0, row.komisi || 0, row.item_sold || 0, row.video || 0, row.roi_sheet, ACTOR, row.source],
      )
    }
  }
  counts.paid_gmv_weekly = extracted.PAID_GMV.rows.length

  const { evaluatePaid, DEFAULT_PAID_SETTINGS } = await import('../lib/affiliate-shopee/metrics.js')
  const settingRows = (await pool.query(`SELECT key, value FROM aff_benchmark_setting`)).rows
  const settings = { ...DEFAULT_PAID_SETTINGS }
  for (const item of settingRows) settings[item.key] = Number(item.value)
  const levels = (await pool.query(`SELECT * FROM aff_benchmark_level ORDER BY level`)).rows
  for (const row of extracted.PAID_CON.rows) {
    const creator = await creatorOf(row.username, row)
    const computed = evaluatePaid({
      gmv1: row.gmv_bulan_1,
      gmv2: row.gmv_bulan_2,
      totalContent: row.total_content,
      driveSales: row.drive_sales,
      settings,
      levels,
    })
    const existing = await one(
      `SELECT * FROM aff_paid_evaluation WHERE creator_id=$1 AND periode_label=$2 AND deleted_at IS NULL`,
      [creator.id, row.periode_label],
    )
    const snap = JSON.stringify(row.sheet_snapshot || {})
    if (existing) {
      await run(
        `UPDATE aff_paid_evaluation SET
           bulan_1=$2, bulan_2=$3, gmv_bulan_1=$4, gmv_bulan_2=$5, total_content=$6, drive_sales=$7,
           total_gmv=$8, growth_gmv_pct=$9, gmv_stability_pct=$10, productive_rate_pct=$11, avg_gmv_per_content=$12,
           pass_gmv=$13, pass_productive=$14, pass_stability=$15, total_pass=$16, final_status=$17,
           benchmark_level=$18, notes=$19, sheet_snapshot=$20::jsonb
         WHERE id=$1`,
        [
          existing.id, row.bulan_1, row.bulan_2, row.gmv_bulan_1, row.gmv_bulan_2, row.total_content, row.drive_sales,
          computed.total_gmv, computed.growth_gmv_pct, computed.gmv_stability_pct, computed.productive_rate_pct, computed.avg_gmv_per_content,
          computed.pass_gmv, computed.pass_productive, computed.pass_stability, computed.total_pass, computed.final_status,
          computed.level, computed.notes, snap,
        ],
      )
    } else {
      await run(
        `INSERT INTO aff_paid_evaluation (
           creator_id, periode_label, bulan_1, bulan_2, gmv_bulan_1, gmv_bulan_2, total_content, drive_sales,
           total_gmv, growth_gmv_pct, gmv_stability_pct, productive_rate_pct, avg_gmv_per_content,
           pass_gmv, pass_productive, pass_stability, total_pass, final_status, benchmark_level, notes, sheet_snapshot, created_by, source
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21::jsonb,$22,$23)`,
        [
          creator.id, row.periode_label, row.bulan_1, row.bulan_2, row.gmv_bulan_1, row.gmv_bulan_2, row.total_content, row.drive_sales,
          computed.total_gmv, computed.growth_gmv_pct, computed.gmv_stability_pct, computed.productive_rate_pct, computed.avg_gmv_per_content,
          computed.pass_gmv, computed.pass_productive, computed.pass_stability, computed.total_pass, computed.final_status,
          computed.level, computed.notes, snap, ACTOR, row.source,
        ],
      )
    }
  }
  counts.paid_con = extracted.PAID_CON.rows.length

  for (const row of extracted.SPENDING.rows) {
    const creator = row.username ? await creatorOf(row.username, row) : null
    if (!(await bySource('aff_spending', row.source))) {
      await run(
        `INSERT INTO aff_spending (tanggal, bulan, kategori, keterangan, rek_tujuan, rek_tujuan_enc, nominal, konfirmasi, creator_id, created_by, source)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [
          row.tanggal, row.bulan, row.kategori, row.keterangan,
          row.rek_tujuan ? encryptSecret(row.rek_tujuan) : null,
          row.rek_tujuan ? encryptSecretBuf(row.rek_tujuan) : null,
          row.nominal, row.konfirmasi, creator?.id || null, ACTOR, row.source,
        ],
      )
    }
  }
  counts.spending = extracted.SPENDING.rows.length

  for (const row of [...extracted.MCN.rows, ...extracted.CLIPPER.rows]) {
    const existing = await one(
      `SELECT * FROM aff_partner WHERE tipe=$1 AND nama=$2 AND deleted_at IS NULL`,
      [row.tipe, row.nama],
    )
    const kontak = row.kontak ? encryptSecret(row.kontak) : null
    const pic = row.pic ? encryptSecret(row.pic) : null
    if (existing) {
      await run(
        `UPDATE aff_partner SET kontak=$2, pic=$3, progress=$4, platform=$5, notes=$6, kontak_enc=$7, pic_enc=$8,
           paid_barter=COALESCE($9, paid_barter), date_deal=COALESCE($10, date_deal), sku_text=COALESCE($11, sku_text),
           link=COALESCE($12, link), room_campaign=COALESCE($13, room_campaign), pricelist=COALESCE($14, pricelist)
         WHERE id=$1`,
        [
          existing.id, kontak, pic, row.progress || null, row.platform || null, row.notes || null,
          row.kontak ? encryptSecretBuf(row.kontak) : null, row.pic ? encryptSecretBuf(row.pic) : null,
          row.paid_barter || null, row.date_deal || null, row.sku_text || null, row.link || null, row.room_campaign || null, row.pricelist || null,
        ],
      )
    } else {
      await run(
        `INSERT INTO aff_partner (tipe, nama, kontak, pic, progress, platform, paid_barter, date_deal, sku_text, link, room_campaign, pricelist, notes, kontak_enc, pic_enc, created_by, source)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
        [
          row.tipe, row.nama, kontak, pic, row.progress || null, row.platform || null, row.paid_barter || null, row.date_deal || null,
          row.sku_text || null, row.link || null, row.room_campaign || null, row.pricelist || null, row.notes || null,
          row.kontak ? encryptSecretBuf(row.kontak) : null, row.pic ? encryptSecretBuf(row.pic) : null, ACTOR, row.source,
        ],
      )
    }
  }
  counts.partners = extracted.MCN.rows.length + extracted.CLIPPER.rows.length

  for (const row of extracted.FORMAT.templates) {
    if (!(await bySource('aff_template', row.source))) {
      await run(`INSERT INTO aff_template (konteks, teks, created_by, source) VALUES ($1,$2,$3,$4)`, [row.konteks, row.teks, ACTOR, row.source])
    }
  }
  for (const row of extracted.FORMAT.links) {
    if (!(await bySource('aff_resource_link', row.source))) {
      await run(`INSERT INTO aff_resource_link (judul, url, created_by, source) VALUES ($1,$2,$3,$4)`, [row.judul, row.url, ACTOR, row.source])
    }
  }
  for (const row of extracted.FORMAT.schedule) {
    if (!(await bySource('aff_schedule', row.source))) {
      await run(`INSERT INTO aff_schedule (hari, jam, aktivitas, created_by, source) VALUES ($1,$2,$3,$4,$5)`, [row.hari, row.jam, row.aktivitas, ACTOR, row.source])
    }
  }
  counts.format = {
    templates: extracted.FORMAT.templates.length,
    links: extracted.FORMAT.links.length,
    schedule: extracted.FORMAT.schedule.length,
  }

  await run(
    `INSERT INTO aff_audit_log (tabel, aksi, after, created_by) VALUES ('migrasi', 'apply', $1::jsonb, $2)`,
    [JSON.stringify(counts), ACTOR],
  )
  await pool.end()
  return counts
}
