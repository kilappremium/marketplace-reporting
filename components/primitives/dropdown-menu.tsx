'use client'

import * as React from 'react'

import { cn } from '@/lib/utils'

function DropdownMenu({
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
      <div
        role="menu"
        className="overlay-pop absolute right-0 top-[calc(100%+8px)] z-[300] min-w-[160px] overflow-hidden rounded-[var(--ds-radius-md)] border border-border bg-card py-1 text-card-foreground shadow-hairline"
      >
        {children}
      </div>
    </details>
  )
}

function DropdownMenuItem({
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      role="menuitem"
      className={cn(
        'flex w-full items-center px-3 py-2 text-left text-sm text-foreground hover:bg-secondary',
        className,
      )}
      {...props}
    />
  )
}

export { DropdownMenu, DropdownMenuItem }
