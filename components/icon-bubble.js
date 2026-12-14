const STROKE = 1.75

const SIZE = {
  kpi: 16,
  nav: 18,
  page: 20,
}

export function KilapIcon({ icon: Icon, tone = 'kpi', className }) {
  if (!Icon) return null
  return (
    <Icon
      size={SIZE[tone] || SIZE.kpi}
      strokeWidth={STROKE}
      absoluteStrokeWidth
      className={className}
    />
  )
}

export function IconBubble({ icon: Icon, tone = 'kpi' }) {
  if (!Icon) return null
  const mark = tone === 'page' ? 'page' : 'kpi'
  return (
    <span className={`icon-mark icon-mark-${mark}`} aria-hidden="true">
      <KilapIcon icon={Icon} tone={mark} />
    </span>
  )
}
