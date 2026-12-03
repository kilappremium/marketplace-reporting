import * as xlsx from 'xlsx'
import { randomUUID } from 'crypto'
import { SUSI_MCN_LINK_TITLES } from './constants.js'
import { computePaidCon } from './paidCon.js'

function cell(value) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(value)
  }
  if (value == null) return ''
  if (typeof value === 'boolean') return value ? 'true' : 'false'
  if (typeof value === 'number' && Number.isFinite(value)) {
    if (value > 20000 && value < 60000) {
      const excel = xlsx.SSF?.parse_date_code?.(value)
      if (excel?.y && excel?.m && excel?.d) {
        const y = excel.y
        const m = String(excel.m).padStart(2, '0')
        const d = String(excel.d).padStart(2, '0')
        return `${y}-${m}-${d}`
      }
    }
    return String(value)
  }
  return String(value).replace(/\u00a0/g, ' ').replace(/\r/g, '').trim()
}

function parseDate(value) {
  const raw = cell(value)
  if (!raw || raw === '-') return ''
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10)
  const dmy = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/)
  if (dmy) {
    let year = Number(dmy[3])
    if (year < 100) year += 2000
    return `${year}-${String(dmy[2]).padStart(2, '0')}-${String(dmy[1]).padStart(2, '0')}`
  }
  return ''
}

function parseBool(value) {
  const raw = cell(value).toLowerCase()
  if (raw === 'true' || raw === 'yes' || raw === 'ya' || raw === 'done post' || raw === 'diterima') return true
  if (raw === 'false' || raw === 'no' || raw === 'tidak' || raw === 'belum') return false
  return null
}

function monthLabel(iso) {
  if (!iso) return ''
  return iso.slice(0, 7)
}

function keyOf(parts) {
  return parts.map((part) => String(part || '').trim().toLowerCase()).filter(Boolean).join('|')
}

function rowRecord(sheet, periode, sortNo, username, status, fields, excelKey) {
  return {
    id: randomUUID(),
    sheet,
    periode: periode || '',
    sort_no: Number(sortNo) || 0,
    username: String(username || '').trim(),
    status: String(status || '').trim(),
    excel_key: excelKey || '',
    fields: fields || {},
  }
}

function sheetRows(wb, name) {
  const sheet = wb.Sheets[name]
  if (!sheet) return []
  return xlsx.utils.sheet_to_json(sheet, { header: 1, defval: '', raw: true })
}

function parseMonthBlocks(rows, { sheet, fieldMap, statusFrom, skipIf }) {
  if (rows.length < 3) return []
  const monthRow = rows[0] || []
  const headerRow = rows[1] || []
  const starts = []
  for (let col = 0; col < headerRow.length; col += 1) {
    if (/^no\.?$/i.test(cell(headerRow[col]))) starts.push(col)
  }
  const out = []
  for (let i = 0; i < starts.length; i += 1) {
    const start = starts[i]
    const end = starts[i + 1] || start + 8
    let periode = ''
    for (let col = start; col < end; col += 1) {
      const date = parseDate(monthRow[col]) || cell(monthRow[col])
      if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        periode = date
        break
      }
    }
    const headers = {}
    for (let col = start; col < end; col += 1) {
      const header = cell(headerRow[col]).toLowerCase()
      if (header) headers[col] = header
    }
    for (let r = 2; r < rows.length; r += 1) {
      const line = rows[r] || []
      const values = {}
      for (let col = start; col < end; col += 1) {
        const header = headers[col]
        if (!header) continue
        values[header] = line[col]
      }
      const username = cell(values.username)
      const link = cell(values.link)
      if (skipIf && skipIf(values, username)) continue
      if (!username && !link && !cell(values['data pengiriman'])) continue
      const mapped = {}
      for (const [from, to] of Object.entries(fieldMap)) {
        mapped[to] = cell(values[from])
      }
      const tanggal = parseDate(values.tanggal)
      if (tanggal) mapped.tanggal = tanggal
      if (Object.prototype.hasOwnProperty.call(values, 'done post')) {
        const done = parseBool(values['done post'])
        mapped.done_post = done
        if (sheet === 'link' && (done || cell(values['done post']).toUpperCase() === 'DONE POST')) {
          mapped.status = 'DONE POST'
        }
      }
      const status = statusFrom ? statusFrom(values, mapped) : cell(values.status)
      const sortNo = (i * 10000) + (r - 1)
      out.push(rowRecord(
        sheet,
        periode,
        sortNo,
        username || mapped.username,
        status,
        { ...mapped, periode, periode_label: monthLabel(periode) },
        keyOf([sheet, periode, sortNo, username, link, mapped.tanggal, mapped.sample]),
      ))
    }
  }
  return out
}

