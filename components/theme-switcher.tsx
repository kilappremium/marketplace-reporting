'use client'

import * as React from 'react'
import { useTheme } from 'next-themes'
import { motion } from 'motion/react'
import { Monitor, Moon, Sun } from 'lucide-react'
import { pressProps, spring } from '@/lib/motion'
import { PRESSABLE_CLASS } from '@/components/motion-ui'
import { applyThemeWithTransition } from '@/lib/theme-transition'

const OPTIONS = [
  { value: 'light', label: 'Terang', Icon: Sun },
  { value: 'dark', label: 'Gelap', Icon: Moon },
  { value: 'system', label: 'Sistem', Icon: Monitor },
] as const

export function ThemeSwitcher() {
  const { theme, setTheme } = useTheme()
  const [mounted, setMounted] = React.useState(false)

  React.useEffect(() => {
    setMounted(true)
  }, [])

  if (!mounted) {
    return <div className="theme-switcher-slot" aria-hidden="true" />
  }

  return (
    <div className="theme-switcher" role="group" aria-label="Tema tampilan">
      {OPTIONS.map(({ value, label, Icon }) => {
        const pressed = theme === value
        return (
          <motion.button
            key={value}
            type="button"
            className={`theme-switcher-btn ${PRESSABLE_CLASS}`}
            aria-label={label}
            aria-pressed={pressed}
            onClick={(event) => {
              if (theme === value) return
              applyThemeWithTransition(setTheme, value, event)
            }}
            {...pressProps('icon')}
          >
            {pressed ? (
              <motion.span
                layoutId="tab-theme"
                className="theme-switcher-indicator"
                transition={spring.snappy}
              />
            ) : null}
            <Icon size={14} strokeWidth={2.1} />
          </motion.button>
        )
      })}
    </div>
  )
}
