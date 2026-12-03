export function SubtleNumberDisplay({ value, className = '' }) {
  return (
    <span key={String(value)} className={`kpi-number subtle-number ${className}`.trim()}>
      {value}
    </span>
  )
}
