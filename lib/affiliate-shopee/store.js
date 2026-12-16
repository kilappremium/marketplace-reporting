import { affMany, affOne, affQuery } from './db'
import { encryptFields, encryptSecret, revealFields, scrubAudit } from './crypto'
import { aov, cvr, growthPct, komisiPct, netProfitProduct, roiAffiliate } from './metrics'
import { normalizeUsername, normalizeVideoLink, todayWib, yesterdayWib } from './parse'

export async function audit({ table, rowId, action, before, after, user }) {
  await affQuery(
    `INSERT INTO aff_audit_log (tabel, row_id, aksi, before, after, created_by)
     VALUES ($1,$2,$3,$4::jsonb,$5::jsonb,$6)`,
    [
      table,
      rowId || null,
      action,
      before ? JSON.stringify(scrubAudit(before)) : null,
      after ? JSON.stringify(scrubAudit(after)) : null,
      user || null,
    ],
  )
}

export function publicRow(row, isAdmin) {
  return revealFields(row, { isAdmin })
}

export async function ensureCreator(username, { source, user, kontak, alamat } = {}) {
  const handle = normalizeUsername(username)
  if (!handle) {
    const err = new Error('Username kosong.')
    err.status = 400
    throw err
  }
  const existing = await affOne(
    `SELECT * FROM aff_creator WHERE username = $1 AND deleted_at IS NULL`,
    [handle],
  )
  if (existing) {
    if (kontak || alamat) {
      return affOne(
        `UPDATE aff_creator SET
           kontak = COALESCE($2, kontak),
           alamat = COALESCE($3, alamat)
         WHERE id = $1 RETURNING *`,
        [existing.id, kontak ? encryptSecret(kontak) : null, alamat ? encryptSecret(alamat) : null],
      )
    }
    return existing
  }
  const locked = encryptFields({ kontak, alamat })
  return affOne(
    `INSERT INTO aff_creator (username, kontak, alamat, source, created_by)
     VALUES ($1,$2,$3,$4,$5) RETURNING *`,
    [handle, locked.kontak, locked.alamat, source || 'form', user || null],
  )
}

export async function findBlacklist(username) {
  return affOne(
    `SELECT username, blacklist_alasan FROM aff_creator
     WHERE username = $1 AND is_blacklist = true AND deleted_at IS NULL`,
    [normalizeUsername(username)],
  )
}

export async function listDashboard({ from, to } = {}) {
  return affMany(
    `SELECT * FROM aff_daily_dashboard
     WHERE deleted_at IS NULL
       AND ($1::date IS NULL OR tanggal >= $1)
       AND ($2::date IS NULL OR tanggal <= $2)
     ORDER BY tanggal DESC`,
    [from || null, to || null],
  )
}

