import * as React from 'react'

import { cn } from '@/lib/utils'

function Tooltip({
  content,
  children,
  className,
}: {
  content: React.ReactNode
  children: React.ReactNode
  className?: string
}) {
  return (
    <span className={cn('group relative inline-flex', className)}>
      {children}
      <span
        role="tooltip"
        className="pointer-events-none absolute bottom-[calc(100%+8px)] left-1/2 z-[400] -translate-x-1/2 whitespace-nowrap rounded-[var(--ds-radius-sm)] border border-border bg-card px-2.5 py-1 text-xs font-semibold text-card-foreground opacity-0 shadow-hairline transition-opacity duration-180 group-hover:opacity-100 group-focus-within:opacity-100"
      >
        {content}
      </span>
    </span>
  )
}

export { Tooltip }
