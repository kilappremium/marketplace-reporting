import { requireDashboardUser } from '../../../lib/access/auth'
import { actorOf, requireAffiliateUser } from '../../../lib/affiliate-shopee/access'
import { affOne } from '../../../lib/affiliate-shopee/db'
import { todayWib } from '../../../lib/affiliate-shopee/parse'
import { upsertPaidDeal } from '../../../lib/affiliate-shopee/store'
import {
  assertDailyMatchesPeriod,
  buildDailyTable,
  channelLabel,
  eachIsoDays,
  groupContentByDate,
  monthProgress,
  pickCreatorRows,
  sumDaily,
} from '../../../lib/ams/creatorDaily'
import { getProvider } from '../../../lib/marketplace/service'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

function jsonError(err) {
  return Response.json({ error: err.message || 'Terjadi kesalahan.' }, { status: err.status || 500 })
}

async function paidDealOf(username) {
  return affOne(
    `SELECT d.id, d.jenis, d.rate, d.ratecard, d.creator_id, c.username, c.channel
     FROM aff_paid_deal d
     JOIN aff_creator c ON c.id = d.creator_id
     WHERE d.deleted_at IS NULL AND lower(c.username) = lower($1)
     ORDER BY d.id DESC
     LIMIT 1`,
    [username],
  )
}

export async function GET(request) {
  try {
    await requireDashboardUser()
    const q = request.nextUrl.searchParams
    const username = String(q.get('username') || '').trim().replace(/^@+/, '')
    const affiliateId = String(q.get('creator_id') || q.get('affiliate_id') || '').trim()
    const start = String(q.get('start_date') || q.get('from') || '').slice(0, 10)
    const end = String(q.get('end_date') || q.get('to') || '').slice(0, 10)
    const orderType = q.get('orderType') === 'PlacedOrder' ? 'PlacedOrder' : 'ConfirmedOrder'
    const channel = q.get('channel') || 'AllChannel'
    if (!username && !affiliateId) {
      return Response.json({ error: 'username atau creator_id wajib.' }, { status: 400 })
    }
    if (!start || !end || start > end) {
      return Response.json({ error: 'start_date dan end_date wajib.' }, { status: 400 })
    }
    if (eachIsoDays(start, end).length > 31) {
      return Response.json({ error: 'Rentang maksimal 31 hari.' }, { status: 400 })
    }

    const deal = username ? await paidDealOf(username).catch(() => null) : null
    if (username && !deal) {
      return Response.json({ error: 'Kreator ini bukan Paid atau Kontrak.' }, { status: 400 })
    }

    const shopee = getProvider('shopee')
    const search = affiliateId || username
    const dailyResult = await shopee.getAmsList({
      type: 'affiliate',
      period: 'custom',
      dateStart: start,
      dateEnd: end,
      channel,
      orderType,
      search,
      dailyRows: true,
      allPages: true,
    })
    const picked = pickCreatorRows(dailyResult.list || [], { username, affiliateId })
    const daily = buildDailyTable(start, end, picked)
    const totals = sumDaily(daily)

    const periodResult = await shopee.getAmsList({
      type: 'affiliate',
      period: 'custom',
      dateStart: start,
      dateEnd: end,
      channel,
      orderType,
      search,
      allPages: true,
    })
    const periodRow = pickCreatorRows(periodResult.list || [], { username, affiliateId })[0] || {}
    const hasPeriod = Number(periodRow.sales) || Number(periodRow.orders)
    const check = hasPeriod
      ? assertDailyMatchesPeriod(daily, {
        sales: periodRow.sales,
        orders: periodRow.orders,
        items_sold: periodRow.items_sold,
        clicks: periodRow.clicks,
        est_commission: periodRow.est_commission,
      })
      : { ok: true, sum: totals, period: totals, gaps: [] }

    let contentsByDate = {}
    try {
      const video = await shopee.getAmsList({
        type: 'content',
        period: 'custom',
        dateStart: start,
        dateEnd: end,
        channel: 'ShopeeVideo',
        orderType,
        search: username,
        allPages: true,
      })
      const live = await shopee.getAmsList({
        type: 'content',
        period: 'custom',
        dateStart: start,
        dateEnd: end,
        channel: 'LiveStreaming',
        orderType,
        search: username,
        allPages: true,
      })
      contentsByDate = groupContentByDate([...(video.list || []), ...(live.list || [])], username)
    } catch {
      contentsByDate = {}
    }

    const fee = Number(deal?.ratecard || deal?.rate) || 0
    const progress = monthProgress(totals.gmv, end, todayWib())
    const jenis = String(deal?.jenis || '').toLowerCase() === 'kontrak' ? 'Kontrak' : 'Paid'

    return Response.json({
      creator: {
        username: deal?.username || username,
        affiliate_id: affiliateId || periodRow.affiliate_id || '',
        name: periodRow.affiliate_name || deal?.username || username,
        jenis,
        channel: channelLabel(deal?.channel) || null,
        fee,
        deal_id: deal?.id || null,
      },
      start_date: start,
      end_date: end,
      channel,
      orderType,
      totals,
      progress,
      roi: fee > 0 ? totals.gmv / fee : null,
      daily,
      contentsByDate,
      validation: check,
      source: dailyResult.source || periodResult.source,
      periodLabel: periodResult.periodLabel || dailyResult.periodLabel,
      gaps: {
        channel_split: 'N/A – data belum tersedia per hari',
        content_gmv_on_day: contentsByDate && Object.keys(contentsByDate).length
          ? 'GMV konten = performa periode, dikelompokkan by tanggal post'
          : 'N/A – data per konten belum tersedia',
      },
    }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    return jsonError(err)
  }
}

export async function POST(request) {
  try {
    const { user } = await requireAffiliateUser()
    const body = await request.json()
    const username = String(body.username || '').trim().replace(/^@+/, '')
    const fee = Number(body.fee ?? body.ratecard)
    if (!username || !Number.isFinite(fee) || fee < 0) {
      return Response.json({ error: 'Username dan fee wajib.' }, { status: 400 })
    }
    const deal = await paidDealOf(username)
    if (!deal) {
      return Response.json({ error: 'Kreator ini bukan Paid atau Kontrak.' }, { status: 400 })
    }
    const row = await upsertPaidDeal({ id: deal.id, ratecard: fee, rate: fee }, { user: actorOf(user), source: 'creator-daily' })
    return Response.json({ ok: true, fee: Number(row.ratecard || row.rate) || fee })
  } catch (err) {
    return jsonError(err)
  }
}