function decodeHref(href) {
  return String(href || '').replace(/&amp;/g, '&').trim()
}

function isWebHref(href) {
  return /^https?:\/\//i.test(href)
}

export function normalizeLinkTitle(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/\.docx$/i, '')
    .replace(/^\[[^\]]+\]\s*/, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function hyperlinksByAddress(ws) {
  const map = {}
  if (!ws) return map
  for (const addr of Object.keys(ws)) {
    if (addr[0] === '!') continue
    const raw = ws[addr]?.l
    const href = decodeHref(raw?.Target || raw?.Rel?.Target)
    if (!isWebHref(href)) continue
    const loc = String(raw?.location || '').trim()
    map[addr] = loc && !href.includes('#') && !href.includes('gid=') ? `${href}#${loc}` : href
  }
  return map
}

export function attachLinkUrls(text, href, extraTitles = {}) {
  const raw = cell(text)
  if ((!raw || raw === '-') && href) return href || raw
  if (!raw || raw === '-') return raw
  const chunks = raw.split(/\n+/).map((part) => part.trim()).filter(Boolean)
  const used = new Set()
  const out = []
  for (const chunk of chunks) {
    const existing = chunk.match(/https?:\/\/[^\s]+/g) || []
    if (existing.length) {
      out.push(chunk)
      existing.forEach((url) => used.add(url))
      continue
    }
    const extra = extraTitles[normalizeLinkTitle(chunk)]
    const url = extra || (href && !used.has(href) ? href : '')
    if (url) {
      used.add(url)
      out.push(`${chunk}\n${url}`)
    } else {
      out.push(chunk)
    }
  }
  return out.join('\n\n')
}

function parseSimple(rows, { sheet, headerRow = 0, map, usernameKey, statusKey, skipEmpty }, ws) {
  const headers = (rows[headerRow] || []).map((value) => cell(value).toLowerCase())
  const hrefs = hyperlinksByAddress(ws)
  const out = []
  for (let r = headerRow + 1; r < rows.length; r += 1) {
    const line = rows[r] || []
    const raw = {}
    const linked = {}
    headers.forEach((header, col) => {
      if (!header) return
      raw[header] = line[col]
      linked[header] = hrefs[xlsx.utils.encode_cell({ r, c: col })] || ''
    })
    const fields = {}
    for (const [from, to] of Object.entries(map)) {
      const value = cell(raw[from])
      const href = linked[from]
      if (to === 'link' && sheet === 'mcn') {
        fields[to] = attachLinkUrls(value, href, SUSI_MCN_LINK_TITLES)
      } else if ((to === 'link' || to === 'notes' || to === 'pricelist') && href) {
        fields[to] = attachLinkUrls(value, href)
      } else {
        fields[to] = value
      }
    }
    if (fields.tanggal) fields.tanggal = parseDate(raw[mapInverse(map, 'tanggal')] || fields.tanggal) || fields.tanggal
    if (fields.date_deal) fields.date_deal = parseDate(raw[mapInverse(map, 'date_deal')] || fields.date_deal) || fields.date_deal
    const username = cell(raw[usernameKey] || fields.username || fields.mcn || fields.agensi || fields.konteks || fields.indikator)
    const status = cell(raw[statusKey] || fields.status)
    if (skipEmpty && !username) continue
    const sortNo = r - headerRow
    out.push(rowRecord(
      sheet,
      '',
      sortNo,
      username,
      status,
      fields,
      keyOf([sheet, sortNo, username, fields.link, fields.alasan, fields.konteks]),
    ))
  }
  return out
}

function mapInverse(map, target) {
  return Object.entries(map).find(([, value]) => value === target)?.[0]
}

function parseFacebook(rows) {
  const out = []
  const headerRow = rows[1] || []
  const starts = []
  for (let col = 0; col < headerRow.length; col += 1) {
    if (/^username$/i.test(cell(headerRow[col])) && /^no$/i.test(cell(headerRow[col - 1] || ''))) {
      starts.push(col - 1)
    }
  }
  for (const start of starts) {
    for (let r = 2; r < rows.length; r += 1) {
      const username = cell(rows[r]?.[start + 1])
      const link = cell(rows[r]?.[start + 2])
      const sample = cell(rows[r]?.[start + 3])
      if (!username && !link) continue
      const sortNo = Number(cell(rows[r]?.[start])) || (r - 1)
      out.push(rowRecord(
        'facebook',
        '',
        sortNo,
        username,
        '',
        { username, link, sample },
        keyOf(['facebook', start, sortNo, username, link]),
      ))
    }
  }
  return out
}