export async function upsertDashboard(row, { user, source } = {}) {
  const tanggal = row.tanggal
  if (!tanggal) {
    const err = new Error('Tanggal wajib.')
    err.status = 400
    throw err
  }
  const today = todayWib()
  if (tanggal > today) {
    const err = new Error('Tanggal tidak boleh di masa depan.')
    err.status = 400
    throw err
  }
  const existing = await affOne(
    `SELECT * FROM aff_daily_dashboard WHERE tanggal = $1 AND deleted_at IS NULL`,
    [tanggal],
  )
  const saved = existing
    ? await affOne(
      `UPDATE aff_daily_dashboard SET
         gmv = $2, pesanan = $3, produk_terjual = $4, klik = $5, komisi = $6,
         pembeli_baru = $7, total_pembeli = $8, affiliate_aktif = $9, catatan = $10
       WHERE id = $1 RETURNING *`,
      [existing.id, row.gmv || 0, row.pesanan || 0, row.produk_terjual || 0, row.klik || 0, row.komisi || 0, row.pembeli_baru ?? null, row.total_pembeli ?? null, row.affiliate_aktif ?? null, row.catatan || null],
    )
    : await affOne(
      `INSERT INTO aff_daily_dashboard
        (tanggal, gmv, pesanan, produk_terjual, klik, komisi, pembeli_baru, total_pembeli, affiliate_aktif, catatan, created_by, source)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
      [tanggal, row.gmv || 0, row.pesanan || 0, row.produk_terjual || 0, row.klik || 0, row.komisi || 0, row.pembeli_baru ?? null, row.total_pembeli ?? null, row.affiliate_aktif ?? null, row.catatan || null, user || null, source || 'form'],
    )
  await audit({
    table: 'aff_daily_dashboard',
    rowId: saved.id,
    action: existing ? 'update' : 'insert',
    before: existing,
    after: saved,
    user,
  })
  return { row: saved, overwritten: Boolean(existing) }
}

export async function listProducts() {
  return affMany(
    `SELECT * FROM aff_product WHERE deleted_at IS NULL ORDER BY nama_produk`,
  )
}

export async function upsertProduct(row, { user, source } = {}) {
  const nama = String(row.nama_produk || '').trim()
  if (!nama) {
    const err = new Error('Nama produk wajib.')
    err.status = 400
    throw err
  }
  if (row.id) {
    return affOne(
      `UPDATE aff_product SET
         item_id = COALESCE($2, item_id),
         sku = COALESCE($3, sku),
         nama_produk = $4,
         gross_margin_pct = $5,
         hpp = $6,
         aktif = COALESCE($7, aktif)
       WHERE id = $1 AND deleted_at IS NULL
       RETURNING *`,
      [row.id, row.item_id || null, row.sku || null, nama, row.gross_margin_pct ?? null, row.hpp ?? null, row.aktif],
    )
  }
  const existing = row.sku
    ? await affOne(`SELECT * FROM aff_product WHERE sku = $1 AND deleted_at IS NULL`, [row.sku])
    : await affOne(`SELECT * FROM aff_product WHERE lower(nama_produk) = lower($1) AND deleted_at IS NULL`, [nama])
  if (existing) {
    return affOne(
      `UPDATE aff_product SET nama_produk = $2, item_id = COALESCE($3, item_id)
       WHERE id = $1 RETURNING *`,
      [existing.id, nama, row.item_id || null],
    )
  }
  return affOne(
    `INSERT INTO aff_product (item_id, sku, nama_produk, gross_margin_pct, hpp, created_by, source)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [row.item_id || null, row.sku || null, nama, row.gross_margin_pct ?? null, row.hpp ?? null, user || null, source || 'form'],
  )
}

