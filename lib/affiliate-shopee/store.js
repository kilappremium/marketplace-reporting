import { affMany, affOne, affQuery } from './db'
import {
  encryptFields,
  encryptSecret,
  encryptSecretBuf,
  last4Digits,
  revealFields,
  scrubAudit,
} from './crypto'
import {
  aov,
  biayaAffiliateTotal,
  cvr,
  DEFAULT_PAID_SETTINGS,
  evaluatePaid,
  growthPct,
  komisiPct,
  netProfitAffiliate,
  netProfitProduct,
  roiAffiliate,
} from './metrics'
import { normalizeContact, normalizePlatform, normalizeUsername, normalizeVideoLink, splitProducts, todayWib, yesterdayWib } from './parse'
import { addDays, eachDate, startOfMonth, startOfWeekMonday } from './period'
import { fetchShopApiDaily, syncApiDaily } from './shop-api'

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

export async function ensureCreator(username, { source, user, kontak, alamat } = {}) {
  const handle = normalizeUsername(username)
  if (!handle) {
    const err = new Error('Username kosong.')
    err.status = 400
    throw err
  }
  const viaAlias = await affOne(
    `SELECT c.* FROM aff_creator c
     JOIN aff_creator_alias a ON a.creator_id = c.id AND a.deleted_at IS NULL
     WHERE a.alias = $1 AND c.deleted_at IS NULL`,
    [handle],
  )
  const existing = viaAlias || await affOne(
    `SELECT * FROM aff_creator WHERE username = $1 AND deleted_at IS NULL`,
    [handle],
  )
  if (existing) {
    if (kontak || alamat) {
      const locked = lockContact(kontak, alamat)
      return affOne(
        `UPDATE aff_creator SET
           kontak = COALESCE($2, kontak),
           alamat = COALESCE($3, alamat),
           kontak_enc = COALESCE($4, kontak_enc),
           alamat_enc = COALESCE($5, alamat_enc),
           kontak_last4 = COALESCE($6, kontak_last4)
         WHERE id = $1 RETURNING *`,
        [existing.id, locked.kontak, locked.alamat, locked.kontak_enc, locked.alamat_enc, locked.kontak_last4],
      )
    }
    return existing
  }
  const locked = lockContact(kontak, alamat)
  return affOne(
    `INSERT INTO aff_creator (username, kontak, alamat, kontak_enc, alamat_enc, kontak_last4, source, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
    [handle, locked.kontak, locked.alamat, locked.kontak_enc, locked.alamat_enc, locked.kontak_last4, source || 'form', user || null],
  )
}

export async function addCreatorAlias(creatorId, alias, { user, source } = {}) {
  const handle = normalizeUsername(alias)
  if (!handle) return null
  const existing = await affOne(
    `SELECT * FROM aff_creator_alias WHERE alias = $1 AND deleted_at IS NULL`,
    [handle],
  )
  if (existing) return existing
  return affOne(
    `INSERT INTO aff_creator_alias (creator_id, alias, created_by, source)
     VALUES ($1,$2,$3,$4) RETURNING *`,
    [creatorId, handle, user || null, source || 'form'],
  )
}

export async function findBlacklist(username) {
  return affOne(
    `SELECT username, blacklist_alasan FROM aff_creator
     WHERE username = $1 AND is_blacklist = true AND deleted_at IS NULL`,
    [normalizeUsername(username)],
  )
}

export async function listDashboard({ from, to, periodeType } = {}) {
  return affMany(
    `SELECT s.*, s.periode_start::text AS tanggal, c.username, v.link_video,
            COALESCE(v.platform, s.platform) AS video_platform,
            (
              SELECT string_agg(p.nama_produk, ', ' ORDER BY p.nama_produk)
              FROM aff_social_perf_product sp
              JOIN aff_product p ON p.id = sp.product_id
              WHERE sp.perf_id = s.id
            ) AS nama_produk
     FROM aff_social_perf s
     LEFT JOIN aff_creator c ON c.id = s.creator_id
     LEFT JOIN aff_video v ON v.id = s.video_id
     WHERE s.deleted_at IS NULL
       AND ($1::date IS NULL OR s.periode_start >= $1)
       AND ($2::date IS NULL OR s.periode_start <= $2)
       AND ($3::text IS NULL OR s.periode_type = $3)
     ORDER BY s.periode_start DESC, s.id DESC`,
    [from || null, to || null, periodeType || null],
  )
}

export async function upsertDashboard(row, { user, source } = {}) {
  const tanggal = row.tanggal || row.periode_start
  const platform = normalizePlatform(row.platform)
  const link = normalizeVideoLink(row.link || row.link_video)
  if (!tanggal) {
    const err = new Error('Tanggal wajib.')
    err.status = 400
    throw err
  }
  if (tanggal > todayWib()) {
    const err = new Error('Tanggal tidak boleh di masa depan.')
    err.status = 400
    throw err
  }
  if (!platform) {
    const err = new Error('Platform wajib.')
    err.status = 400
    throw err
  }
  if (!link) {
    const err = new Error('Link konten wajib.')
    err.status = 400
    throw err
  }
  const creator = row.username ? await ensureCreator(row.username, { user, source }) : null
  const blocked = creator ? await findBlacklist(creator.username) : null
  let video = await affOne(`SELECT * FROM aff_video WHERE link_video = $1 AND deleted_at IS NULL`, [link])
  if (!video) {
    video = await affOne(
      `INSERT INTO aff_video (link_video, creator_id, platform, tanggal_post, created_by, source)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [link, creator?.id || null, platform, tanggal, user || null, source || 'form'],
    )
  } else {
    video = await affOne(
      `UPDATE aff_video SET
         creator_id = COALESCE($2, creator_id),
         platform = COALESCE($3, platform)
       WHERE id = $1 RETURNING *`,
      [video.id, creator?.id || null, platform],
    )
  }
  const products = row.products?.length ? row.products : splitProducts(row.nama_produk)
  for (const name of products) {
    const product = await upsertProduct({ nama_produk: name }, { user, source })
    await affQuery(
      `INSERT INTO aff_video_product (video_id, product_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`,
      [video.id, product.id],
    )
  }
  const periodeType = row.periode_type === 'month' ? 'month' : 'day'
  const existing = await affOne(
    `SELECT * FROM aff_social_perf
     WHERE video_id = $1 AND periode_type = $2 AND periode_start = $3 AND deleted_at IS NULL`,
    [video.id, periodeType, tanggal],
  )
  const saved = existing
    ? await affOne(
      `UPDATE aff_social_perf
       SET platform = $2, creator_id = COALESCE($3, creator_id), view = $4, gmv = $5, terjual = $6, catatan = $7
       WHERE id = $1 RETURNING *`,
      [existing.id, platform, creator?.id || null, row.view ?? null, row.gmv || 0, row.terjual || 0, row.catatan || null],
    )
    : await affOne(
      `INSERT INTO aff_social_perf
        (periode_type, periode_start, platform, creator_id, video_id, view, gmv, terjual, catatan, created_by, source)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
      [periodeType, tanggal, platform, creator?.id || null, video.id, row.view ?? null, row.gmv || 0, row.terjual || 0, row.catatan || null, user || null, source || 'form'],
    )
  await affQuery(`DELETE FROM aff_social_perf_product WHERE perf_id = $1`, [saved.id])
  for (const name of products) {
    const product = await upsertProduct({ nama_produk: name }, { user, source })
    await affQuery(
      `INSERT INTO aff_social_perf_product (perf_id, product_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`,
      [saved.id, product.id],
    )
  }
  await audit({
    table: 'aff_social_perf',
    rowId: saved.id,
    action: existing ? 'update' : 'insert',
    before: existing,
    after: saved,
    user,
  })
  return {
    row: { ...saved, tanggal, username: creator?.username, link_video: link, nama_produk: products.join(', ') },
    overwritten: Boolean(existing),
    blacklist: blocked || null,
  }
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
  const terjual = Number(row.terjual ?? row.produk_terjual) || 0
  const existing = await affOne(
    `SELECT * FROM aff_product_perf WHERE tanggal = $1 AND product_id = $2 AND deleted_at IS NULL`,
    [row.tanggal, product.id],
  )
  const saved = existing
    ? await affOne(
      `UPDATE aff_product_perf SET gmv = $2, pesanan = $3, produk_terjual = $4, klik = $5, komisi = $6
       WHERE id = $1 RETURNING *`,
      [existing.id, row.gmv || 0, row.pesanan || 0, terjual, row.klik || 0, row.komisi || 0],
    )
    : await affOne(
      `INSERT INTO aff_product_perf
        (tanggal, product_id, gmv, pesanan, produk_terjual, klik, komisi, created_by, source)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [row.tanggal, product.id, row.gmv || 0, row.pesanan || 0, terjual, row.klik || 0, row.komisi || 0, user || null, source || 'form'],
    )
  return { row: { ...saved, product, terjual }, overwritten: Boolean(existing), missingMargin: product.gross_margin_pct == null }
}

