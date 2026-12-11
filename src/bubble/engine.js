// The approved engine: the one door every bubble surface comes through
// (Lu 2026-12-11: "motor onaylanınca her yerde o motora geçilsin").
//
// Every page that shows a bubble imports createBubble from here, never a core
// file and never a copy: site (Bubble Genesis), /dev, the card (src/card), the
// iOS profile preview (ios/preview-web). When Lu approves a new engine, it lands
// in src/bubble/core on main and every surface draws it on the next build; no
// page is wired by hand. Past engines exist only in /dev's "motorlar"
// comparison (src/dev/motorlar), opened when chosen there.
// tests/bubble-approved-engine.test.mjs keeps it so.
//
// The engine draws darkbubble on a dark page and lightbubble on a light one
// (<html data-tema="acik">), theme.js.
export { createBubbleExperience as createBubble } from './core/bubbleExperience.js'
export { DARK_BUBBLE, LIGHT_BUBBLE, bubbleForTheme } from './core/theme.js'

export const APPROVED_ENGINE = Object.freeze({
  name: 'darkbubble 1.0 / lightbubble 1.0',
  approved: '2026-12-11',
  detailMode: 'flow-full',
})
