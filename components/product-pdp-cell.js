'use client'
import { ui } from './ui'

/** Product thumbnail, name and SKU line; links to the product page when known. */
export function ProductPdpCell({ item }) {
  const skuLine = item.variant
    ? `SKU: ${item.sku || '—'} · ${item.variant}`
    : item.sku
      ? `SKU: ${item.sku}`
      : ''
  const inner = (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, maxWidth: 420, width: '100%' }}>
      <div className="product-thumb" style={{
        width: 56,
        height: 56,
        borderRadius: 8,
        overflow: 'hidden',
        flex: '0 0 56px',
      }}>
        {item.image ? (
          <img
            src={item.image}
            alt={item.name || ''}
            referrerPolicy="no-referrer"
            style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
          />
        ) : null}
      </div>
      <div style={{ minWidth: 0 }}>
        <p style={{
          margin: 0,
          fontWeight: 500,
          color: ui.ink,
          fontSize: 13,
          lineHeight: 1.35,
          display: '-webkit-box',
          WebkitLineClamp: 2,
          WebkitBoxOrient: 'vertical',
          overflow: 'hidden',
        }}>{item.name || '—'}</p>
        {skuLine ? (
          <p style={{ margin: '3px 0 0', fontSize: 11, color: ui.faint, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {skuLine}
          </p>
        ) : null}
      </div>
    </div>
  )
  if (!item.pdpUrl) return inner
  return (
    <a
      href={item.pdpUrl}
      target="_blank"
      rel="noreferrer"
      style={{ textDecoration: 'none', color: 'inherit', display: 'inline-block' }}
    >
      {inner}
    </a>
  )
}
