'use client'
import { useEffect, useState } from 'react'
import { shopeeVideoWatchUrl } from '../../lib/shopeeVideo'

function isSocial(channel) {
  return channel === 'Instagram' || channel === 'Facebook'
}

function watchUrl(row) {
  if (row?.watch_url) return row.watch_url
  return shopeeVideoWatchUrl(row)
}

function coverUrl(row) {
  if (row?.cover_url) return row.cover_url
  if (!row?.content_id || row.channel === 'LiveStreaming') return ''
  const params = new URLSearchParams({
    content_id: String(row.content_id),
    username: String(row.affiliate_username || ''),
  })
  return `/api/shopee-video-cover?${params.toString()}`
}

function profileUrl(row) {
  const user = String(row?.affiliate_username || '').trim()
  if (!user) return ''
  return `https://shopee.co.id/${encodeURIComponent(user)}`
}

function avatarColor(name) {
  const colors = ['var(--accent-primary)', 'var(--accent-hover)', 'var(--status-positive)', 'var(--status-warning)', 'var(--accent-hover)', 'var(--status-positive)']
  const value = String(name || '')
  let hash = 0
  for (let i = 0; i < value.length; i += 1) hash = (hash + value.charCodeAt(i)) % colors.length
  return colors[hash]
}

export function fmtAmsShort(value) {
  const n = Number(value)
  if (!Number.isFinite(n)) return '-'
  if (n === 0) return '0'
  if (Math.abs(n) >= 1_000_000) {
    const v = n / 1_000_000
    return `${v.toLocaleString('id-ID', { maximumFractionDigits: 1 })}JT`
  }
  if (Math.abs(n) >= 1000) {
    const v = n / 1000
    return `${v.toLocaleString('id-ID', { maximumFractionDigits: Number.isInteger(v) ? 0 : 1 })}RB`
  }
  return n.toLocaleString('id-ID', { maximumFractionDigits: 0 })
}

function fmtPosted(row) {
  const ts = Number(row?.post_time) || 0
  const date = ts ? new Date(ts * 1000) : (row?.posted_at ? new Date(`${row.posted_at}T00:00:00+07:00`) : null)
  if (!date || Number.isNaN(date.getTime())) return '-'
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date)
  const pick = (type) => parts.find((part) => part.type === type)?.value || ''
  const time = ts ? ` ${pick('hour')}:${pick('minute')}:${pick('second')}` : ''
  return `${pick('day')}-${pick('month')}-${pick('year')}${time}`
}

function salesPerMill(row) {
  const views = Number(row?.views) || 0
  const sales = Number(row?.sales) || 0
  if (views <= 0) return 0
  return sales / (views / 1000)
}

function productItems(row) {
  const list = row?.item_list || row?.items || row?.product_list || []
  if (Array.isArray(list) && list.length) {
    return list.map((item) => ({
      name: item.item_name || item.name || item.product_name || 'Produk',
      sales: item.sales,
      items_sold: item.items_sold ?? item.qty ?? item.gross_item_sold,
      image: item.image_url || item.image || '',
    }))
  }
  const names = String(row?.product || '')
    .split(/\n+/)
    .map((part) => part.trim())
    .filter(Boolean)
  return names.map((name) => ({ name, sales: null, items_sold: null, image: '' }))
}

function Preview({ row }) {
  const src = coverUrl(row)
  const [failed, setFailed] = useState(!src)
  useEffect(() => {
    setFailed(!src)
  }, [src, row?.id, row?.content_id])
  const label = row.channel === 'Instagram' ? 'IG' : row.channel === 'Facebook' ? 'f' : row.channel === 'LiveStreaming' ? 'LIVE' : '▶'
  return (
    <div className="content-detail-preview" style={{
      background: 'var(--kilap-purple-dark)',
      position: 'relative',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
    }}>
      {!failed && src ? (
        <img
          src={src}
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
        />
      ) : (
        <div style={{
          width: '100%',
          height: '100%',
          minHeight: 480,
          background: 'var(--kilap-purple-dark)',
          color: 'var(--primary-foreground)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 24,
          textAlign: 'center',
          gap: 12,
        }}>
          <div style={{
            width: 56,
            height: 56,
            borderRadius: '50%',
            border: '2px solid rgba(255,255,255,.85)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 22,
            fontWeight: 600,
          }}>
            {label}
          </div>
          <div style={{ fontSize: 14, fontWeight: 600, lineHeight: 1.4, maxHeight: 120, overflow: 'hidden' }}>
            {row.content_title && row.content_title !== '--' ? row.content_title : 'Preview konten'}
          </div>
        </div>
      )}
      <div style={{
        position: 'absolute',
        inset: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        pointerEvents: 'none',
        background: 'linear-gradient(180deg, transparent 55%, rgba(0,0,0,.35))',
      }}>
        <div style={{
          width: 54,
          height: 54,
          borderRadius: '50%',
          background: 'rgba(0,0,0,.45)',
          color: 'var(--primary-foreground)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: 22,
          paddingLeft: 3,
        }}>▶</div>
      </div>
    </div>
  )
}