export async function upsertProductPerf(row, { user, source } = {}) {
  const product = await upsertProduct({
    sku: row.sku,
    nama_produk: row.nama_produk || row.sku,
  }, { user, source })
  const existing = await affOne(
    `SELECT * FROM aff_product_perf WHERE tanggal = $1 AND product_id = $2 AND deleted_at IS NULL`,
    [row.tanggal, product.id],
  )
  const saved = existing
    ? await affOne(
      `UPDATE aff_product_perf SET gmv = $2, pesanan = $3, produk_terjual = $4, klik = $5, komisi = $6
       WHERE id = $1 RETURNING *`,
      [existing.id, row.gmv || 0, row.pesanan || 0, row.produk_terjual || 0, row.klik || 0, row.komisi || 0],
    )
    : await affOne(
      `INSERT INTO aff_product_perf
        (tanggal, product_id, gmv, pesanan, produk_terjual, klik, komisi, created_by, source)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [row.tanggal, product.id, row.gmv || 0, row.pesanan || 0, row.produk_terjual || 0, row.klik || 0, row.komisi || 0, user || null, source || 'form'],
    )
  return { row: { ...saved, product }, overwritten: Boolean(existing), missingMargin: product.gross_margin_pct == null }
}

export async function listProductPerf({ from, to } = {}) {
  return affMany(
    `SELECT p.*, pr.nama_produk, pr.sku, pr.gross_margin_pct
     FROM aff_product_perf p
     JOIN aff_product pr ON pr.id = p.product_id
     WHERE p.deleted_at IS NULL
       AND ($1::date IS NULL OR p.tanggal >= $1)
       AND ($2::date IS NULL OR p.tanggal <= $2)
     ORDER BY p.tanggal DESC, pr.nama_produk`,
    [from || null, to || null],
  )
}

export async function upsertVideoPerf(row, { user, source } = {}) {
  const link = normalizeVideoLink(row.link || row.link_video)
  if (!link) {
    const err = new Error('Link video wajib.')
    err.status = 400
    throw err
  }
  const creator = row.username ? await ensureCreator(row.username, { user, source }) : null
  let product = null
  if (row.nama_produk || row.sku) {
    product = await upsertProduct({ sku: row.sku, nama_produk: row.nama_produk || row.sku }, { user, source })
  }
  let video = await affOne(`SELECT * FROM aff_video WHERE link_video = $1 AND deleted_at IS NULL`, [link])
  if (!video) {
    video = await affOne(
      `INSERT INTO aff_video (link_video, creator_id, platform, product_id, tanggal_upload, created_by, source)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [link, creator?.id || null, row.platform || 'shopee_video', product?.id || null, row.tanggal || null, user || null, source || 'form'],
    )
  } else {
    video = await affOne(
      `UPDATE aff_video SET
         creator_id = COALESCE($2, creator_id),
         platform = COALESCE($3, platform),
         product_id = COALESCE($4, product_id)
       WHERE id = $1 RETURNING *`,
      [video.id, creator?.id || null, row.platform || null, product?.id || null],
    )
  }
  const existing = await affOne(
    `SELECT * FROM aff_video_perf
     WHERE video_id = $1 AND periode_type = 'day' AND periode_start = $2 AND deleted_at IS NULL`,
    [video.id, row.tanggal],
  )
  const saved = existing
    ? await affOne(
      `UPDATE aff_video_perf SET view = $2, gmv = $3, pesanan = $4, komisi = $5
       WHERE id = $1 RETURNING *`,
      [existing.id, row.view ?? null, row.gmv || 0, row.pesanan || 0, row.komisi || 0],
    )
    : await affOne(
      `INSERT INTO aff_video_perf
        (periode_type, periode_start, video_id, view, gmv, pesanan, komisi, status_snapshot, created_by, source)
       VALUES ('day',$1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [row.tanggal, video.id, row.view ?? null, row.gmv || 0, row.pesanan || 0, row.komisi || 0, video.status_video || null, user || null, source || 'form'],
    )
  return { row: { ...saved, video, creator }, overwritten: Boolean(existing) }
}

export async function listVideoPerf({ from, to, status } = {}) {
  const filter = status === 'baru' || status === 'lama'
    ? `AND COALESCE(p.status_snapshot, v.status_video) = $3`
    : status === 'none'
      ? `AND COALESCE(p.status_snapshot, v.status_video) IS NULL`
      : ''
  const params = [from || null, to || null]
  if (filter.includes('$3')) params.push(status)
  return affMany(
    `SELECT p.*, v.link_video, v.platform, v.status_video, c.username, pr.nama_produk
     FROM aff_video_perf p
     JOIN aff_video v ON v.id = p.video_id
     LEFT JOIN aff_creator c ON c.id = v.creator_id
     LEFT JOIN aff_product pr ON pr.id = v.product_id
     WHERE p.deleted_at IS NULL AND p.periode_type = 'day'
       AND ($1::date IS NULL OR p.periode_start >= $1)
       AND ($2::date IS NULL OR p.periode_start <= $2)
       ${filter}
     ORDER BY p.periode_start DESC`,
    params,
  )
}

export async function setVideoStatus({ videoId, status, user }) {
  if (!['baru', 'lama'].includes(status)) {
    const err = new Error('Status video harus baru atau lama.')
    err.status = 400
    throw err
  }
  return affOne(
    `UPDATE aff_video
     SET status_video = $2, status_set_by = $3, status_set_at = now()
     WHERE id = $1 AND deleted_at IS NULL
     RETURNING *`,
    [videoId, status, user || null],
  )
}

export async function applyVideoStatusRange({ videoId, status, from, to, user }) {
  await setVideoStatus({ videoId, status, user })
  await affQuery(
    `UPDATE aff_video_perf
     SET status_snapshot = $2
     WHERE video_id = $1 AND periode_type = 'day'
       AND periode_start >= $3 AND periode_start <= $4
       AND deleted_at IS NULL`,
    [videoId, status, from, to],
  )
}

export async function missingDashboardDates(monthStart) {
  const start = monthStart || `${yesterdayWib().slice(0, 7)}-01`
  const rows = await affMany(
    `SELECT tanggal::text AS tanggal FROM aff_daily_dashboard
     WHERE deleted_at IS NULL AND tanggal >= $1::date
       AND tanggal < ($1::date + interval '1 month')`,
    [start],
  )
  const filled = new Set(rows.map((row) => row.tanggal.slice(0, 10)))
  const [y, m] = start.split('-').map(Number)
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate()
  const today = yesterdayWib()
  const missing = []
  for (let day = 1; day <= days; day += 1) {
    const date = `${start.slice(0, 8)}${String(day).padStart(2, '0')}`
    if (date > today) break
    if (!filled.has(date)) missing.push(date)
  }
  return missing
}

export async function overview({ from, to, prevFrom, prevTo }) {
  const current = await affOne(
    `SELECT
       COALESCE(SUM(gmv),0)::float AS gmv,
       COALESCE(SUM(pesanan),0)::int AS pesanan,
       COALESCE(SUM(komisi),0)::float AS komisi,
       COALESCE(SUM(klik),0)::int AS klik,
       COALESCE(MAX(affiliate_aktif),0)::int AS affiliate_aktif
     FROM aff_daily_dashboard
     WHERE deleted_at IS NULL AND tanggal >= $1 AND tanggal <= $2`,
    [from, to],
  )
  const previous = prevFrom
    ? await affOne(
      `SELECT
         COALESCE(SUM(gmv),0)::float AS gmv,
         COALESCE(SUM(pesanan),0)::int AS pesanan,
         COALESCE(SUM(komisi),0)::float AS komisi,
         COALESCE(SUM(klik),0)::int AS klik
       FROM aff_daily_dashboard
       WHERE deleted_at IS NULL AND tanggal >= $1 AND tanggal <= $2`,
      [prevFrom, prevTo],
    )
    : { gmv: 0, pesanan: 0, komisi: 0, klik: 0 }

  const productRows = await listProductPerf({ from, to })
  let net = 0
  let coveredGmv = 0
  let productGmv = 0
  for (const row of productRows) {
    productGmv += Number(row.gmv) || 0
    const profit = netProfitProduct(row.gmv, row.gross_margin_pct, row.komisi)
    if (profit != null) {
      net += profit
      coveredGmv += Number(row.gmv) || 0
    }
  }
  const spending = await affOne(
    `SELECT COALESCE(SUM(nominal),0)::float AS total
     FROM aff_spending
     WHERE deleted_at IS NULL AND tanggal >= $1 AND tanggal <= $2`,
    [from, to],
  )
  const netTotal = productRows.length ? net - Number(spending?.total || 0) : null
  const videoShare = await affMany(
    `SELECT COALESCE(status_snapshot, 'none') AS status, COALESCE(SUM(gmv),0)::float AS gmv, COUNT(*)::int AS n
     FROM aff_video_perf
     WHERE deleted_at IS NULL AND periode_type = 'day' AND periode_start >= $1 AND periode_start <= $2
     GROUP BY 1`,
    [from, to],
  )
  const funnel = await affOne(
    `SELECT
       COUNT(*) FILTER (WHERE status = 'reach')::int AS reach,
       COUNT(*) FILTER (WHERE status = 'dealing')::int AS dealing
     FROM aff_reach_out
     WHERE deleted_at IS NULL AND tanggal >= $1 AND tanggal <= $2`,
    [from, to],
  )
  const posted = await affOne(
    `SELECT COUNT(*)::int AS n FROM aff_post
     WHERE deleted_at IS NULL AND done_post = true AND tanggal_post >= $1 AND tanggal_post <= $2`,
    [from, to],
  )
  const videoSales = await affOne(
    `SELECT COUNT(DISTINCT video_id)::int AS n FROM aff_video_perf
     WHERE deleted_at IS NULL AND periode_type = 'day'
       AND periode_start >= $1 AND periode_start <= $2 AND gmv > 0`,
    [from, to],
  )
  const missing = await missingDashboardDates(from.slice(0, 8) + '01')
  const recon = Number(current.gmv) && productGmv
    ? Math.abs(productGmv - Number(current.gmv)) / Number(current.gmv)
    : null

  return {
    from,
    to,
    kpi: {
      gmv: Number(current.gmv),
      pesanan: Number(current.pesanan),
      komisi: Number(current.komisi),
      klik: Number(current.klik),
      affiliate_aktif: Number(current.affiliate_aktif),
      aov: aov(current.gmv, current.pesanan),
      cvr: cvr(current.pesanan, current.klik),
      roi: roiAffiliate(current.gmv, current.komisi),
      komisi_pct: komisiPct(current.komisi, current.gmv),
      net_profit: netTotal,
      margin_coverage: productGmv ? coveredGmv / productGmv : null,
    },
    growth: {
      gmv: growthPct(current.gmv, previous.gmv),
      pesanan: growthPct(current.pesanan, previous.pesanan),
      komisi: growthPct(current.komisi, previous.komisi),
      klik: growthPct(current.klik, previous.klik),
    },
    video: videoShare,
    funnel: {
      reach: funnel?.reach || 0,
      dealing: funnel?.dealing || 0,
      posted: posted?.n || 0,
      video_sales: videoSales?.n || 0,
    },
    integrity: {
      missing_dashboard: missing.filter((date) => date >= from && date <= to),
      recon_pct: recon,
    },
  }
}

export async function growthSeries({ grain, from, to }) {
  const trunc = grain === 'month' ? 'month' : 'week'
  return affMany(
    `SELECT date_trunc('${trunc}', tanggal)::date AS periode,
            SUM(gmv)::float AS gmv,
            SUM(pesanan)::int AS pesanan,
            SUM(komisi)::float AS komisi,
            SUM(klik)::int AS klik
     FROM aff_daily_dashboard
     WHERE deleted_at IS NULL AND tanggal >= $1 AND tanggal <= $2
     GROUP BY 1
     ORDER BY 1`,
    [from, to],
  )
}

export async function addReachOut({ tanggal, username, kategori, program, kontak, alamat, user, source }) {
  const creator = await ensureCreator(username, { user, source, kontak, alamat })
  const blocked = await findBlacklist(creator.username)
  const existing = await affOne(
    `SELECT * FROM aff_reach_out
     WHERE tanggal = $1 AND creator_id = $2 AND COALESCE(program,'') = COALESCE($3,'') AND deleted_at IS NULL`,
    [tanggal, creator.id, program || null],
  )
  const saved = existing
    ? await affOne(
      `UPDATE aff_reach_out SET kategori = $2 WHERE id = $1 RETURNING *`,
      [existing.id, kategori || existing.kategori],
    )
    : await affOne(
      `INSERT INTO aff_reach_out (tanggal, creator_id, kategori, program, created_by, source)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [tanggal, creator.id, kategori || null, program || null, user || null, source || 'form'],
    )
  return { row: { ...saved, username: creator.username }, blacklist: blocked }
}

