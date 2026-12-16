import { flushSync } from 'react-dom'
import { ease } from './motion'

let activeTransition = null

function farthestRadius(x, y) {
  const maxX = Math.max(x, window.innerWidth - x)
  const maxY = Math.max(y, window.innerHeight - y)
  return Math.hypot(maxX, maxY)
}

function fallbackTheme(setTheme, next) {
  const root = document.documentElement
  root.classList.add('theme-fallback')
  setTheme(next)
  window.setTimeout(() => root.classList.remove('theme-fallback'), 200)
}

export function applyThemeWithTransition(setTheme, next, event) {
  if (typeof document === 'undefined') {
    setTheme(next)
    return
  }

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const canVt = typeof document.startViewTransition === 'function'

  if (reduced || !canVt) {
    fallbackTheme(setTheme, next)
    return
  }

  if (activeTransition?.skipTransition) {
    try { activeTransition.skipTransition() } catch {}
  }

  const x = Number.isFinite(event?.clientX) ? event.clientX : window.innerWidth / 2
  const y = Number.isFinite(event?.clientY) ? event.clientY : window.innerHeight / 2
  const R = farthestRadius(x, y)

  let transition
  try {
    transition = document.startViewTransition(() => {
      flushSync(() => setTheme(next))
    })
  } catch {
    fallbackTheme(setTheme, next)
    return
  }
  activeTransition = transition

  transition.ready.then(() => {
    document.documentElement.animate(
      {
        clipPath: [
          `circle(0px at ${x}px ${y}px)`,
          `circle(${R}px at ${x}px ${y}px)`,
        ],
      },
      {
        duration: 500,
        easing: `cubic-bezier(${ease.inOut.join(',')})`,
        pseudoElement: '::view-transition-new(root)',
      },
    )
  }).catch(() => {})

  transition.finished.finally(() => {
    if (activeTransition === transition) activeTransition = null
  }).catch(() => {})
}
