export const spring = {
  snappy: { type: 'spring', stiffness: 500, damping: 35, mass: 0.8 },
  smooth: { type: 'spring', stiffness: 300, damping: 30 },
  bouncy: { type: 'spring', stiffness: 420, damping: 18 },
} as const

export const ease = {
  out: [0.22, 1, 0.36, 1],
  inOut: [0.65, 0, 0.35, 1],
} as const

export const dur = { fast: 0.15, base: 0.25, slow: 0.5 } as const

export const counter = { first: 0.7, next: 0.5 } as const

export const pressScale = {
  button: 0.97,
  icon: 0.92,
} as const

export function pressProps(kind: keyof typeof pressScale = 'button') {
  return {
    whileTap: { scale: pressScale[kind], transition: spring.snappy },
    transition: spring.bouncy,
  }
}