export async function listReachOut({ from, to, isAdmin } = {}) {
  const rows = await affMany(
    `SELECT r.*, c.username, c.is_blacklist, c.kontak, c.alamat
     FROM aff_reach_out r
     JOIN aff_creator c ON c.id = r.creator_id
     WHERE r.deleted_at IS NULL
       AND ($1::date IS NULL OR r.tanggal >= $1)
       AND ($2::date IS NULL OR r.tanggal <= $2)
     ORDER BY r.tanggal DESC`,
    [from || null, to || null],
  )
  return rows.map((row) => publicRow(row, isAdmin))
}

export async function setReachStatus({ id, status }) {
  if (!['reach', 'dealing', 'no_reply', 'rejected'].includes(status)) {
    const err = new Error('Status reach tidak valid.')
    err.status = 400
    throw err
  }
  return affOne(
    `UPDATE aff_reach_out SET status = $2 WHERE id = $1 AND deleted_at IS NULL RETURNING *`,
    [id, status],
  )
}

export async function summaryForAi({ from, to }) {
  const data = await overview({ from, to })
  return {
    period: { from, to },
    kpi: data.kpi,
    growth: data.growth,
    video: data.video,
    funnel: data.funnel,
    integrity: data.integrity,
  }
}

export async function listCreators({ isAdmin } = {}) {
  const rows = await affMany(
    `SELECT * FROM aff_creator WHERE deleted_at IS NULL ORDER BY username`,
  )
  return rows.map((row) => publicRow(row, isAdmin))
}