function Metric({ label, value }) {
  return (
    <div>
      <div style={{ fontSize: 11, color: 'var(--accent-primary)', marginBottom: 4 }}>{label}</div>
      <div style={{ fontSize: 16, fontWeight: 600, color: 'var(--text-primary)' }}>{value}</div>
    </div>
  )
}

export default function ContentDetailModal({ rows, index, onClose, onIndex }) {
  const row = rows?.[index]
  useEffect(() => {
    if (!row) return undefined
    function onKey(event) {
      if (event.key === 'Escape') onClose()
      if (event.key === 'ArrowRight' && index < rows.length - 1) onIndex(index + 1)
      if (event.key === 'ArrowLeft' && index > 0) onIndex(index - 1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [row, index, rows, onClose, onIndex])

  if (!row) return null
  const name = row.affiliate_name || row.affiliate_username || '-'
  const user = row.affiliate_username || ''
  const url = watchUrl(row)
  const profile = profileUrl(row)
  const products = productItems(row)
  const advertised = Boolean(row.advertised || row.sedang_diiklankan)

  return (
    <div
      className="overlay-enter content-detail-overlay"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 80,
        background: 'rgba(17, 24, 39, 0.45)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <div
        className="modal-enter content-detail-modal"
        onClick={(event) => event.stopPropagation()}
        style={{
          display: 'flex',
          background: 'var(--bg-surface)',
          borderRadius: 12,
          boxShadow: '0 24px 64px rgba(0,0,0,.28)',
          position: 'relative',
        }}
      >
        <Preview row={row} />
        <div style={{
          flex: 1,
          minWidth: 0,
          padding: '18px 20px 16px',
          overflow: 'auto',
          position: 'relative',
          borderRadius: '0 12px 12px 0',
          maxHeight: '90vh',
        }}>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            style={{
              position: 'absolute',
              top: 10,
              right: 10,
              border: 'none',
              background: 'transparent',
              color: 'var(--accent-primary)',
              fontSize: 22,
              cursor: 'pointer',
              lineHeight: 1,
            }}
          >
            ×
          </button>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, paddingRight: 28 }}>
            <div style={{
              width: 40,
              height: 40,
              borderRadius: '50%',
              background: avatarColor(name),
              color: 'var(--primary-foreground)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 600,
              flexShrink: 0,
            }}>
              {String(name).charAt(0).toUpperCase()}
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 600, color: 'var(--text-primary)', lineHeight: 1.25 }}>{name}</div>
              {user ? <div style={{ fontSize: 12, color: 'var(--accent-primary)', marginTop: 2 }}>{user}</div> : null}
            </div>
            {profile ? (
              <a
                href={profile}
                target="_blank"
                rel="noreferrer"
                style={{
                  border: '1px solid var(--accent-primary)',
                  color: 'var(--accent-primary)',
                  borderRadius: 6,
                  padding: '6px 10px',
                  fontSize: 12,
                  fontWeight: 600,
                  textDecoration: 'none',
                  whiteSpace: 'nowrap',
                }}
              >
                Kerja Sama
              </a>
            ) : null}
          </div>

          <p style={{
            margin: '12px 0 8px',
            fontSize: 13,
            lineHeight: 1.5,
            color: 'var(--text-primary)',
            whiteSpace: 'pre-wrap',
          }}>
            {row.content_title && row.content_title !== '--' ? row.content_title : 'Tidak ada caption.'}
          </p>
          <div style={{ fontSize: 12, color: 'var(--accent-primary)' }}>
            Diposting pada: {fmtPosted(row)}
          </div>
          {url ? (
            <a
              href={url}
              target="_blank"
              rel="noreferrer"
              style={{ display: 'inline-block', marginTop: 6, fontSize: 12, color: 'var(--accent-hover)', fontWeight: 600 }}
            >
              Original URL
            </a>
          ) : null}

          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            marginTop: 16,
            paddingBottom: 8,
            borderBottom: '1px solid var(--border-subtle)',
          }}>
            <span style={{
              fontSize: 13,
              fontWeight: 600,
              color: 'var(--accent-primary)',
              borderBottom: '2px solid var(--accent-primary)',
              paddingBottom: 7,
            }}>
              Performa
            </span>
            {advertised ? (
              <span style={{
                fontSize: 11,
                fontWeight: 600,
                color: 'var(--status-positive)',
                background: 'var(--status-positive-bg)',
                borderRadius: 8,
                padding: '3px 8px',
              }}>
                Sedang Diiklankan
              </span>
            ) : null}
          </div>

          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 110px), 1fr))',
            gap: '16px 12px',
            padding: '14px 0 8px',
          }}>
            <Metric label="Dilihat" value={fmtAmsShort(row.views)} />
            <Metric label={isSocial(row.channel) ? 'Reaksi' : 'Suka'} value={fmtAmsShort(row.likes)} />
            <Metric label="Komentar" value={fmtAmsShort(row.comments)} />
            <Metric label="Penjualan(Rp)" value={fmtAmsShort(row.sales)} />
            <Metric label="Pesanan" value={fmtAmsShort(row.orders)} />
            <Metric label="Produk Terjual" value={fmtAmsShort(row.items_sold)} />
            <Metric label="Penjualan Per Mill(Rp)" value={fmtAmsShort(salesPerMill(row))} />
          </div>

          <div style={{ marginTop: 8, fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>Produk</div>
          <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 10 }}>
            {products.length === 0 ? (
              <div style={{ fontSize: 12, color: 'var(--accent-primary)' }}>
                {Number(row.products) > 0 ? `${fmtAmsShort(row.products)} produk tertaut` : 'Tidak ada rincian produk.'}
              </div>
            ) : products.map((item, idx) => (
              <div key={`${item.name}-${idx}`} style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                <div style={{
                  width: 40,
                  height: 40,
                  borderRadius: 6,
                  background: '#FFF7ED',
                  border: '1px solid #FFEDD5',
                  overflow: 'hidden',
                  flexShrink: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'var(--text-secondary)',
                  fontSize: 11,
                  fontWeight: 600,
                }}>
                  {item.image ? (
                    <img src={item.image} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  ) : 'KP'}
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{
                    fontSize: 12,
                    fontWeight: 600,
                    color: 'var(--text-primary)',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    maxWidth: 280,
                  }}>
                    {item.name}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--accent-primary)', marginTop: 2 }}>
                    {item.sales != null ? `Penjualan: Rp${fmtAmsShort(item.sales)}` : 'Penjualan: -'}
                    {' · '}
                    {item.items_sold != null ? `Produk Terjual: ${fmtAmsShort(item.items_sold)}` : 'Produk Terjual: -'}
                  </div>
                </div>
              </div>
            ))}
          </div>

          {url ? (
            <a
              href={url}
              target="_blank"
              rel="noreferrer"
              style={{
                display: 'block',
                marginTop: 16,
                textAlign: 'center',
                background: 'var(--accent-primary)',
                color: 'var(--primary-foreground)',
                borderRadius: 8,
                padding: '10px 14px',
                fontSize: 13,
                fontWeight: 600,
                textDecoration: 'none',
              }}
            >
              {isSocial(row.channel) ? 'Lihat Iklan' : row.channel === 'LiveStreaming' ? 'Lihat Live' : 'Lihat Video'}
            </a>
          ) : null}
        </div>

        {index < rows.length - 1 ? (
          <button
            type="button"
            onClick={() => onIndex(index + 1)}
            aria-label="Konten berikutnya"
            style={{
              position: 'absolute',
              right: -18,
              top: '50%',
              transform: 'translateY(-50%)',
              width: 36,
              height: 36,
              borderRadius: '50%',
              border: 'none',
              background: 'var(--bg-surface)',
              boxShadow: '0 4px 16px rgba(0,0,0,.18)',
              cursor: 'pointer',
              fontSize: 18,
              color: 'var(--text-secondary)',
            }}
          >
            ›
          </button>
        ) : null}
        {index > 0 ? (
          <button
            type="button"
            onClick={() => onIndex(index - 1)}
            aria-label="Konten sebelumnya"
            style={{
              position: 'absolute',
              left: -18,
              top: '50%',
              transform: 'translateY(-50%)',
              width: 36,
              height: 36,
              borderRadius: '50%',
              border: 'none',
              background: 'var(--bg-surface)',
              boxShadow: '0 4px 16px rgba(0,0,0,.18)',
              cursor: 'pointer',
              fontSize: 18,
              color: 'var(--text-secondary)',
            }}
          >
            ‹
          </button>
        ) : null}
      </div>
    </div>
  )
}