function parsePaid(rows) {
  const out = []
  for (let r = 2; r < rows.length; r += 1) {
    const username = cell(rows[r]?.[1])
    const take = parseBool(rows[r]?.[4])
    if (username || cell(rows[r]?.[2]) || cell(rows[r]?.[3])) {
      out.push(rowRecord(
        'paid',
        '2026-07-31',
        Number(cell(rows[r]?.[0])) || (r - 1),
        username,
        take == null ? '' : (take ? 'Take it' : 'Hold'),
        {
          username,
          rate: cell(rows[r]?.[2]),
          notes: cell(rows[r]?.[3]),
          take_it: take,
        },
        keyOf(['paid', username, cell(rows[r]?.[2]), cell(rows[r]?.[3])]),
      ))
    }
    const topUser = cell(rows[r]?.[7])
    if (topUser || cell(rows[r]?.[8])) {
      out.push(rowRecord(
        'paid_top',
        '',
        Number(cell(rows[r]?.[6])) || (r - 1),
        topUser,
        '',
        {
          username: topUser,
          alamat: cell(rows[r]?.[8]),
          ulang_tahun: cell(rows[r]?.[9]),
        },
        keyOf(['paid_top', topUser, cell(rows[r]?.[8])]),
      ))
    }
  }
  return out.filter((row) => row.username || row.fields.alamat || row.fields.notes || row.fields.rate)
}

function parseGraphene(rows) {
  return parseSimple(rows, {
    sheet: 'graphene',
    map: {
      'username': 'username',
      'kontak': 'kontak',
      'alamat': 'alamat',
      'platform': 'platform',
      'sample': 'sample',
      'diterima?': 'diterima',
    },
    usernameKey: 'username',
    statusKey: 'diterima?',
    skipEmpty: true,
  }).map((row) => {
    const accepted = parseBool(row.fields.diterima)
    return {
      ...row,
      status: accepted ? 'Diterima' : 'Belum',
      fields: { ...row.fields, diterima: accepted },
    }
  })
}

function parsePaidCon(rows) {
  const headerIdx = rows.findIndex((line) => cell(line?.[1]).toLowerCase() === 'username')
  if (headerIdx < 0) return []
  const out = []
  for (let r = headerIdx + 1; r < rows.length; r += 1) {
    const line = rows[r] || []
    const username = cell(line[1])
    if (!username) continue
    const fallback = computePaidCon({
      gmv_month_1: line[2],
      gmv_month_2: line[3],
      total_content: line[7],
      drive_sales: line[8],
    })
    const month = cell(line[20])
    const status = cell(line[15]) || fallback.status
    const fields = {
      username,
      month,
      gmv_month_1: Number.isFinite(Number(line[2])) ? Number(line[2]) : fallback.gmv_month_1,
      gmv_month_2: Number.isFinite(Number(line[3])) ? Number(line[3]) : fallback.gmv_month_2,
      total_gmv: Number.isFinite(Number(line[4])) ? Number(line[4]) : fallback.total_gmv,
      growth_gmv: Number.isFinite(Number(line[5])) ? Number(line[5]) : fallback.growth_gmv,
      gmv_stability_score: Number.isFinite(Number(line[6])) ? Number(line[6]) : fallback.gmv_stability_score,
      total_content: Number.isFinite(Number(line[7])) ? Number(line[7]) : fallback.total_content,
      drive_sales: Number.isFinite(Number(line[8])) ? Number(line[8]) : fallback.drive_sales,
      productive_rate: Number.isFinite(Number(line[9])) ? Number(line[9]) : fallback.productive_rate,
      avg_gmv_content: Number.isFinite(Number(line[10])) ? Number(line[10]) : fallback.avg_gmv_content,
      gmv_performance: cell(line[11]) || fallback.gmv_performance,
      productive_content: cell(line[12]) || fallback.productive_content,
      gmv_stability: cell(line[13]) || fallback.gmv_stability,
      total_pass: Number.isFinite(Number(line[14])) ? Number(line[14]) : fallback.total_pass,
      status,
      benchmark_level: cell(line[16]) || fallback.benchmark_level,
      offer_video: cell(line[17]) || fallback.offer_video,
      offer_live: cell(line[18]) || fallback.offer_live,
      notes: cell(line[19]) || fallback.notes,
      notes_auto: fallback.notes,
    }
    out.push(rowRecord(
      'paid_con',
      month,
      Number(line[0]) || (r - headerIdx),
      username,
      status,
      fields,
      keyOf(['paid_con', month, username, line[0]]),
    ))
  }
  return out
}

