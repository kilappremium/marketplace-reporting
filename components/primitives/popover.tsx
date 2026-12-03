'use client'

import * as React from 'react'

import { cn } from '@/lib/utils'

function Popover({
  trigger,
  children,
  className,
}: {
  trigger: React.ReactNode
  children: React.ReactNode
  className?: string
}) {
  return (
    <details className={cn('relative inline-block', className)}>
      <summary className="list-none cursor-pointer [&::-webkit-details-marker]:hidden">
        {trigger}
      </summary>
      <div className="absolute left-0 top-[calc(100%+8px)] z-[300] min-w-[180px] rounded-[var(--ds-radius-md)] border border-border bg-card p-3 text-card-foreground shadow-hairline">
        {children}
      </div>
    </details>
  )
}

export { Popover }
