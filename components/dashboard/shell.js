import { cn } from '../../lib/utils'

export function PageContainer({ className, children, ...props }) {
  return (
    <div className={cn('ds-page', className)} {...props}>
      {children}
    </div>
  )
}

export function SectionGrid({ className, featured, children, ...props }) {
  return (
    <div
      className={cn(featured ? 'report-featured' : 'ds-grid', className)}
      {...props}
    >
      {children}
    </div>
  )
}

export function DashboardCard({ className, children, ...props }) {
  return (
    <section className={cn('ds-card', className)} {...props}>
      {children}
    </section>
  )
}

export function CardHeader({ className, children, ...props }) {
  return (
    <header className={cn('ds-card-head', className)} {...props}>
      {children}
    </header>
  )
}

export function CardContent({ className, children, ...props }) {
  return (
    <div className={cn('ds-card-body', className)} {...props}>
      {children}
    </div>
  )
}

export function DataTableCard({ title, action, className, children, ...props }) {
  return (
    <section className={cn('ds-table-card', className)} {...props}>
      {(title || action) ? (
        <header className="ds-table-head">
          {title ? <h2 className="widget-title">{title}</h2> : null}
          {action}
        </header>
      ) : null}
      {children}
    </section>
  )
}
