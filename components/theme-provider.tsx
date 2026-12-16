'use client'

import * as React from 'react'
import { MotionConfig } from 'motion/react'
import { ThemeProvider as NextThemesProvider } from 'next-themes'
import { UndoProvider } from './undo-toast'

export function ThemeProvider({
  children,
  ...props
}: React.ComponentProps<typeof NextThemesProvider>) {
  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="dark"
      enableSystem
      disableTransitionOnChange
      scriptProps={{ suppressHydrationWarning: true }}
      {...props}
    >
      <MotionConfig reducedMotion="user">
        <UndoProvider>{children}</UndoProvider>
      </MotionConfig>
    </NextThemesProvider>
  )
}