function parseBenchmark(rows) {
  const out = []
  for (let r = 1; r < rows.length; r += 1) {
    const indikator = cell(rows[r]?.[0])
    if (!indikator) continue
    out.push(rowRecord(
      'benchmark',
      '',
      r,
      indikator,
      cell(rows[r]?.[3]),
      {
        indikator,
        benchmark: cell(rows[r]?.[1]),
        level: cell(rows[r]?.[3]),
        offer_sow: cell(rows[r]?.[4]),
        reason: cell(rows[r]?.[5]),
      },
      keyOf(['benchmark', indikator]),
    ))
  }
  return out
}

function parseFormat(rows) {
  const out = []
  for (let r = 1; r < rows.length; r += 1) {
    const konteks = cell(rows[r]?.[0])
    const teks = cell(rows[r]?.[1])
    if (!konteks && !teks) continue
    out.push(rowRecord(
      'format',
      '',
      r,
      konteks,
      '',
      { konteks, teks },
      keyOf(['format', konteks]),
    ))
  }
  return out
}

export function parseSusiWorkbook(buffer) {
  const wb = xlsx.read(buffer, { type: 'buffer', cellDates: true })
  const rows = []
  rows.push(...parseMonthBlocks(sheetRows(wb, 'REACH OUT Q3 - Q4'), {
    sheet: 'reach_out',
    fieldMap: { username: 'username', kontak: 'kontak', tanggal: 'tanggal' },
    statusFrom: (values) => cell(values.status) || 'Reach',
  }))
  rows.push(...parseMonthBlocks(sheetRows(wb, 'DEALING Q3 - Q4'), {
    sheet: 'dealing',
    fieldMap: {
      username: 'username',
      'data pengiriman': 'data_pengiriman',
      sample: 'sample',
      sow: 'sow',
      tanggal: 'tanggal',
    },
  }))
  rows.push(...parseMonthBlocks(sheetRows(wb, 'LINK Q3 - Q4'), {
    sheet: 'link',
    fieldMap: {
      username: 'username',
      link: 'link',
      sample: 'sample',
      sow: 'sow',
      tanggal: 'tanggal',
    },
    statusFrom: (values, mapped) => mapped.status || (parseBool(values['done post']) ? 'DONE POST' : ''),
  }))
  rows.push(...parseSimple(sheetRows(wb, 'RECOVERY'), {
    sheet: 'recovery',
    map: { username: 'username', kontak: 'kontak', platform: 'platform', notes: 'notes' },
    usernameKey: 'username',
    skipEmpty: true,
  }))
  rows.push(...parseFacebook(sheetRows(wb, 'FACEBOOK')))
  rows.push(...parseGraphene(sheetRows(wb, 'GRAPHENE X GD')))
  rows.push(...parseSimple(sheetRows(wb, 'MCN'), {
    sheet: 'mcn',
    map: {
      mcn: 'mcn',
      'kontak official': 'kontak_official',
      pic: 'pic',
      progress: 'status',
      platform: 'platform',
      'paid / barter': 'paid_barter',
      'date deal': 'date_deal',
      sku: 'sku',
      link: 'link',
      'room campaign': 'room_campaign',
      notes: 'notes',
    },
    usernameKey: 'mcn',
    statusKey: 'progress',
    skipEmpty: true,
  }, wb.Sheets.MCN).map((row) => ({ ...row, username: row.fields.mcn || row.username, status: row.fields.status || row.status })))
  rows.push(...parseSimple(sheetRows(wb, 'CLIPPER'), {
    sheet: 'clipper',
    map: {
      'agensi / komunitas': 'agensi',
      'kontak & pic': 'pic',
      pricelist: 'pricelist',
      notes: 'notes',
      status: 'status',
    },
    usernameKey: 'agensi / komunitas',
    statusKey: 'status',
    skipEmpty: true,
  }, wb.Sheets.CLIPPER).map((row) => ({ ...row, username: row.fields.agensi || row.username })))
  rows.push(...parsePaidCon(sheetRows(wb, 'PAID CON')))
  rows.push(...parsePaid(sheetRows(wb, 'PAID')))
  rows.push(...parseBenchmark(sheetRows(wb, 'BENCHMARK')))
  rows.push(...parseSimple(sheetRows(wb, 'BLACKLIST'), {
    sheet: 'blacklist',
    map: { username: 'username', kontak: 'kontak', alasan: 'alasan', alamat: 'alamat' },
    usernameKey: 'username',
    skipEmpty: true,
  }))
  rows.push(...parseFormat(sheetRows(wb, 'FORMAT')))
  return rows.filter((row) => row.username || Object.values(row.fields || {}).some((value) => String(value || '').trim()))
}