export async function listProductPerf({ from, to } = {}) {
  return affMany(
    `SELECT p.*, p.produk_terjual AS terjual, pr.nama_produk, pr.sku, pr.gross_margin_pct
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
      `UPDATE aff_video_perf SET view = $2, gmv = $3, pesanan = $4, komisi = $5, terjual = $6, produk_terjual = $6
       WHERE id = $1 RETURNING *`,
      [existing.id, row.view ?? null, row.gmv || 0, row.pesanan || 0, row.komisi || 0, row.terjual || row.produk_terjual || 0],
    )
    : await affOne(
      `INSERT INTO aff_video_perf
        (periode_type, periode_start, video_id, view, gmv, pesanan, komisi, terjual, produk_terjual, status_snapshot, created_by, source)
       VALUES ('day',$1,$2,$3,$4,$5,$6,$7,$7,$8,$9,$10) RETURNING *`,
      [row.tanggal, video.id, row.view ?? null, row.gmv || 0, row.pesanan || 0, row.komisi || 0, row.terjual || row.produk_terjual || 0, video.status_video || null, user || null, source || 'form'],
    )
  return { row: { ...saved, video, creator }, overwritten: Boolean(existing) }
}

export async function listVideos({ status } = {}) {
  const filter = status === 'baru' || status === 'lama'
    ? `AND v.status_video = $1`
    : status === 'none'
      ? `AND v.status_video IS NULL`
      : ''
  const params = filter.includes('$1') ? [status] : []
  return affMany(
    `SELECT v.*, c.username
     FROM aff_video v
     LEFT JOIN aff_creator c ON c.id = v.creator_id
     WHERE v.deleted_at IS NULL ${filter}
     ORDER BY v.updated_at DESC NULLS LAST, v.id DESC`,
    params,
  )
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

export async function countVideoPerf({ from, to } = {}) {
  const rows = await affMany(
    `SELECT COALESCE(p.status_snapshot, v.status_video, 'none') AS status, COUNT(*)::int AS n
     FROM aff_video_perf p
     JOIN aff_video v ON v.id = p.video_id
     WHERE p.deleted_at IS NULL AND p.periode_type = 'day'
       AND ($1::date IS NULL OR p.periode_start >= $1)
       AND ($2::date IS NULL OR p.periode_start <= $2)
     GROUP BY 1`,
    [from || null, to || null],
  )
  const counts = { baru: 0, lama: 0, none: 0 }
  for (const row of rows) {
    const key = row.status === 'baru' || row.status === 'lama' ? row.status : 'none'
    counts[key] += Number(row.n) || 0
  }
  return counts
}

export async function setVideoPerfSnapshot(id, status) {
  if (!['baru', 'lama'].includes(status)) {
    const err = new Error('Status video harus baru atau lama.')
    err.status = 400
    throw err
  }
  return affOne(
    `UPDATE aff_video_perf
     SET status_snapshot = $2
     WHERE id = $1 AND deleted_at IS NULL
     RETURNING *`,
    [id, status],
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

async function completenessCard({ label, href, lastSql, filledSql, params = [] }) {
  const today = yesterdayWib()
  const weekFrom = startOfWeekMonday(today)
  const last = await affOne(lastSql)
  const filled = await affMany(filledSql, [weekFrom, today, ...params])
  const set = new Set(filled.map((row) => String(row.d).slice(0, 10)))
  let empty = 0
  for (let date = weekFrom; date <= today; date = addDays(date, 1)) {
    if (!set.has(date)) empty += 1
  }
  return { label, href, last: last?.last ? String(last.last).slice(0, 10) : null, empty_this_week: empty }
}

export async function trackerCompleteness() {
  const [dashboard, produk, video] = await Promise.all([
    completenessCard({
      label: 'Dashboard',
      href: '/affiliate-shopee/dashboard',
      lastSql: `SELECT MAX(periode_start)::text AS last FROM aff_social_perf WHERE deleted_at IS NULL AND periode_type = 'day'`,
      filledSql: `SELECT DISTINCT periode_start::text AS d FROM aff_social_perf
                  WHERE deleted_at IS NULL AND periode_type = 'day' AND periode_start >= $1 AND periode_start <= $2`,
    }),
    completenessCard({
      label: 'Produk',
      href: '/affiliate-shopee/produk',
      lastSql: `SELECT MAX(tanggal)::text AS last FROM aff_product_perf WHERE deleted_at IS NULL`,
      filledSql: `SELECT DISTINCT tanggal::text AS d FROM aff_product_perf
                  WHERE deleted_at IS NULL AND tanggal >= $1 AND tanggal <= $2`,
    }),
    completenessCard({
      label: 'Video',
      href: '/affiliate-shopee/video-baru',
      lastSql: `SELECT MAX(periode_start)::text AS last FROM aff_video_perf WHERE deleted_at IS NULL AND periode_type = 'day'`,
      filledSql: `SELECT DISTINCT periode_start::text AS d FROM aff_video_perf
                  WHERE deleted_at IS NULL AND periode_type = 'day' AND periode_start >= $1 AND periode_start <= $2`,
    }),
  ])
  const unclassified = await affOne(
    `SELECT COUNT(*)::int AS n FROM aff_video WHERE deleted_at IS NULL AND status_video IS NULL`,
  )
  return { dashboard, produk, video, unclassified: unclassified?.n || 0 }
}

export async function missingDashboardDates() {
  return []
}

function includeMonthRows(from) {
  return String(from).slice(8, 10) === '01'
}

const SOCIAL_WHERE = `
  deleted_at IS NULL AND (
    (periode_type = 'day' AND periode_start >= $1 AND periode_start <= $2)
    OR ($3::boolean AND periode_type = 'month' AND periode_start >= date_trunc('month', $1::date) AND periode_start <= $2)
  )`

export async function overview({ from, to, prevFrom, prevTo }) {
  try {
    await syncApiDaily(prevFrom || from, to)
  } catch {
    // shortcut: Overview tetap tampil dari cache aff_api_daily kalau sync API gagal.
  }
  const monthMode = includeMonthRows(from)
  const current = await affOne(
    `SELECT
       COALESCE(SUM(gmv),0)::float AS gmv,
       COALESCE(SUM(pesanan),0)::int AS pesanan,
       COALESCE(SUM(komisi),0)::float AS komisi,
       COALESCE(SUM(klik),0)::int AS klik,
       COALESCE(MAX(affiliate_aktif),0)::int AS affiliate_aktif
     FROM aff_api_daily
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
       FROM aff_api_daily
       WHERE deleted_at IS NULL AND tanggal >= $1 AND tanggal <= $2`,
      [prevFrom, prevTo],
    )
    : { gmv: 0, pesanan: 0, komisi: 0, klik: 0 }
  const social = await affOne(
    `SELECT COALESCE(SUM(gmv),0)::float AS gmv, COALESCE(SUM(view),0)::float AS view, COALESCE(SUM(terjual),0)::int AS terjual, COUNT(*)::int AS n
     FROM aff_social_perf WHERE ${SOCIAL_WHERE}`,
    [from, to, monthMode],
  )
  const socialPrev = prevFrom
    ? await affOne(
      `SELECT COALESCE(SUM(gmv),0)::float AS gmv, COALESCE(SUM(view),0)::float AS view, COALESCE(SUM(terjual),0)::int AS terjual
       FROM aff_social_perf WHERE ${SOCIAL_WHERE}`,
      [prevFrom, prevTo, includeMonthRows(prevFrom)],
    )
    : { gmv: 0, view: 0, terjual: 0 }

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
    `SELECT COALESCE(SUM(nominal),0)::float AS total,
            COALESCE(SUM(nominal) FILTER (WHERE kategori ILIKE '%partnership%' OR kategori ILIKE '%paid%' OR kategori ILIKE '%fee%'),0)::float AS fee,
            COALESCE(SUM(nominal) FILTER (WHERE kategori ILIKE '%campaign%' OR kategori ILIKE '%clipper%'),0)::float AS campaign
     FROM aff_spending
     WHERE deleted_at IS NULL AND tanggal >= $1 AND tanggal <= $2`,
    [from, to],
  )
  const sampleCost = await affOne(
    `SELECT COALESCE(SUM(COALESCE(hpp, harga, 0)),0)::float AS hpp,
            COALESCE(SUM(COALESCE(ongkir, biaya_lain, 0)),0)::float AS ongkir
     FROM aff_sample_order
     WHERE deleted_at IS NULL AND tanggal >= $1 AND tanggal <= $2`,
    [from, to],
  )
  const biaya = biayaAffiliateTotal({
    komisi: current.komisi,
    spending: spending?.total,
    sampleHpp: sampleCost?.hpp,
    sampleOngkir: sampleCost?.ongkir,
  })
  const prevSpending = prevFrom
    ? await affOne(
      `SELECT COALESCE(SUM(nominal),0)::float AS total FROM aff_spending
       WHERE deleted_at IS NULL AND tanggal >= $1 AND tanggal <= $2`,
      [prevFrom, prevTo],
    )
    : { total: 0 }
  const netTotal = productRows.length
    ? netProfitAffiliate({ productNet: net, spending: spending?.total, sampleHpp: sampleCost?.hpp, sampleOngkir: sampleCost?.ongkir })
    : null
  const apiDays = await affOne(
    `SELECT COUNT(*)::int AS n FROM aff_api_daily
     WHERE deleted_at IS NULL AND tanggal >= $1 AND tanggal <= $2`,
    [from, to],
  )
  const videoBaruGmv = await affOne(
    `SELECT COALESCE(SUM(gmv),0)::float AS gmv FROM aff_video_perf
     WHERE deleted_at IS NULL AND periode_start >= $1 AND periode_start <= $2
       AND COALESCE(status_snapshot, '') = 'baru'`,
    [from, to],
  )
  const videoBaruPrev = prevFrom
    ? await affOne(
      `SELECT COALESCE(SUM(gmv),0)::float AS gmv FROM aff_video_perf
       WHERE deleted_at IS NULL AND periode_start >= $1 AND periode_start <= $2
         AND COALESCE(status_snapshot, '') = 'baru'`,
      [prevFrom, prevTo],
    )
    : { gmv: 0 }
  const socialDaily = await affMany(
    `SELECT periode_start::text AS tanggal, SUM(gmv)::float AS gmv, SUM(view)::float AS view
     FROM aff_social_perf WHERE ${SOCIAL_WHERE}
     GROUP BY 1 ORDER BY 1`,
    [from, to, monthMode],
  )
  const platformPerf = await affMany(
    `SELECT platform, SUM(view)::float AS view, SUM(gmv)::float AS gmv
     FROM aff_social_perf WHERE ${SOCIAL_WHERE}
     GROUP BY 1 ORDER BY SUM(gmv) DESC`,
    [from, to, monthMode],
  )
  const completeness = await trackerCompleteness()
  const daily = await affMany(
    `SELECT tanggal::text AS tanggal, gmv::float AS gmv, pesanan::int AS pesanan, komisi::float AS komisi, klik::int AS klik
     FROM v_aff_daily WHERE tanggal >= $1 AND tanggal <= $2 ORDER BY tanggal`,
    [from, to],
  )
  const dailyPrev = prevFrom
    ? await affMany(
      `SELECT tanggal::text AS tanggal, gmv::float AS gmv FROM v_aff_daily
       WHERE tanggal >= $1 AND tanggal <= $2 ORDER BY tanggal`,
      [prevFrom, prevTo],
    )
    : []
  const videoShare = await affMany(
    `SELECT COALESCE(status_snapshot, 'none') AS status, COALESCE(SUM(gmv),0)::float AS gmv, COUNT(*)::int AS n
     FROM aff_video_perf
     WHERE deleted_at IS NULL AND periode_start >= $1 AND periode_start <= $2
     GROUP BY 1`,
    [from, to],
  )
  const videoWeekly = await affMany(
    `SELECT date_trunc('week', periode_start)::date AS periode,
            COALESCE(status_snapshot, 'none') AS status,
            COALESCE(SUM(gmv),0)::float AS gmv
     FROM aff_video_perf
     WHERE deleted_at IS NULL AND periode_start >= $1 AND periode_start <= $2
     GROUP BY 1, 2
     ORDER BY 1`,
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
  const sampleSent = await affOne(
    `SELECT COUNT(*)::int AS n FROM aff_deal
     WHERE deleted_at IS NULL AND status IN ('dikirim','diterima','posted')
       AND COALESCE(tanggal_kirim, tanggal, bulan) >= $1 AND COALESCE(tanggal_kirim, tanggal, bulan) <= $2`,
    [from, to],
  )
  const posted = await affOne(
    `SELECT COUNT(*)::int AS n FROM aff_post
     WHERE deleted_at IS NULL AND done_post = true
       AND COALESCE(tanggal_post, bulan) >= $1 AND COALESCE(tanggal_post, bulan) <= $2`,
    [from, to],
  )
  const videoSales = await affOne(
    `SELECT COUNT(DISTINCT video_id)::int AS n FROM aff_video_perf
     WHERE deleted_at IS NULL
       AND periode_start >= $1 AND periode_start <= $2 AND gmv > 0`,
    [from, to],
  )
  const mcn = await affOne(
    `SELECT
       COUNT(*) FILTER (WHERE lower(progress) = 'deal')::int AS deal,
       COUNT(*) FILTER (WHERE lower(progress) IN ('hold','hold'))::int AS hold
     FROM aff_partner WHERE deleted_at IS NULL AND tipe = 'mcn'`,
  )
  const topProducts = await affMany(
    `SELECT p.id, p.nama_produk, p.gross_margin_pct,
            SUM(pp.gmv)::float AS gmv, SUM(pp.komisi)::float AS komisi, SUM(pp.pesanan)::int AS pesanan
     FROM aff_product_perf pp
     JOIN aff_product p ON p.id = pp.product_id
     WHERE pp.deleted_at IS NULL AND pp.tanggal >= $1 AND pp.tanggal <= $2
     GROUP BY p.id
     ORDER BY SUM(pp.gmv) DESC
     LIMIT 10`,
    [from, to],
  )
  const topProductsPrev = prevFrom
    ? await affMany(
      `SELECT p.id, SUM(pp.gmv)::float AS gmv
       FROM aff_product_perf pp JOIN aff_product p ON p.id = pp.product_id
       WHERE pp.deleted_at IS NULL AND pp.tanggal >= $1 AND pp.tanggal <= $2
       GROUP BY p.id`,
      [prevFrom, prevTo],
    )
    : []
  const prevGmvByProduct = Object.fromEntries(topProductsPrev.map((row) => [row.id, Number(row.gmv)]))
  const topProductRows = topProducts.map((row) => ({
    ...row,
    growth: growthPct(row.gmv, prevGmvByProduct[row.id] ?? 0),
    share: Number(current.gmv) ? Number(row.gmv) / Number(current.gmv) : null,
    komisi_pct: komisiPct(row.komisi, row.gmv),
    roi: roiAffiliate(row.gmv, row.komisi),
    net_profit: netProfitProduct(row.gmv, row.gross_margin_pct, row.komisi),
    has_margin: row.gross_margin_pct != null,
  }))
  const topVideos = await affMany(
    `SELECT v.id, v.link_video, v.platform, v.status_video, c.username,
            SUM(vp.gmv)::float AS gmv, SUM(vp.view)::float AS view, COUNT(*)::int AS n
     FROM aff_video_perf vp
     JOIN aff_video v ON v.id = vp.video_id
     LEFT JOIN aff_creator c ON c.id = v.creator_id
     WHERE vp.deleted_at IS NULL AND vp.periode_start >= $1 AND vp.periode_start <= $2
     GROUP BY v.id, c.username
     ORDER BY SUM(vp.gmv) DESC
     LIMIT 10`,
    [from, to],
  )
  const topSocial = await affMany(
    `SELECT s.id, v.link_video, s.platform, v.status_video, c.username,
            s.gmv::float AS gmv, s.view::float AS view
     FROM aff_social_perf s
     LEFT JOIN aff_video v ON v.id = s.video_id
     LEFT JOIN aff_creator c ON c.id = s.creator_id
     WHERE s.deleted_at IS NULL AND (
       (s.periode_type = 'day' AND s.periode_start >= $1 AND s.periode_start <= $2)
       OR ($3::boolean AND s.periode_type = 'month' AND s.periode_start >= date_trunc('month', $1::date) AND s.periode_start <= $2)
     )
     ORDER BY s.gmv DESC NULLS LAST
     LIMIT 10`,
    [from, to, monthMode],
  )
  const paidRows = await affMany(
    `SELECT c.username, d.rate, d.ratecard, d.status, d.sow,
            SUM(w.gmv)::float AS gmv, SUM(w.komisi)::float AS komisi
     FROM aff_paid_weekly w
     JOIN aff_creator c ON c.id = w.creator_id
     LEFT JOIN aff_paid_deal d ON d.id = w.paid_deal_id
     WHERE w.deleted_at IS NULL AND w.bulan >= $1 AND w.bulan <= $2
     GROUP BY c.username, d.rate, d.ratecard, d.status, d.sow
     ORDER BY SUM(w.gmv) DESC
     LIMIT 10`,
    [from, to],
  )
  const evaluations = await affMany(
    `SELECT c.username, e.final_status FROM aff_paid_evaluation e
     JOIN aff_creator c ON c.id = e.creator_id
     WHERE e.deleted_at IS NULL`,
  )
  const evalByUser = Object.fromEntries(evaluations.map((row) => [row.username, row.final_status]))
  const paidTable = paidRows.map((row) => {
    const fee = Number(row.ratecard || row.rate || 0)
    return {
      ...row,
      roi: roiAffiliate(row.gmv, row.komisi),
      roi_incl_fee: roiAffiliate(row.gmv, Number(row.komisi || 0) + fee),
      fee,
      eval_status: evalByUser[row.username] || '',
    }
  })
  const trackerCounts = await affOne(
    `SELECT
       (SELECT COUNT(*)::int FROM aff_deal WHERE deleted_at IS NULL AND COALESCE(tanggal, bulan) >= $1 AND COALESCE(tanggal, bulan) <= $2) AS deal_n,
       (SELECT COUNT(*)::int FROM aff_sample_order WHERE deleted_at IS NULL AND tanggal >= $1 AND tanggal <= $2) AS sample_n,
       (SELECT COUNT(*)::int FROM aff_post WHERE deleted_at IS NULL AND COALESCE(tanggal_post, bulan) >= $1 AND COALESCE(tanggal_post, bulan) <= $2) AS post_n,
       (SELECT COUNT(*)::int FROM aff_video WHERE deleted_at IS NULL) AS video_n,
       (SELECT COUNT(*)::int FROM aff_reach_out WHERE deleted_at IS NULL AND tanggal >= $1 AND tanggal <= $2) AS reach_n,
       (SELECT COUNT(*)::int FROM aff_reach_out WHERE deleted_at IS NULL AND program = 'ESA' AND tanggal >= $1 AND tanggal <= $2) AS esa_n,
       (SELECT COUNT(*)::int FROM aff_reach_out WHERE deleted_at IS NULL AND program = 'Q3-Q4' AND tanggal >= $1 AND tanggal <= $2) AS reach_q3_n,
       (SELECT COUNT(*)::int FROM aff_product WHERE deleted_at IS NULL) AS product_n,
       (SELECT COUNT(*)::int FROM aff_paid_deal WHERE deleted_at IS NULL AND split_part(COALESCE(source,''), '!', 1) ILIKE 'DATA PAID%') AS paid_deal_n,
       (SELECT COUNT(*)::int FROM aff_paid_weekly WHERE deleted_at IS NULL AND split_part(COALESCE(source,''), '!', 1) ILIKE 'PAID GMV%') AS paid_gmv_n,
       (SELECT COALESCE(SUM(gmv),0)::float FROM aff_paid_weekly WHERE deleted_at IS NULL AND split_part(COALESCE(source,''), '!', 1) ILIKE 'PAID GMV%' AND bulan >= date_trunc('month', $1::date) AND bulan <= $2) AS paid_gmv,
       (SELECT COUNT(*)::int FROM aff_spending WHERE deleted_at IS NULL AND tanggal >= $1 AND tanggal <= $2) AS spending_n,
       (SELECT COALESCE(SUM(nominal),0)::float FROM aff_spending WHERE deleted_at IS NULL AND tanggal >= $1 AND tanggal <= $2) AS spending_total,
       (SELECT COUNT(*)::int FROM aff_partner WHERE deleted_at IS NULL AND tipe = 'mcn') AS mcn_n`,
    [from, to],
  )
  const prevCounts = prevFrom
    ? await affOne(
      `SELECT
         (SELECT COUNT(*)::int FROM aff_deal WHERE deleted_at IS NULL AND COALESCE(tanggal, bulan) >= $1 AND COALESCE(tanggal, bulan) <= $2) AS deal_n,
         (SELECT COUNT(*)::int FROM aff_sample_order WHERE deleted_at IS NULL AND tanggal >= $1 AND tanggal <= $2) AS sample_n,
         (SELECT COUNT(*)::int FROM aff_post WHERE deleted_at IS NULL AND COALESCE(tanggal_post, bulan) >= $1 AND COALESCE(tanggal_post, bulan) <= $2) AS post_n,
         (SELECT COUNT(*)::int FROM aff_reach_out WHERE deleted_at IS NULL AND tanggal >= $1 AND tanggal <= $2) AS reach_n,
         (SELECT COUNT(*)::int FROM aff_reach_out WHERE deleted_at IS NULL AND program = 'ESA' AND tanggal >= $1 AND tanggal <= $2) AS esa_n,
         (SELECT COALESCE(SUM(gmv),0)::float FROM aff_social_perf WHERE deleted_at IS NULL AND periode_start >= $1 AND periode_start <= $2) AS social_gmv,
         (SELECT COALESCE(SUM(view),0)::float FROM aff_social_perf WHERE deleted_at IS NULL AND periode_start >= $1 AND periode_start <= $2) AS social_view`,
      [prevFrom, prevTo],
    )
    : null
  const spark = (socialDaily.length ? socialDaily : daily).slice(-8).map((row) => Number(row.gmv) || 0)
  const hasApi = Number(apiDays?.n || 0) > 0

  return {
    from,
    to,
    has_api: hasApi,
    has_ams: hasApi,
    kpi: {
      gmv: Number(current.gmv),
      pesanan: Number(current.pesanan),
      komisi: Number(current.komisi),
      klik: Number(current.klik),
      affiliate_aktif: posted?.n || 0,
      aov: aov(current.gmv, current.pesanan),
      cvr: cvr(current.pesanan, current.klik),
      roi: roiAffiliate(current.gmv, current.komisi),
      komisi_pct: komisiPct(current.komisi, current.gmv),
      net_profit: netTotal,
      biaya,
      video_sales: videoSales?.n || 0,
      video_baru_gmv: Number(videoBaruGmv?.gmv) || 0,
      social_view: Number(social?.view) || 0,
      social_gmv: Number(social?.gmv) || 0,
      social_terjual: Number(social?.terjual) || 0,
      social_n: Number(social?.n) || 0,
      margin_coverage: productGmv ? coveredGmv / productGmv : null,
      deal_n: trackerCounts?.deal_n || 0,
      sample_n: trackerCounts?.sample_n || 0,
      post_n: trackerCounts?.post_n || 0,
      video_n: trackerCounts?.video_n || 0,
      reach_n: trackerCounts?.reach_n || 0,
      esa_n: trackerCounts?.esa_n || 0,
      reach_q3_n: trackerCounts?.reach_q3_n || 0,
      product_n: trackerCounts?.product_n || 0,
      paid_deal_n: trackerCounts?.paid_deal_n || 0,
      paid_gmv_n: trackerCounts?.paid_gmv_n || 0,
      paid_gmv: Number(trackerCounts?.paid_gmv) || 0,
      spending_n: trackerCounts?.spending_n || 0,
      spending_total: Number(trackerCounts?.spending_total) || 0,
      mcn_n: trackerCounts?.mcn_n || 0,
      sample_hpp: Number(sampleCost?.hpp) || 0,
      sample_ongkir: Number(sampleCost?.ongkir) || 0,
    },
    growth: {
      gmv: growthPct(current.gmv, previous.gmv),
      pesanan: growthPct(current.pesanan, previous.pesanan),
      komisi: growthPct(current.komisi, previous.komisi),
      klik: growthPct(current.klik, previous.klik),
      net_profit: netTotal == null ? null : growthPct(netTotal, 0),
      biaya: growthPct(biaya, Number(previous.komisi || 0) + Number(prevSpending?.total || 0)),
      social_gmv: growthPct(social?.gmv, socialPrev?.gmv),
      social_view: growthPct(social?.view, socialPrev?.view),
      social_terjual: growthPct(social?.terjual, socialPrev?.terjual),
      video_baru_gmv: growthPct(videoBaruGmv?.gmv, videoBaruPrev?.gmv),
      reach_n: prevCounts ? growthPct(trackerCounts?.reach_n, prevCounts.reach_n) : null,
      deal_n: prevCounts ? growthPct(trackerCounts?.deal_n, prevCounts.deal_n) : null,
      sample_n: prevCounts ? growthPct(trackerCounts?.sample_n, prevCounts.sample_n) : null,
      post_n: prevCounts ? growthPct(trackerCounts?.post_n, prevCounts.post_n) : null,
      esa_n: prevCounts ? growthPct(trackerCounts?.esa_n, prevCounts.esa_n) : null,
    },
    spark,
    series: {
      daily,
      daily_prev: dailyPrev,
      social_daily: socialDaily,
      video_weekly: videoWeekly,
    },
    platform: platformPerf.map((row) => ({
      ...row,
      gmv_per_1k: Number(row.view) ? (Number(row.gmv) / Number(row.view)) * 1000 : null,
    })),
    completeness,
    video: videoShare,
    biaya_mix: {
      komisi: Number(current.komisi) || 0,
      fee: Number(spending?.fee) || 0,
      campaign: Number(spending?.campaign) || 0,
      sample: Number(sampleCost?.hpp || 0) + Number(sampleCost?.ongkir || 0),
      biaya_per_gmv: Number(current.gmv) ? biaya / Number(current.gmv) : null,
    },
    funnel: {
      reach: trackerCounts?.reach_n || funnel?.reach || 0,
      dealing: trackerCounts?.deal_n || funnel?.dealing || 0,
      sample_sent: trackerCounts?.sample_n || sampleSent?.n || 0,
      posted: trackerCounts?.post_n || posted?.n || 0,
      video_sales: trackerCounts?.video_n || videoSales?.n || 0,
    },
    pipeline: {
      reach: trackerCounts?.reach_n || funnel?.reach || 0,
      reach_q3: trackerCounts?.reach_q3_n || 0,
      esa: trackerCounts?.esa_n || 0,
      dealing: trackerCounts?.deal_n || funnel?.dealing || 0,
      sample_sent: trackerCounts?.sample_n || sampleSent?.n || 0,
      done_post: trackerCounts?.post_n || posted?.n || 0,
      paid_gmv: Number(trackerCounts?.paid_gmv) || 0,
      spending: Number(trackerCounts?.spending_total) || 0,
      mcn: trackerCounts?.mcn_n || 0,
      mcn_deal: mcn?.deal || 0,
      mcn_hold: mcn?.hold || 0,
    },
    top_products: topProductRows,
    top_videos: topVideos.length ? topVideos : topSocial,
    top_social: topSocial,
    paid: paidTable,
    integrity: { completeness },
  }
}

export async function growthSeries({ grain, from, to }) {
  try {
    await syncApiDaily(from, to)
  } catch {
    // shortcut: Growth tetap dari aff_api_daily kalau sync API gagal.
  }
  const trunc = grain === 'month' ? 'month' : 'week'
  const view = grain === 'month' ? 'v_aff_monthly' : 'v_aff_weekly'
  const rows = await affMany(
    `SELECT periode::date AS periode, gmv::float AS gmv, pesanan::int AS pesanan,
            komisi::float AS komisi, klik::int AS klik, roi::float AS roi
     FROM ${view}
     WHERE periode >= $1 AND periode <= $2
     ORDER BY 1`,
    [from, to],
  )
  const pipeline = await affMany(
    `SELECT date_trunc('${trunc}', tanggal)::date AS periode,
            COUNT(*) FILTER (WHERE status = 'reach')::int AS reach,
            COUNT(*) FILTER (WHERE status = 'dealing')::int AS dealing
     FROM aff_reach_out
     WHERE deleted_at IS NULL AND tanggal >= $1 AND tanggal <= $2
     GROUP BY 1`,
    [from, to],
  )
  const posts = await affMany(
    `SELECT date_trunc('${trunc}', COALESCE(tanggal_post, bulan))::date AS periode,
            COUNT(*) FILTER (WHERE done_post)::int AS done_post
     FROM aff_post
     WHERE deleted_at IS NULL AND COALESCE(tanggal_post, bulan) >= $1 AND COALESCE(tanggal_post, bulan) <= $2
     GROUP BY 1`,
    [from, to],
  )
  const videoNew = await affMany(
    `SELECT date_trunc('${trunc}', periode_start)::date AS periode,
            COUNT(*) FILTER (WHERE status_snapshot = 'baru')::int AS video_baru,
            COUNT(*) FILTER (WHERE status_snapshot = 'lama')::int AS video_lama,
            COALESCE(SUM(gmv) FILTER (WHERE status_snapshot = 'baru'),0)::float AS video_baru_gmv,
            COALESCE(SUM(gmv) FILTER (WHERE status_snapshot = 'lama'),0)::float AS video_lama_gmv
     FROM aff_video_perf
     WHERE deleted_at IS NULL AND periode_start >= $1 AND periode_start <= $2
     GROUP BY 1`,
    [from, to],
  )
  const socialRows = await affMany(
    `SELECT date_trunc('${trunc}', periode_start)::date AS periode,
            COALESCE(SUM(view),0)::float AS social_view,
            COALESCE(SUM(gmv),0)::float AS social_gmv
     FROM aff_social_perf
     WHERE deleted_at IS NULL
       AND periode_start >= $1 AND periode_start <= $2
       AND (periode_type = 'day' OR ($3::boolean AND periode_type = 'month'))
     GROUP BY 1`,
    [from, to, grain === 'month'],
  )
  const spending = await affMany(
    `SELECT date_trunc('${trunc}', tanggal)::date AS periode, SUM(nominal)::float AS spending
     FROM aff_spending
     WHERE deleted_at IS NULL AND tanggal >= $1 AND tanggal <= $2
     GROUP BY 1`,
    [from, to],
  )
  const pipeMap = Object.fromEntries(pipeline.map((row) => [String(row.periode).slice(0, 10), row]))
  const postMap = Object.fromEntries(posts.map((row) => [String(row.periode).slice(0, 10), row]))
  const videoMap = Object.fromEntries(videoNew.map((row) => [String(row.periode).slice(0, 10), row]))
  const spendMap = Object.fromEntries(spending.map((row) => [String(row.periode).slice(0, 10), row]))
  const socialMap = Object.fromEntries(socialRows.map((row) => [String(row.periode).slice(0, 10), row]))
  const keys = new Set([
    ...rows.map((row) => String(row.periode).slice(0, 10)),
    ...Object.keys(socialMap),
    ...Object.keys(videoMap),
    ...Object.keys(pipeMap),
  ])
  return [...keys].sort().map((key) => {
    const row = rows.find((item) => String(item.periode).slice(0, 10) === key) || { gmv: 0, pesanan: 0, komisi: 0, klik: 0, roi: null }
    const spend = Number(spendMap[key]?.spending) || 0
    return {
      ...row,
      periode: key,
      reach: pipeMap[key]?.reach || 0,
      dealing: pipeMap[key]?.dealing || 0,
      done_post: postMap[key]?.done_post || 0,
      video_baru: videoMap[key]?.video_baru || 0,
      video_lama: videoMap[key]?.video_lama || 0,
      video_baru_gmv: videoMap[key]?.video_baru_gmv || 0,
      video_lama_gmv: videoMap[key]?.video_lama_gmv || 0,
      social_view: socialMap[key]?.social_view || 0,
      social_gmv: socialMap[key]?.social_gmv || 0,
      biaya: Number(row.komisi || 0) + spend,
      net_profit: null,
    }
  })
}

function emptyAms() {
  return { sales: 0, items: 0, orders: 0, clicks: 0, commission: 0, buyers: 0, newBuyers: 0, roi: 0 }
}

function addAms(left, right) {
  const next = {
    sales: (left.sales || 0) + (right.sales || 0),
    items: (left.items || 0) + (right.items || 0),
    orders: (left.orders || 0) + (right.orders || 0),
    clicks: (left.clicks || 0) + (right.clicks || 0),
    commission: (left.commission || 0) + (right.commission || 0),
    buyers: (left.buyers || 0) + (right.buyers || 0),
    newBuyers: (left.newBuyers || 0) + (right.newBuyers || 0),
    roi: 0,
  }
  next.roi = next.commission > 0 ? next.sales / next.commission : 0
  return next
}

function groupAms(rows, grain) {
  const buckets = new Map()
  for (const row of rows) {
    const key = grain === 'month'
      ? startOfMonth(row.tanggal)
      : grain === 'week'
        ? startOfWeekMonday(row.tanggal)
        : row.tanggal
    if (!buckets.has(key)) buckets.set(key, [])
    buckets.get(key).push(row)
  }
  return [...buckets.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([periode, list]) => ({
    periode,
    ...list.reduce(addAms, emptyAms()),
    sumber: [...new Set(list.map((row) => row.sumber).filter(Boolean))],
  }))
}

export async function amsGrowth({ from, to, prevFrom, prevTo, grain = 'day' }) {
  try {
    await syncApiDaily(prevFrom || from, to)
  } catch {
    // shortcut: Growth tetap dari arsip affiliate_paid / aff_api_daily.
  }
  const [current, previous, extras, extraPrev] = await Promise.all([
    fetchShopApiDaily(from, to),
    prevFrom && prevTo ? fetchShopApiDaily(prevFrom, prevTo) : Promise.resolve([]),
    growthSeries({ grain: grain === 'day' ? 'week' : grain, from, to }),
    prevFrom && prevTo
      ? growthSeries({ grain: grain === 'day' ? 'week' : grain, from: prevFrom, to: prevTo })
      : Promise.resolve([]),
  ])
  const metrics = current.reduce(addAms, emptyAms())
  const prevMetrics = previous.reduce(addAms, emptyAms())
  const dates = eachDate(from, to)
  const byDate = Object.fromEntries(current.map((row) => [row.tanggal, row]))
  const prevDates = prevFrom && prevTo ? eachDate(prevFrom, prevTo) : []
  const prevByDate = Object.fromEntries(previous.map((row) => [row.tanggal, row]))
  const daily = dates.map((tanggal, index) => {
    const row = byDate[tanggal]
    const prev = prevByDate[prevDates[index]]
    return {
      tanggal,
      label: tanggal.slice(5),
      ...(row || emptyAms()),
      compare: prev ? prev.sales : null,
      sumber: row?.sumber || null,
      missing: !row,
    }
  })
  const missing = daily.filter((row) => row.missing).map((row) => row.tanggal)
  const sourceMix = { api: 0, import: 0, manual: 0 }
  for (const row of current) sourceMix[row.sumber] = (sourceMix[row.sumber] || 0) + 1
  const extraNow = extras.reduce((acc, row) => ({
    social_view: (acc.social_view || 0) + (Number(row.social_view) || 0),
    social_gmv: (acc.social_gmv || 0) + (Number(row.social_gmv) || 0),
    video_baru_gmv: (acc.video_baru_gmv || 0) + (Number(row.video_baru_gmv) || 0),
    video_lama_gmv: (acc.video_lama_gmv || 0) + (Number(row.video_lama_gmv) || 0),
    net_profit: acc.net_profit,
  }), { social_view: 0, social_gmv: 0, video_baru_gmv: 0, video_lama_gmv: 0, net_profit: null })
  return {
    from,
    to,
    prevFrom,
    prevTo,
    grain,
    metrics,
    previous: prevMetrics,
    daily,
    chart: grain === 'day' ? daily : groupAms(current, grain),
    weekly: groupAms(current, 'week'),
    monthly: groupAms(current, 'month'),
    missing,
    sourceMix,
    extras: extraNow,
    extra_rows: extras,
    extra_prev: extraPrev,
    buyers_approx: true,
  }
}

export async function addReachOut({ tanggal, username, kategori, program, kontak, alamat, user, source }) {
  const programKey = program || 'ESA'
  const creator = await ensureCreator(username, { user, source, kontak, alamat })
  const blocked = await findBlacklist(creator.username)
  const existing = await affOne(
    `SELECT * FROM aff_reach_out
     WHERE tanggal = $1 AND creator_id = $2 AND COALESCE(program,'') = COALESCE($3,'') AND deleted_at IS NULL`,
    [tanggal, creator.id, programKey],
  )
  const saved = existing
    ? await affOne(
      `UPDATE aff_reach_out SET kategori = $2 WHERE id = $1 RETURNING *`,
      [existing.id, kategori || existing.kategori],
    )
    : await affOne(
      `INSERT INTO aff_reach_out (tanggal, creator_id, kategori, program, created_by, source)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [tanggal, creator.id, kategori || null, programKey, user || null, source || 'form'],
    )
  return { row: { ...saved, username: creator.username }, blacklist: blocked }
}

