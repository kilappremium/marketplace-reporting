'use client'

const DONUT_SIZE = 220
const DONUT_STROKE = 24
const DONUT_GAP = 6
const DONUT_RADIUS = (DONUT_SIZE - DONUT_STROKE) / 2
const DONUT_LENGTH = 2 * Math.PI * DONUT_RADIUS
// Shortest drawn slice, so a tiny non-zero share is still visible.
const DONUT_MIN_LENGTH = 3

function ringPoint(radius, angle) {
  const centre = DONUT_SIZE / 2
  return `${(centre + radius * Math.cos(angle)).toFixed(3)} ${(centre + radius * Math.sin(angle)).toFixed(3)}`
}

/**
 * Ring segment centred at `midLen` (px along the ring's centre line),
 * `visibleLen` px long. The outline is inset by `corner` on every side and
 * then stroked 2 * corner wide with round joins, which rounds each corner
 * by `corner`. At corner = half the ring width the inset outline collapses
 * to the centre line, giving fully round ends.
 */
function segmentPath(midLen, visibleLen, corner) {
  const halfSpan = Math.max(0, visibleLen / 2 - corner) / DONUT_RADIUS
  const mid = midLen / DONUT_RADIUS
  const start = mid - halfSpan
  const end = mid + halfSpan
  const halfWidth = Math.max(0, DONUT_STROKE / 2 - corner)
  const outer = DONUT_RADIUS + halfWidth
  const inner = DONUT_RADIUS - halfWidth
  const large = end - start > Math.PI ? 1 : 0
  return [
    `M ${ringPoint(outer, start)}`,
    `A ${outer.toFixed(3)} ${outer.toFixed(3)} 0 ${large} 1 ${ringPoint(outer, end)}`,
    `L ${ringPoint(inner, end)}`,
    `A ${inner.toFixed(3)} ${inner.toFixed(3)} 0 ${large} 0 ${ringPoint(inner, start)}`,
    'Z',
  ].join(' ')
}

/**
 * Ring of rounded, gapped segments with an open centre for `children`.
 * slices: [{ id, value, color }]. `highlight` fades every other slice.
 * Slice handlers are optional and mouse only; pair them with real buttons
 * (a legend) for keyboard access, the ring itself is hidden from the a11y tree.
 */
export function DonutRing({
  slices = [],
  highlight = null,
  label,
  className = '',
  onSliceEnter,
  onSliceLeave,
  onSliceClick,
  children,
}) {
  const total = slices.reduce((sum, slice) => sum + (Number(slice.value) || 0), 0)
  const interactive = Boolean(onSliceClick)

  let acc = 0
  const arcs = total > 0 ? slices.map((slice) => {
    const value = Number(slice.value) || 0
    const startLen = (acc / total) * DONUT_LENGTH
    acc += value
    const arcLen = (value / total) * DONUT_LENGTH
    const whole = arcLen >= DONUT_LENGTH - 0.5
    // Every slice is the same shape: a ring segment with rounded corners.
    // The corner radius is half the ring width, or half the slice when the
    // slice is shorter than that, so small shares stay rounded at true size.
    const visibleLen = Math.max(arcLen - DONUT_GAP, DONUT_MIN_LENGTH)
    const corner = Math.min(DONUT_STROKE / 2, visibleLen / 2)
    return {
      id: slice.id,
      color: slice.color,
      faded: Boolean(highlight) && slice.id !== highlight,
      whole,
      visible: value > 0,
      corner,
      path: whole ? '' : segmentPath(startLen + arcLen / 2, visibleLen, corner),
    }
  }) : []

  return (
    <div className={`gmv-donut gmv-donut-live${className ? ` ${className}` : ''}`} role="img" aria-label={label}>
      <svg className="gmv-donut-svg" viewBox={`0 0 ${DONUT_SIZE} ${DONUT_SIZE}`} aria-hidden="true" focusable="false">
        {arcs.map((arc) => {
          if (!arc.visible) return null
          const shared = {
            className: `gmv-donut-arc${arc.faded ? ' is-faded' : ''}${interactive ? ' is-interactive' : ''}`,
            style: { stroke: arc.color, fill: arc.whole ? 'none' : arc.color },
            onMouseEnter: onSliceEnter ? () => onSliceEnter(arc.id) : undefined,
            onMouseLeave: onSliceLeave ? () => onSliceLeave(arc.id) : undefined,
            onClick: onSliceClick ? () => onSliceClick(arc.id) : undefined,
          }
          return arc.whole ? (
            <circle
              key={arc.id}
              {...shared}
              cx={DONUT_SIZE / 2}
              cy={DONUT_SIZE / 2}
              r={DONUT_RADIUS}
              strokeWidth={DONUT_STROKE}
            />
          ) : (
            <path
              key={arc.id}
              {...shared}
              d={arc.path}
              strokeWidth={(arc.corner * 2).toFixed(3)}
              strokeLinejoin="round"
            />
          )
        })}
      </svg>
      <div className="gmv-donut-hole gmv-donut-center">{children}</div>
    </div>
  )
}
