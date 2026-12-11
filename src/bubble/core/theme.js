// The two bubbles (Lu 2026-12-11, locked): only the current engine, in two
// looks bound to the page's theme. Wherever a bubble is used, a dark page
// shows darkbubble 1.0 and a light page lightbubble 1.0. Nothing else.
//   darkbubble 1.0  — the current core as it draws on dark.
//   lightbubble 1.0 — the same frame repainted with K4 renkli kenar
//                     (LIGHT_LOOKS.kenarRenkli, Lu 2026-12-07).
// The page says its theme the way the shells already do: <html data-tema="acik">
// (iOS card shell, card.css, /dev) or ?tema=acik. Anything else is dark.
//
// Presentation only: this reads the page's theme attribute, nothing else, and
// writes nothing (no genome, seed, bubble id, storage or network).
import { LIGHT_LOOKS } from './lightGround.js'

export const DARK_BUBBLE = Object.freeze({ id: 'darkbubble', version: '1.0', name: 'darkbubble 1.0' })
export const LIGHT_BUBBLE = Object.freeze({ id: 'lightbubble', version: '1.0', name: 'lightbubble 1.0', look: LIGHT_LOOKS.kenarRenkli })

export const bubbleForTheme = (light) => (light ? LIGHT_BUBBLE : DARK_BUBBLE)

function query(name) {
  try {
    return new URLSearchParams(location.search).get(name)
  } catch {
    return null
  }
}

export function pageIsLight() {
  if (typeof document === 'undefined') return false
  return document.documentElement.dataset.tema === 'acik' || query('tema') === 'acik'
}

// Calls onChange(light) now and whenever <html data-tema> changes.
// Returns a stop function.
export function followPageTheme(onChange) {
  if (typeof document === 'undefined') return () => {}
  let last = pageIsLight()
  onChange(last)
  const observer = new MutationObserver(() => {
    const now = pageIsLight()
    if (now !== last) onChange((last = now))
  })
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-tema'] })
  return () => observer.disconnect()
}