export async function listReachOut({ from, to, isAdmin, user } = {}) {
  const rows = await affMany(
    `SELECT r.*, c.username, c.is_blacklist, c.kontak, c.alamat, c.kontak_enc, c.alamat_enc, c.kontak_last4
     FROM aff_reach_out r
     JOIN aff_creator c ON c.id = r.creator_id
     WHERE r.deleted_at IS NULL
       AND ($1::date IS NULL OR r.tanggal >= $1)
       AND ($2::date IS NULL OR r.tanggal <= $2)
     ORDER BY r.tanggal DESC`,
    [from || null, to || null],
  )
  if (isAdmin && user) {
    await audit({
      table: 'aff_creator',
      action: 'reveal_sensitive',
      user,
      after: { count: rows.length, fields: ['kontak', 'alamat'] },
    })
  }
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

export async function listPartners({ isAdmin } = {}) {
  const rows = await affMany(
    `SELECT id, tipe, nama, kontak, pic, progress, platform, paid_barter, date_deal,
            COALESCE(sku_text, sku) AS sku, link, room_campaign, pricelist, notes
     FROM aff_partner
     WHERE deleted_at IS NULL
     ORDER BY lower(nama)`,
  )
  return rows.map((row) => publicRow(row, isAdmin))
}

export async function upsertPartner(row, { user, source, isAdmin } = {}) {
  const locked = encryptFields(row)
  const kontakEnc = row.kontak ? encryptSecretBuf(row.kontak) : null
  const picEnc = row.pic ? encryptSecretBuf(row.pic) : null
  const existing = await affOne(
    `SELECT * FROM aff_partner WHERE tipe = $1 AND nama = $2 AND deleted_at IS NULL`,
    [row.tipe, row.nama],
  )
  const saved = existing
    ? await affOne(
      `UPDATE aff_partner SET kontak = COALESCE($2, kontak), pic = COALESCE($3, pic), progress = COALESCE($4, progress),
         platform = COALESCE($5, platform), notes = COALESCE($6, notes),
         kontak_enc = COALESCE($7, kontak_enc), pic_enc = COALESCE($8, pic_enc)
       WHERE id = $1 RETURNING *`,
      [existing.id, locked.kontak, row.pic ? encryptSecret(row.pic) : null, row.progress || null, row.platform || null, row.notes || null, kontakEnc, picEnc],
    )
    : await affOne(
      `INSERT INTO aff_partner (tipe, nama, kontak, pic, progress, platform, notes, kontak_enc, pic_enc, created_by, source)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
      [row.tipe, row.nama, locked.kontak, row.pic ? encryptSecret(row.pic) : null, row.progress || null, row.platform || null, row.notes || null, kontakEnc, picEnc, user || null, source || 'form'],
    )
  return publicRow(saved, isAdmin)
}

export async function upsertPaidDeal(row, { user, source, isAdmin } = {}) {
  const locked = encryptFields(row)
  const paymentEnc = row.payment_info ? encryptSecretBuf(row.payment_info) : null
  const shippingEnc = row.shipping_info ? encryptSecretBuf(row.shipping_info) : null
  const ratecard = row.ratecard ?? row.rate ?? null
  const saved = row.id
    ? await affOne(
      `UPDATE aff_paid_deal SET
         status = COALESCE($2, status), sow = COALESCE($3, sow), rate = COALESCE($4, rate), ratecard = COALESCE($5, ratecard),
         payment_info = COALESCE($6, payment_info), shipping_info = COALESCE($7, shipping_info),
         payment_enc = COALESCE($8, payment_enc), shipping_enc = COALESCE($9, shipping_enc)
       WHERE id = $1 RETURNING *`,
      [row.id, row.status || null, row.sow || null, row.rate ?? null, ratecard, locked.payment_info, locked.shipping_info, paymentEnc, shippingEnc],
    )
    : await affOne(
      `INSERT INTO aff_paid_deal (creator_id, jenis, status, sow, rate, ratecard, payment_info, shipping_info, payment_enc, shipping_enc, created_by, source)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
      [row.creator_id, row.jenis, row.status || null, row.sow || null, row.rate ?? null, ratecard, locked.payment_info, locked.shipping_info, paymentEnc, shippingEnc, user || null, source || 'form'],
    )
  return publicRow(saved, isAdmin)
}

export async function upsertSpending(row, { user, source, isAdmin } = {}) {
  const locked = encryptFields(row)
  const rekEnc = row.rek_tujuan ? encryptSecretBuf(row.rek_tujuan) : null
  const saved = await affOne(
    `INSERT INTO aff_spending (tanggal, bulan, kategori, keterangan, rek_tujuan, rek_tujuan_enc, nominal, konfirmasi, creator_id, partner_id, paid_deal_id, created_by, source)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
    [row.tanggal, row.bulan, row.kategori || null, row.keterangan || null, locked.rek_tujuan, rekEnc, row.nominal, Boolean(row.konfirmasi), row.creator_id || null, row.partner_id || null, row.paid_deal_id || null, user || null, source || 'form'],
  )
  return publicRow(saved, isAdmin)
}

export async function loadPaidSettings() {
  const rows = await affMany(`SELECT key, value FROM aff_benchmark_setting`)
  const settings = {}
  for (const row of rows) settings[row.key] = Number(row.value)
  const levels = await affMany(`SELECT * FROM aff_benchmark_level ORDER BY level`)
  return { settings, levels }
}

export async function listPaidEvaluations() {
  const { settings, levels } = await loadPaidSettings()
  const rows = await affMany(
    `SELECT e.*, c.username
     FROM aff_paid_evaluation e
     JOIN aff_creator c ON c.id = e.creator_id
     WHERE e.deleted_at IS NULL
     ORDER BY e.bulan_2 DESC, c.username`,
  )
  const merged = { ...DEFAULT_PAID_SETTINGS, ...settings }
  return rows.map((row) => ({
    ...row,
    computed: evaluatePaid({
      gmv1: row.gmv_bulan_1,
      gmv2: row.gmv_bulan_2,
      totalContent: row.total_content,
      driveSales: row.drive_sales,
      settings: merged,
      levels,
    }),
  }))
}

export async function upsertPaidEvaluation(row, { user, source } = {}) {
  const { settings, levels } = await loadPaidSettings()
  const computed = evaluatePaid({
    gmv1: row.gmv_bulan_1,
    gmv2: row.gmv_bulan_2,
    totalContent: row.total_content,
    driveSales: row.drive_sales,
    settings: { ...DEFAULT_PAID_SETTINGS, ...settings },
    levels,
  })
  const creator = row.creator_id
    ? await affOne(`SELECT * FROM aff_creator WHERE id = $1`, [row.creator_id])
    : await ensureCreator(row.username, { user, source })
  const existing = await affOne(
    `SELECT * FROM aff_paid_evaluation WHERE creator_id = $1 AND periode_label = $2 AND deleted_at IS NULL`,
    [creator.id, row.periode_label],
  )
  const params = [
    creator.id,
    row.periode_label,
    row.bulan_1,
    row.bulan_2,
    row.gmv_bulan_1,
    row.gmv_bulan_2,
    row.total_content,
    row.drive_sales,
    computed.total_gmv,
    computed.growth_gmv_pct,
    computed.gmv_stability_pct,
    computed.productive_rate_pct,
    computed.avg_gmv_per_content,
    computed.pass_gmv,
    computed.pass_productive,
    computed.pass_stability,
    computed.total_pass,
    computed.final_status,
    row.benchmark_level_override ?? computed.level,
    computed.offer_range_video,
    computed.offer_range_live,
    row.notes_manual || computed.notes,
    row.sheet_snapshot ? JSON.stringify(row.sheet_snapshot) : null,
    user || null,
    source || 'form',
  ]
  const saved = existing
    ? await affOne(
      `UPDATE aff_paid_evaluation SET
         bulan_1=$3, bulan_2=$4, gmv_bulan_1=$5, gmv_bulan_2=$6, total_content=$7, drive_sales=$8,
         total_gmv=$9, growth_gmv_pct=$10, gmv_stability_pct=$11, productive_rate_pct=$12,
         avg_gmv_per_content=$13, pass_gmv=$14, pass_productive=$15, pass_stability=$16,
         total_pass=$17, final_status=$18, benchmark_level=$19, offer_range_video=$20,
         offer_range_live=$21, notes=$22, notes_manual=$22, sheet_snapshot=COALESCE($23::jsonb, sheet_snapshot),
         benchmark_level_override=$19
       WHERE id = $26 RETURNING *`,
      [...params, existing.id],
    )
    : await affOne(
      `INSERT INTO aff_paid_evaluation (
         creator_id, periode_label, bulan_1, bulan_2, gmv_bulan_1, gmv_bulan_2, total_content, drive_sales,
         total_gmv, growth_gmv_pct, gmv_stability_pct, productive_rate_pct, avg_gmv_per_content,
         pass_gmv, pass_productive, pass_stability, total_pass, final_status, benchmark_level,
         offer_range_video, offer_range_live, notes, notes_manual, sheet_snapshot, created_by, source
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$22,$23,$24,$25)
       RETURNING *`,
      params,
    )
  return { ...saved, username: creator.username, computed }
}