export async function upsertPartner(row, { user, source, isAdmin } = {}) {
  const locked = encryptFields(row)
  const existing = await affOne(
    `SELECT * FROM aff_partner WHERE tipe = $1 AND nama = $2 AND deleted_at IS NULL`,
    [row.tipe, row.nama],
  )
  const saved = existing
    ? await affOne(
      `UPDATE aff_partner SET kontak = COALESCE($2, kontak), pic = COALESCE($3, pic), progress = COALESCE($4, progress),
         platform = COALESCE($5, platform), notes = COALESCE($6, notes)
       WHERE id = $1 RETURNING *`,
      [existing.id, locked.kontak, row.pic || null, row.progress || null, row.platform || null, row.notes || null],
    )
    : await affOne(
      `INSERT INTO aff_partner (tipe, nama, kontak, pic, progress, platform, notes, created_by, source)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [row.tipe, row.nama, locked.kontak, row.pic || null, row.progress || null, row.platform || null, row.notes || null, user || null, source || 'form'],
    )
  return publicRow(saved, isAdmin)
}

export async function upsertPaidDeal(row, { user, source, isAdmin } = {}) {
  const locked = encryptFields(row)
  const saved = row.id
    ? await affOne(
      `UPDATE aff_paid_deal SET
         status = COALESCE($2, status), sow = COALESCE($3, sow), rate = COALESCE($4, rate),
         payment_info = COALESCE($5, payment_info), shipping_info = COALESCE($6, shipping_info)
       WHERE id = $1 RETURNING *`,
      [row.id, row.status || null, row.sow || null, row.rate ?? null, locked.payment_info, locked.shipping_info],
    )
    : await affOne(
      `INSERT INTO aff_paid_deal (creator_id, jenis, status, sow, rate, payment_info, shipping_info, created_by, source)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [row.creator_id, row.jenis, row.status || null, row.sow || null, row.rate ?? null, locked.payment_info, locked.shipping_info, user || null, source || 'form'],
    )
  return publicRow(saved, isAdmin)
}

export async function upsertSpending(row, { user, source, isAdmin } = {}) {
  const locked = encryptFields(row)
  const saved = await affOne(
    `INSERT INTO aff_spending (tanggal, bulan, kategori, keterangan, rek_tujuan, nominal, konfirmasi, creator_id, paid_deal_id, created_by, source)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
    [row.tanggal, row.bulan, row.kategori || null, row.keterangan || null, locked.rek_tujuan, row.nominal, Boolean(row.konfirmasi), row.creator_id || null, row.paid_deal_id || null, user || null, source || 'form'],
  )
  return publicRow(saved, isAdmin)
}
