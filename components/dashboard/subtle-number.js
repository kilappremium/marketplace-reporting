'use client'

import { AnimatedNumber } from '../animated-number'

export function SubtleNumberDisplay({ value, className = '', delay = 0 }) {
  return <AnimatedNumber value={value} className={`subtle-number ${className}`.trim()} delay={delay} />
}
