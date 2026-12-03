export function FilterToolbar({ children, className = '', stacked = false }) {
  return (
    <div className={`filter-toolbar${stacked ? ' is-stacked' : ''} ${className}`.trim()}>
      {children}
    </div>
  )
}

export function FilterToolbarRow({ children, className = '' }) {
  return (
    <div className={`filter-toolbar-row ${className}`.trim()}>
      {children}
    </div>
  )
}

export function FilterCluster({ label, children, className = '' }) {
  return (
    <div className={`filter-cluster ${className}`.trim()}>
      {label ? <span className="filter-cluster-label">{label}</span> : null}
      <div className="filter-cluster-body">{children}</div>
    </div>
  )
}

export function ChannelSegment({ children, label = 'Channel' }) {
  return (
    <div className="channel-seg" role="group" aria-label={label}>
      {children}
    </div>
  )
}

export function FilterInlineField({ id, label, children }) {
  return (
    <div className="filter-inline-field">
      {label ? (
        <label htmlFor={id} className="filter-date-prefix">{label}</label>
      ) : null}
      {children}
    </div>
  )
}
