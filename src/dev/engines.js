// /dev · motorlar (Lu 2026-12-11): the fixed engine and the last four
// engines before it, each previewable full screen on the same seed.
// The past engines are frozen copies of src/bubble/core at that commit
// (src/dev/motorlar/<id>/, never edited); each loads only when chosen.
// Each is shown the way it was seen then (its own detail mode).
export const PAST_ENGINES = [
  {
    id: '2026-11-25-akis',
    name: 'dünkü genesis',
    note: '25 kasım · akış rejimleri · live',
    commit: '11f9df2',
    options: { detailMode: 'live' },
    load: () => import('./motorlar/2026-11-25-akis/bubbleExperience.js'),
  },
  {
    id: '2026-11-25-cesitlilik',
    name: 'çeşitlilik',
    note: '25 kasım · b1–b6 · flow-full',
    commit: '29d40f5',
    options: { detailMode: 'flow-full' },
    load: () => import('./motorlar/2026-11-25-cesitlilik/bubbleExperience.js'),
  },
  {
    id: '2026-11-25-yayin',
    name: 'berelax.space',
    note: '25 kasım · yayındaki · flow-full',
    commit: '0e0372b',
    options: { detailMode: 'flow-full' },
    load: () => import('./motorlar/2026-11-25-yayin/bubbleExperience.js'),
  },
  {
    id: '2026-10-18',
    name: 'ilk çekirdek',
    note: '18 ekim · 21 kasım’a kadar yayında',
    commit: '0ace843',
    options: {},
    load: () => import('./motorlar/2026-10-18/bubbleExperience.js'),
  },
]

export const pastEngine = (id) => PAST_ENGINES.find((engine) => engine.id === id)

// Creates a past engine on the canvas with this seed.
export async function createPastEngine(id, { canvas, seed }) {
  const engine = pastEngine(id)
  if (!engine) throw new Error(`no engine ${id}`)
  const { createBubbleExperience } = await engine.load()
  return createBubbleExperience({ canvas, seed, ...engine.options })
}
