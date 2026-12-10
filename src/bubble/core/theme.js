// Light mode for every bubble surface, from one place (2026-12-10).
// The page says its theme the way the shells already do: <html data-tema="acik">
// (iOS card shell, card.css) or ?tema=acik. The bubble then draws with the
// light look Lu chose (LIGHT_LOOKS.kenarRenkli, lightGround.js).
//
// Behind a flag, off by default: nothing changes until Lu approves. Turn it on
// for a test with ?acikBaloncuk=1 or localStorage 'berelax.acikBaloncuk' = '1'.
//
// Presentation only: this reads the page's theme attribute, nothing else, and
// writes nothing (no genome, seed, bubble id, storage or network).
export const LIGHT_BUBBLE_FLAG = 'berelax.acikBaloncuk'

function query(name) {
  try {
    return new URLSearchParams(location.search).get(name)
  } catch {
    return null
  }
}

export function lightBubbleEnabled() {
  if (query('acikBaloncuk') === '1') return true
  try {
    return localStorage.getItem(LIGHT_BUBBLE_FLAG) === '1'
  } catch {
    return false
  }
}

export function pageIsLight() {
  if (typeof document === 'undefined') return false
  return document.documentElement.dataset.tema === 'acik' || query('tema') === 'acik'
}

// Calls onChange(light) now and whenever <html data-tema> changes.
// Returns a stop function. Does nothing while the flag is off.
export function followPageTheme(onChange) {
  if (typeof document === 'undefined' || !lightBubbleEnabled()) return () => {}
  let last = pageIsLight()
  onChange(last)
  const observer = new MutationObserver(() => {
    const now = pageIsLight()
    if (now !== last) onChange((last = now))
  })
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-tema'] })
  return () => observer.disconnect()
}
