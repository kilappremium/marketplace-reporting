'use client'

import { Button } from '../primitives/button'
import { Card } from '../primitives/card'
import { Input } from '../primitives/input'
import { Label } from '../primitives/label'
import { Skeleton } from '../primitives/skeleton'
import { ExportMenu } from '../ExportButtons'
import { cn } from '../../lib/utils'
import { KpiCard } from '../dashboard/kpi-card'
import { FilterPill } from '../motion-ui'

export { FilterPill }

export function SectionCard({ className, children, ...props }) {
  return (
    <Card
      className={cn(
        'rounded-2xl border-border bg-card text-card-foreground shadow-card',
        className,
      )}
      {...props}
    >
      {children}
    </Card>
  )
}

export function DateField({ id, label, className, ...props }) {
  return (
    <div className="filter-date-field">
      {label ? (
        <Label htmlFor={id} className="filter-date-prefix">
          {label}
        </Label>
      ) : null}
      <Input
        id={id}
        type="date"
        className={cn('h-9 w-[136px] rounded-[var(--radius-md)] bg-card text-xs', className)}
        {...props}
      />
    </div>
  )
}

export function FilterSelect({ id, label, children, ref, ...props }) {
  return (
    <div className="flex items-center gap-2">
      <Label htmlFor={id} className="whitespace-nowrap text-xs font-semibold text-muted-foreground">
        {label}
      </Label>
      <select
        id={id}
        ref={ref}
        className="h-9 rounded-[var(--radius-md)] border border-input bg-card px-3 text-xs text-foreground"
        {...props}
      >
        {children}
      </select>
    </div>
  )
}

export function DashStat({ icon, label, value, growth, days, href }) {
  return (
    <KpiCard
      icon={icon}
      label={label}
      value={value}
      growth={growth}
      days={days}
      href={href}
    />
  )
}

export function ExportActions({ filename, columns, rows, sheets, disabled }) {
  return (
    <ExportMenu
      filename={filename}
      columns={columns}
      rows={rows}
      sheets={sheets}
      disabled={disabled}
    />
  )
}

export function DashSkeleton() {
  return (
    <div role="status" aria-live="polite">
      <p className="sr-only">Memuat ringkasan semua channel</p>
      <div className="kpi-grid kpi-grid-4">
        {Array.from({ length: 7 }).map((_, index) => (
          <div key={index} className="dash-kpi kpi-tile skel-kpi" aria-hidden="true">
            <span className="skel skel-kpi-label" />
            <span className="skel skel-kpi-value" />
            <span className="skel skel-kpi-meta" />
          </div>
        ))}
      </div>
      <div className="report-featured">
        <Skeleton className="min-h-[176px] rounded-[var(--radius-card)]" />
        <Skeleton className="min-h-[176px] rounded-[var(--radius-card)]" />
      </div>
      <Skeleton className="mt-4 min-h-[320px] rounded-[var(--radius-card)]" />
    </div>
  )
}

export { Button }
