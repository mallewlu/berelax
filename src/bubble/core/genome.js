// Bubble genome: the conditions a bubble was born in. A real bubble's look and
// behaviour follow from its soap mix, the air it floats in and how it was
// blown. Each bubble draws nine hidden birth conditions from its seed and
// derives ~30 visible traits from them through simple physical relations,
// each with its own small independent variation. Correlations stay physical
// (glycerin: thicker, slower, longer-lived), so every combination is a
// believable bubble. Rare traits emerge from the tails of the conditions
// (a strong temperature difference raises a lasting vortex), never from
// "more colours". Same seed, same bubble, on every device.

// 64-bit seeds (16 hex chars) keep collisions negligible for billions of
// bubbles; any string works as a seed.
export function newSeed() {
  const words = crypto.getRandomValues(new Uint32Array(2))
  return Array.from(words, (w) => w.toString(16).padStart(8, '0')).join('')
}

// cyrb128 hash + sfc32 generator (public domain, widely used for seeded PRNG).
function cyrb128(text) {
  let h1 = 1779033703
  let h2 = 3144134277
  let h3 = 1013904242
  let h4 = 2773480762
  for (let i = 0; i < text.length; i += 1) {
    const k = text.charCodeAt(i)
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067)
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233)
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213)
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179)
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067)
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233)
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213)
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179)
  return [(h1 ^ h2 ^ h3 ^ h4) >>> 0, (h2 ^ h1) >>> 0, (h3 ^ h1) >>> 0, (h4 ^ h1) >>> 0]
}

function sfc32([a0, b0, c0, d0]) {
  let a = a0
  let b = b0
  let c = c0
  let d = d0
  return () => {
    a >>>= 0
    b >>>= 0
    c >>>= 0
    d >>>= 0
    let t = (a + b) | 0
    a = b ^ (b >>> 9)
    b = (c + (c << 3)) | 0
    c = (c << 21) | (c >>> 11)
    d = (d + 1) | 0
    t = (t + d) | 0
    c = (c + t) | 0
    return (t >>> 0) / 4294967296
  }
}

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x))
const lerp = (a, b, t) => a + (b - a) * t
const logLerp = (a, b, t) => a * (b / a) ** t // even steps to the eye for sizes and speeds

// Every trait is a gene with 7, 11 or 13 values (prime counts, so traits do
// not fall into step with each other). A bubble is a short string of gene
// values: cheap to store, compare and check for twins, identical on every
// device. Strong visible traits get 13 values, quieter ones 11, subtle 7.
export const GENE_LEVELS = {
  // birth conditions (hidden causes)
  surfactant: 13, glycerin: 13, humidity: 13, draft: 13, thermal: 13, size: 13, blowSpeed: 13, unevenness: 13,
  // thickness and age
  birthNm: 13, lifeSeconds: 13, spread: 13, profile: 11, bandStrength: 13, bandCount: 11, bandWaviness: 11,
  tilt: 7, tiltAzimuth: 7,
  // flow
  flowSpeed: 13, laminar: 13, plumes: 13, plumeColumns: 7, swirlScale: 13, scaleRatio: 11, warp: 13,
  swirlFraction: 13, swirlSense: 7,
  // fine texture
  detail: 13, grain: 11, fibreAngle: 13, crispness: 11, octaveDecay: 7, breathing: 7,
  // black film
  blackOnsetNm: 11, spotScale: 7, spotEdge: 7, spotDensity: 7,
  // motion and touch
  radius: 13, damping: 7, healSeconds: 7, grip: 7, dent: 7, floatAmount: 11, floatTempo: 11,
  // own-axis turn: speed, axis tilt and direction, axis heading
  spinRate: 11, spinTilt: 7, spinHand: 7, spinHeading: 7,
  // rare behaviours
  vortexRadius: 7, vortexSpin: 7, vortexLatitude: 11, vortexLongitude: 7, pairing: 7,
  // order (calm stratified bands) <-> disorder (marbled turbulence); attached baby bubble
  order: 13, bud: 7,
  // Added later (drawn after every gene above, so older genes of every seed
  // stay as they were): the light it is seen in, the sugar in its mix and
  // the life stage it is met at.
  light: 13, stage: 11, sugar: 7,
}

// Variety levers (proposals until Lu approves each): every gene is always
// drawn, a lever only decides whether it changes the bubble. Off gives the
// earlier bubble of that seed. createGenome(seed, { levers: { light: false } }).
export const LEVERS = Object.freeze({
  light: true, // B1: the light's spectrum weights the film colour
  lifeStage: true, // B2: some bubbles are met later in life (gold, straw, silver, black spots)
  chemistry: true, // B3: glycerin and sugar set the film's refractive index; sugar slows drainage
  harmony: true, // B5: harmony keeps more of each bubble's own genes (HARMONY vs HARMONY_BEFORE)
  radius: true, // B6: wand-bubble sizes 1.5-4.5 cm instead of 1.75-3.25 cm (motion only)
  buoyancy: true, // B4: thinner film rises, thicker film sinks (2D buoyancy in the film)
  regeneration: true, // B4: thin patches pulled out of the bottom pool (marginal regeneration)
  shapeMotion: true, // B6: surface breathing tempo follows the bubble's size (capillary law, R^-1.5)
})

// Refractive index of a water film; a denser liquid shows each interference
// colour at a proportionally thinner film (kept equal to filmLut.js FILM_IOR).
export const WATER_IOR = 1.333

// Rare traits: what makes a bubble special (never the number of colours).
export const RARE_TRAITS = {
  eye: 'göz (kalıcı girdap)',
  twinEyes: 'ikiz girdap',
  perfectBands: 'kusursuz bantlar',
  earlyBlack: 'erken siyah zar',
  ghost: 'hayalet',
  plumeStorm: 'tüy fırtınası',
  giant: 'dev',
  tiny: 'minik',
  baby: 'yavru baloncuk',
}

export function createGenome(seed, { harmony = true, tuning = null, force = null, levers = null } = {}) {
  const lever = levers ? { ...LEVERS, ...levers } : LEVERS
  const id = String(seed ?? '')
  const rand = sfc32(cyrb128(id))
  for (let i = 0; i < 12; i += 1) rand() // warm up
  const bell = () => (rand() + rand() + rand()) / 3 // most bubbles are ordinary
  // A trait follows its physical cause by `weight` and varies on its own by
  // the rest: physically consistent, yet rarely the same twice.
  const blend = (cause, weight = 0.55) => clamp(weight * clamp(cause, 0, 1) + (1 - weight) * rand(), 0, 1)
  const genes = {}
  // Snap a 0..1 value to its gene value; returns the snapped 0..1 position.
  // `force` (measurement only): { geneName: level } pins a gene's value; the
  // random draws still happen, so every other gene stays as the seed made it.
  const snap = (name, unit) => {
    const steps = GENE_LEVELS[name] - 1
    genes[name] = force && name in force ? Math.max(0, Math.min(steps, force[name])) : Math.round(clamp(unit, 0, 1) * steps)
    return genes[name] / steps
  }
  // Derived traits: blended causes crowd the middle, so open the tails up
  // with a smooth monotone stretch (no gap at the centre); extremes stay
  // rarer but every value can occur.
  const gene = (name, unit) => {
    const centred = 2 * clamp(unit, 0, 1) - 1
    return snap(name, 0.5 + 0.5 * centred * (1.4 - 0.4 * centred * centred))
  }
  const patternSeed = Math.floor(rand() * 4294967296) >>> 0

  // ---- Birth conditions (hidden) ----
  const birth = {
    surfactant: snap('surfactant', bell()),
    glycerin: snap('glycerin', rand() ** 1.6), // most mixes carry little glycerin
    humidity: snap('humidity', bell()),
    draft: snap('draft', rand() ** 1.3),
    thermal: snap('thermal', rand() ** 2.2), // strong warm-cold differences are rare
    size: snap('size', bell()),
    blowSpeed: snap('blowSpeed', bell()),
    unevenness: snap('unevenness', rand()),
  }
  const { surfactant, glycerin, humidity, draft, thermal, size, blowSpeed, unevenness } = birth
  // Order: still, stratified air gives calm banded films; drafts and warm-cold
  // differences give marbled turbulence. One gene drives the whole spectrum
  // (bands, sideways flow, swirls, fine detail), so it reads at a glance.
  const order = gene('order', blend(1.085 - draft - 0.5 * thermal, 0.45))

  // ---- Film thickness and ageing ----
  // Most bubbles are born in the vivid range (~450-900 nm); nearly colourless
  // thick newborns (up to 2000 nm) are the minority.
  const birthNm = logLerp(
    380,
    2000,
    gene('birthNm', blend(0.45 * glycerin + 0.35 * (1 - blowSpeed) + 0.2 * (1 - size), 0.3)) ** 1.6,
  )
  // Drainage time scale of the film (see thicknessAt).
  const lifeSeconds = logLerp(10, 400, gene('lifeSeconds', blend(0.4 * humidity + 0.4 * glycerin + 0.2 * (1 - draft), 0.35)))
  const spread = lerp(0.12, 0.95, gene('spread', blend(0.65 * unevenness + 0.35 * draft)))
  const profile = logLerp(0.4, 2.6, gene('profile', blend(1 - glycerin, 0.3)))
  const bandStrength = gene('bandStrength', blend(0.75 * order + 0.25 * surfactant, 0.8))
  const bandCount = 2 + snap('bandCount', rand()) * 10
  const bandWaviness = gene('bandWaviness', blend(0.6 * draft + 0.4 * unevenness, 0.4))
  const tilt = lerp(0, 0.2, gene('tilt', blend(draft, 0.6)))
  const tiltAzimuth = snap('tiltAzimuth', rand()) * Math.PI * 2 * (6 / 7)

  // ---- Flow ----
  // Film flow is stirred by drafts and warm-cold differences, slowed by viscosity.
  const flowSpeed = logLerp(0.012, 0.16, gene('flowSpeed', blend(0.6 * (1 - order) + 0.25 * thermal + 0.15 * draft - 0.2 * glycerin + 0.1, 0.6)))
  const laminar = gene('laminar', blend(0.85 * order + 0.15 * bandStrength, 0.8))
  // Convection plumes: driven by temperature differences and by evaporative
  // cooling, which dry air strengthens and humid air suppresses.
  const plumes = gene('plumes', blend((0.65 * thermal + 0.35 * (1 - humidity) - 0.15) * 1.6, 0.5))
  const plumeColumns = 5 + snap('plumeColumns', rand()) * 6
  const swirlScale = logLerp(0.7, 4.5, gene('swirlScale', blend(draft, 0.45)))
  const scaleRatio = lerp(1.5, 3.2, snap('scaleRatio', rand()))
  const warp = lerp(0.05, 1.0, gene('warp', blend(0.8 * (1 - order) + 0.2 * unevenness, 0.75)))
  const swirlFraction = lerp(0.03, 0.6, gene('swirlFraction', blend(0.6 * (1 - order) + 0.4 * unevenness, 0.7)))
  const swirlSense = lerp(-1, 1, snap('swirlSense', rand()))

  // ---- Fine texture ----
  const detail = lerp(0.08, 1.4, gene('detail', blend(0.55 * (1 - order) + 0.35 * unevenness - 0.25 * glycerin + 0.15, 0.65)))
  const grain = logLerp(8, 26, snap('grain', rand())) // base frequency of the fine texture
  const fibreAngle = snap('fibreAngle', rand()) * Math.PI * (12 / 13) // preferred filament direction
  const crispness = lerp(0.06, 0.36, snap('crispness', rand())) // lower: sharper filament edges
  const octaveDecay = lerp(0.78, 0.96, snap('octaveDecay', rand()))
  const breathing = lerp(0.002, 0.009, gene('breathing', blend(1 - glycerin, 0.5)))

  // ---- Black film ----
  const blackOnsetNm = lerp(45, 200, gene('blackOnsetNm', blend(surfactant, 0.45)))
  const spotScale = logLerp(20, 90, snap('spotScale', rand()))
  const spotEdge = lerp(0.04, 0.28, snap('spotEdge', rand()))
  const spotDensity = lerp(0.25, 1, gene('spotDensity', blend(surfactant, 0.5)))

  // ---- Motion and touch ----
  // Size (bubbleBody.js: 2.5 cm x radius). Wand bubbles range from about
  // 1.5 to 4.5 cm; sizes spread evenly on a log scale (B6). Before: 1.75-3.25 cm.
  const radiusUnit = gene('radius', blend(size, 0.6))
  const radius = lever.radius ? logLerp(0.6, 1.8, radiusUnit) : lerp(0.7, 1.3, radiusUnit)
  const damping = lerp(0.8, 1.5, gene('damping', blend(glycerin, 0.7)))
  const healSeconds = lerp(1.5, 8, gene('healSeconds', blend(glycerin, 0.7)))
  const grip = lerp(0.7, 0.95, gene('grip', blend(glycerin, 0.6)))
  const dent = lerp(0.7, 1.25, gene('dent', blend(1 - 0.6 * surfactant - 0.4 * glycerin, 0.6)))
  const floatAmount = lerp(0.3, 1.9, gene('floatAmount', blend(draft)))
  const floatTempo = lerp(0.55, 1.6, gene('floatTempo', blend(draft)))
  // Turning about its own axis (air shear sets bubbles slowly turning): one
  // turn in 30 s to 6 min, the axis tilted 0-70 degrees from upright and
  // pointing its own way. spinHand: 3 is a bubble that barely turns; below
  // it turns one way, above the other, the farther from 3 the more its axis
  // wobbles (precession).
  const spinPeriod = logLerp(360, 30, gene('spinRate', blend(draft, 0.4)))
  const spinTilt = lerp(0, 1.22, snap('spinTilt', rand()))
  const hand = snap('spinHand', rand()) * 6 - 3
  const spinHeading = snap('spinHeading', rand()) * Math.PI * 2 * (6 / 7)
  const spinRate = hand === 0 ? (Math.PI * 2) / spinPeriod * 0.12 : Math.sign(hand) * ((Math.PI * 2) / spinPeriod)
  const spinWobble = (Math.max(1, Math.abs(hand)) - 1) * 0.15
  const spinAxis = [
    Math.sin(spinTilt) * Math.cos(spinHeading),
    Math.cos(spinTilt),
    Math.sin(spinTilt) * Math.sin(spinHeading),
  ]

  // ---- Rare behaviours ----
  // Lasting vortices (Kellay et al.: Gaussian vortices on heated bubbles)
  // appear only with the strongest temperature difference.
  const pairing = snap('pairing', rand())
  const vortices = birth.thermal === 1 ? (pairing === 1 ? 2 : 1) : 0
  const vortexRadius = lerp(0.16, 0.34, snap('vortexRadius', rand()))
  const vortexSpin = lerp(1.4, 3.2, snap('vortexSpin', rand())) * (swirlSense < 0 ? -1 : 1)
  const vortexLatitude = lerp(-0.4, 0.5, snap('vortexLatitude', rand()))
  const vortexLongitude = snap('vortexLongitude', rand()) * Math.PI * 2 * (6 / 7)

  // A baby bubble stuck to the surface (a double bubble): extremely rare,
  // about 1 in 1250. Its size and place come from the genes.
  const budDraw = rand()
  const budVariant = rand()
  genes.bud = budDraw < 0.0008 ? 1 + Math.floor(budVariant * 6) : 0
  const budRadius = genes.bud ? 0.07 + 0.025 * (genes.bud - 1) : 0
  const budLatitude = lerp(-0.2, 0.75, genes.vortexLatitude / 10)
  const budLongitude = fibreAngle * 2 + 0.7

  // ---- Added genes (after every earlier draw) ----
  // The light it is met in (filmLut.js ILLUMINANTS): any of the black-body
  // lights from a warm lamp to open shade alike, the blue hour sometimes.
  const lightDraw = rand()
  const lightTone = rand()
  const lightLevel = Math.round(snap('light', lightDraw < 0.05 ? 1 : Math.floor(lightTone * 12) / 12) * 12)
  const light = lever.light ? lightLevel : null
  // The life stage it is met at. Most bubbles are met fresh, as their colour
  // opens; some are met later, already drained to deep colours, gold, straw
  // or silver, a few with black film. Long-lived films (humid air, glycerin,
  // still air: the causes of lifeSeconds) are the ones that live to be met
  // late, so they are met late more often and at later stages.
  const stageDraw = rand()
  const stageDepth = rand()
  const lived = genes.lifeSeconds / (GENE_LEVELS.lifeSeconds - 1)
  const lateShare = 0.2 + 0.3 * lived
  const stageLevel = Math.round(snap('stage', stageDraw < lateShare ? (1 + Math.min(9, Math.floor(stageDepth ** (1.6 - lived) * 10))) / 10 : 0) * 10)
  const stage = lever.lifeStage ? stageLevel : 0
  // Film chemistry. Some mixes carry sugar (a quarter of them). Glycerin and
  // sugar raise the liquid's refractive index (glycerin 1.474, sucrose
  // solutions ~1.33 + 0.17 per mass share); in dry air the water evaporates
  // from the film and concentrates them. Sugar also thickens the liquid:
  // drainage time grows with viscosity (relative viscosity of sucrose
  // solutions ~exp(3.9 w): 1.5 at 10%, 3.2 at 30%).
  const sugarDraw = rand()
  const sugarAmount = rand()
  const sugarLevel = Math.round(snap('sugar', sugarDraw < 0.25 ? 1 / 6 + sugarAmount * (5 / 6) : 0) * 6)
  const concentrate = 1 + 0.4 * (1 - humidity)
  const glycerinShare = 0.5 * glycerin * concentrate
  const sugarShare = 0.3 * (sugarLevel / 6) * concentrate
  const filmIor = lever.chemistry ? Math.min(1.47, WATER_IOR + 0.141 * glycerinShare + 0.17 * sugarShare) : WATER_IOR
  const drainSlowing = lever.chemistry ? Math.exp(3.9 * sugarShare) : 1

  // ---- Film motion regimes (B4, B6): from genes above, no new draws ----
  // Surface mobility: glycerin (viscosity) and surfactant (Gibbs elasticity,
  // rigid surfaces) slow the film's own motion; so does sugar's viscosity.
  const mobility = ((1 - 0.6 * glycerin) * (1 - 0.5 * surfactant)) / drainSlowing
  // 2D buoyancy: film weight per area is rho g h, so an element thinner than
  // the film around it at its height is lighter and rises, a thicker one
  // sinks. Terminal speed is set by drag (thin patches in vertical films rise
  // at mm/s to cm/s): here 6 mm/s per unit of relative thickness difference
  // for the most mobile film, as an angular speed on this bubble's radius.
  const filmBuoyancy = lever.buoyancy ? (0.006 * mobility) / (0.025 * radius) : 0
  // A visual approximation inspired by marginal regeneration: thin patches
  // form near the bottom and rise in more mobile, fast-draining films. The
  // cited experiments concern bounded films or surface-attached bubbles;
  // this mechanism is not yet validated for a free airborne bubble.
  // https://journals.aps.org/prfluids/abstract/10.1103/PhysRevFluids.6.L101601
  const drainFast = clamp(Math.log(400 / (lifeSeconds * drainSlowing)) / Math.log(40), 0, 1)
  const regenStrength = clamp(1.6 * mobility * drainFast, 0, 1)
  const regeneration = lever.regeneration && regenStrength >= 0.15 ? regenStrength : 0
  // Shape oscillation of a bubble (Lamb modes; the inertia is the air): the
  // frequency goes as sqrt(sigma / (rho_air R^3)). Breathing tempo relative to
  // a 2.5 cm bubble at 30 mN/m; surfactant lowers sigma (35 to 25 mN/m).
  const sigma = 35 - 10 * surfactant
  const breathTempo = lever.shapeMotion ? Math.sqrt(sigma / 30) * radius ** -1.5 : 1

  const rare = []
  if (genes.bud) rare.push('baby')
  if (vortices === 1) rare.push('eye')
  if (vortices === 2) rare.push('twinEyes')
  if (genes.bandStrength >= 11 && genes.flowSpeed <= 1 && vortices === 0) rare.push('perfectBands')
  if (genes.surfactant >= 11) rare.push('earlyBlack')
  if (genes.glycerin === 12 && genes.birthNm >= 9) rare.push('ghost')
  // Strong heating in dry air: evaporation and warmth drive a plume storm.
  if (genes.plumes >= 11 && genes.thermal >= 10 && genes.humidity <= 4) rare.push('plumeStorm')
  if (genes.size >= 11) rare.push('giant')
  if (genes.size <= 1) rare.push('tiny')
  const earlyBlack = rare.includes('earlyBlack')

  const genome = {
    seed: id,
    patternSeed,
    // The bubble as a compact gene string (one base-36 digit per gene).
    code: Object.keys(GENE_LEVELS).map((name) => genes[name].toString(36)).join(''),
    genes,
    birth,
    birthNm,
    lifeSeconds: lifeSeconds * drainSlowing,
    spread,
    profile,
    bandStrength,
    bandCount,
    bandWaviness,
    tilt,
    tiltAzimuth,
    flowSpeed,
    laminar,
    plumes,
    plumeColumns,
    vortices,
    swirlScale,
    scaleRatio,
    warp,
    swirlFraction,
    swirlSense,
    detail,
    grain,
    fibreAngle,
    crispness,
    octaveDecay,
    breathing,
    blackOnsetNm,
    earlyBlack,
    spotScale,
    spotEdge,
    spotDensity,
    radius,
    damping,
    healSeconds,
    grip,
    dent,
    floatAmount,
    floatTempo,
    spinRate,
    spinPeriod,
    spinTilt,
    spinAxis,
    spinWobble,
    vortexRadius,
    vortexSpin,
    vortexLatitude,
    vortexLongitude,
    order,
    budRadius,
    budLatitude,
    budLongitude,
    light,
    stage,
    sugar: lever.chemistry ? sugarLevel / 6 : 0,
    filmIor,
    filmBuoyancy,
    regeneration,
    breathTempo,
    rare,
  }
  if (!harmony) return genome
  const base = lever.harmony ? HARMONY : HARMONY_BEFORE
  const result = harmonize(genome, tuning ? { ...base, ...tuning } : base)
  // A tag describes the final, rendered parameters, not only pre-harmony genes.
  result.rare = result.rare.filter((trait) =>
    trait !== 'plumeStorm' || result.plumes >= 0.15,
  ).filter((trait) => trait !== 'perfectBands' || result.bandStrength >= 0.3)
  return result
}

// ---- Harmony: order out of the bubble's own chaos ----
// Left alone, every film phenomenon comes out half-strong (birth conditions
// crowd the middle) and the bubble reads as a muddle. Real films organise:
// one process wins and shapes the film, another may ride on it. So the
// structures compete on the strength the birth conditions gave them:
// stratified bands (still air), rising plumes (humidity, warmth), marbled
// swirls (drafts), or, when none is strong, a still drained film. The winner
// sets the film after its recipe, the runner-up joins at a smaller share.
//
// Every bubble then belongs to one of exactly 1,000,000 families: a number
// in mixed radix over seven readable axes (FAMILY_AXES). Each axis level is
// mostly chosen by the bubble's own conditions, sometimes freely (FREE share,
// from the pattern seed), so every family can occur.
const PHI = (1 + Math.sqrt(5)) / 2
export const CHARACTERS = ['katman', 'tüy', 'mermer', 'durgun']
// Kept in step with palette.js COLOUR_SCHEMES (genome.js stays free of the
// film optics it would import).
const COLOUR_SCHEME_NAMES = ['benzer', 'zıt', 'bölünmüş zıt', 'üçlü', 'tek ton']

export const FAMILY_AXES = [
  { key: 'pair', label: 'karakter', names: CHARACTERS.flatMap((lead) => [...CHARACTERS.filter((c) => c !== lead).map((c) => `${lead} + ${c}`), lead]) },
  { key: 'scheme', label: 'renk', names: COLOUR_SCHEME_NAMES },
  { key: 'hue', label: 'ton', names: Array.from({ length: 20 }, (_, i) => `${i * 18}°`) },
  { key: 'scale', label: 'ölçek', names: ['ince', 'sık', 'orta', 'geniş', 'iri'] },
  { key: 'hair', label: 'kılcallık', names: ['pürüzsüz', 'ince damarlı', 'damarlı', 'kılcal', 'çok kılcal'] },
  { key: 'composition', label: 'yerleşim', names: ['dengeli', 'ince tepe', 'alt havuz', 'eğik', 'yan akış'] },
  { key: 'domains', label: 'renk alanı', names: ['yumuşak', 'hafif', 'belirgin', 'net', 'keskin'] },
]
export const FAMILY_COUNT = FAMILY_AXES.reduce((n, axis) => n * axis.names.length, 1)

// How each character sets the film so it reads as itself: bands need calm
// laminar film, plumes need a quiet background to rise through, marble needs
// turbulence, a still film needs nothing moving. Tempo picks a speed inside
// the character's own range (tempo is not an axis: it follows the causes).
const RECIPES = [
  { bandStrength: 0.9, laminar: 0.9, plumes: 0, warp: 0.1, swirlFraction: 0.06, detail: 0.3, flow: [0.012, 0.035] },
  { bandStrength: 0.25, laminar: 0.9, plumes: 0.9, warp: 0.08, swirlFraction: 0.05, detail: 0.45, flow: [0.014, 0.045] },
  { bandStrength: 0.12, laminar: 0.08, plumes: 0, warp: 0.85, swirlFraction: 0.45, detail: 1.1, flow: [0.04, 0.16] },
  { bandStrength: 0.08, laminar: 0.95, plumes: 0, warp: 0.05, swirlFraction: 0.03, detail: 0.15, flow: [0.012, 0.022] },
]
const COMPOSITIONS = [
  { tilt: 0.03, profile: 1, spread: 0.5 },
  { tilt: 0.05, profile: 0.5, spread: 0.75 },
  { tilt: 0.04, profile: 2.2, spread: 0.6 },
  { tilt: 0.18, profile: 1, spread: 0.55 },
  { tilt: 0.32, profile: 1.4, spread: 0.7 },
]
const DOMAINS = [0.15, 0.35, 0.55, 0.75, 0.92]

// The balance of the harmony step. The variety sheet can try other values
// live (createGenome's `tuning`); these are the chosen ones.
export const HARMONY = Object.freeze({
  secondShare: 0.45, // weight of the runner-up's recipe against the lead's
  secondFloor: 0.5, // runner-up joins only above this share of the lead's strength
  stillBias: 0.55, // how readily a bubble with no strong structure stays still
  ownShare: 0.2, // how much of the bubble's own (pre-harmony) values remains
  freeShare: 0.08, // chance an axis level is drawn freely instead of by cause (keeps every family possible)
  plateauScale: 1,
  schemeWeights: [1, 1, 1, 1, 1], // analogous, complementary, split, triadic, monochrome
  // B5: measured on /dev/olcum, the harmony step left some genes dead (band
  // count, grain, plume columns, tilt: replaced by the recipe) and squeezed
  // others (spread to ~39% of its range, laminar ~69%, band strength, detail,
  // crispness). Each now keeps a larger share of the bubble's own value. The
  // recipe still leads, so a character still reads as itself.
  ownShares: { spread: 0.55, profile: 0.5, laminar: 0.4, bandStrength: 0.45, detail: 0.45, warp: 0.3, swirlFraction: 0.3 },
  rhythmShare: 0.5, // band count, grain, plume columns, scale ratio: own value against the golden-ratio rhythm
  tiltShare: 0.5, // the bubble's own draft tilt added around its placement's tilt
  hairPull: 0.6, // how strongly capillarity pulls octave decay and crispness (1: as before)
})
// The harmony step as it was before B5 (the lever's off position).
export const HARMONY_BEFORE = Object.freeze({ ...HARMONY, ownShares: {}, rhythmShare: 0, tiltShare: 0, hairPull: 1 })

function harmonize(g, tune) {
  const unit = (x, lo, hi) => clamp((x - lo) / (hi - lo), 0, 1)
  const logUnit = (x, lo, hi) => unit(Math.log(x), Math.log(lo), Math.log(hi))
  // Independent draws from the pattern seed (the gene stream stays as it was).
  const pick = (k) => (Math.imul(g.patternSeed ^ Math.imul(k, 0x9e3779b9), 0x85ebca6b) >>> 0) / 4294967296
  const free = (k) => pick(100 + k) < tune.freeShare
  const level = (k, cause, size) => (free(k) ? Math.floor(pick(200 + k) * size) : Math.min(size - 1, Math.floor(clamp(cause, 0, 0.9999) * size)))

  // Lead and runner-up, from the strengths the birth conditions gave.
  const energy = logUnit(g.flowSpeed, 0.012, 0.16)
  const structures = [
    g.bandStrength * g.laminar,
    g.plumes,
    (0.5 * unit(g.warp, 0.05, 1) + 0.5 * unit(g.swirlFraction, 0.03, 0.6)) * (0.3 + 0.7 * energy),
  ]
  const scores = [...structures, tune.stillBias * (1 - Math.max(...structures))]
  const order = [0, 1, 2, 3].sort((a, b) => scores[b] - scores[a])
  let lead = order[0]
  let second = scores[order[1]] >= tune.secondFloor * scores[order[0]] ? order[1] : -1
  if (free(0)) {
    lead = Math.floor(pick(1) * 4)
    const other = Math.floor(pick(2) * 4)
    second = other === lead ? -1 : other
  }
  const pairNames = FAMILY_AXES[0].names
  const pair = pairNames.indexOf(second < 0 ? CHARACTERS[lead] : `${CHARACTERS[lead]} + ${CHARACTERS[second]}`)

  // Colour: scheme (weighted) and base hue.
  const total = tune.schemeWeights.reduce((sum, w) => sum + w, 0) || 1
  let draw = pick(3) * total
  let scheme = 0
  while (scheme < COLOUR_SCHEME_NAMES.length - 1 && draw >= tune.schemeWeights[scheme]) draw -= tune.schemeWeights[scheme++]
  const hue = Math.floor(pick(4) * 20)

  // Scale, capillarity, composition and colour domains follow their causes.
  const scale = level(1, logUnit(g.swirlScale, 0.7, 4.5), 5)
  // Capillarity (fine filaments): stirring makes them (flow, drafts,
  // warm-cold differences), runny film lets them through (little glycerin),
  // surface elasticity damps them (much surfactant: Marangoni stiffness).
  const stirring = 0.35 * energy + 0.2 * g.birth.draft + 0.15 * g.birth.thermal + 0.3 * (1 - g.birth.glycerin)
  const hairLevel = level(2, stirring - 0.25 * (g.birth.surfactant - 0.5), 5)
  // Placement: drafts tilt the drainage (eğik, yan akış); in still air the
  // drainage profile follows viscosity: runny film drains fast, thin over
  // most with a thick pool below (alt havuz); glycerin film drains slowly and
  // thins only a cap on top (ince tepe); in between it stays even (dengeli).
  const { draft, glycerin } = g.birth
  const placeCause = draft > 0.62 ? 0.6 + 0.4 * unit(draft, 0.62, 1) : glycerin > 0.55 ? 0.3 : glycerin < 0.2 ? 0.5 : 0.1
  const composition = level(3, placeCause, 5)
  // Micelles (surfactant) make films stratify into flat domains.
  const domains = level(4, g.birth.surfactant, 5)

  const hair = hairLevel / 4

  const digits = [pair, scheme, hue, scale, hairLevel, composition, domains]
  const family = digits.reduce((n, d, i) => n * FAMILY_AXES[i].names.length + d, 0)

  // The film after the lead's recipe, the runner-up's at its share, and a
  // little of the bubble's own values for variety within the family.
  const a = RECIPES[lead]
  const b = second < 0 ? null : RECIPES[second]
  const mixed = (key) => (b ? (a[key] + tune.secondShare * b[key]) / (1 + tune.secondShare) : a[key])
  const own = (key) => lerp(mixed(key), g[key], tune.ownShares?.[key] ?? tune.ownShare)
  const rhythm = tune.rhythmShare ?? 0
  const swirlScale = logLerp(0.7, 4.5, scale / 4)
  // The rhythm (golden-ratio steps from the swirl scale) stays; the bubble's
  // own gene moves it a step or two either way (an offset, not an average,
  // so the spread over bubbles is kept).
  const nudge = (x, lo, hi) => rhythm * 2 * (unit(x, lo, hi) - 0.5) // -rhythm..rhythm
  const bandCount = clamp(Math.round(swirlScale * PHI * PHI + 4 * nudge(g.bandCount, 2, 12)), 2, 12)
  const place = COMPOSITIONS[composition]
  return {
    ...g,
    family,
    familyDigits: digits,
    character: CHARACTERS[lead],
    secondCharacter: second < 0 ? null : CHARACTERS[second],
    hair,
    colourScheme: scheme,
    hueShift: hue * 18,
    plateau: clamp(DOMAINS[domains] * tune.plateauScale, 0, 1),
    bandStrength: clamp(own('bandStrength'), 0, 1),
    laminar: clamp(own('laminar'), 0, 1),
    plumes: clamp(mixed('plumes'), 0, 1),
    warp: clamp(own('warp'), 0.05, 1),
    swirlFraction: clamp(own('swirlFraction'), 0.03, 0.6),
    // A hairy film carries more fine structure: more detail, finer octaves
    // that fade later, sharper filament edges, and it is a stirred film, so
    // it moves a little faster (inside its character's speed range).
    detail: clamp(own('detail') * lerp(0.75, 1.6, hair), 0.08, 1.4),
    octaveDecay: lerp(g.octaveDecay, 0.96, 0.7 * hair * (tune.hairPull ?? 1)),
    crispness: lerp(g.crispness, 0.06, 0.6 * hair * (tune.hairPull ?? 1)),
    flowSpeed: logLerp(a.flow[0], a.flow[1], clamp(0.75 * energy + 0.25 * hair, 0, 1)),
    swirlScale,
    grain: clamp(swirlScale * PHI ** (4 + 1.2 * nudge(Math.log(g.grain), Math.log(8), Math.log(26))), 8, 26),
    scaleRatio: lerp(g.scaleRatio < 2.1 ? PHI : PHI * PHI, g.scaleRatio, rhythm),
    bandCount,
    plumeColumns: clamp(Math.round(3 + bandCount * 0.7 + 3 * nudge(g.plumeColumns, 5, 11)), 5, 11),
    tilt: clamp(place.tilt + (tune.tiltShare ?? 0) * (g.tilt - 0.1), 0, 0.36),
    profile: lerp(place.profile, g.profile, tune.ownShares?.profile ?? tune.ownShare),
    spread: lerp(place.spread, g.spread, tune.ownShares?.spread ?? tune.ownShare),
  }
}

// The family's axis levels as words, for labels.
export function familyWords(genome) {
  return FAMILY_AXES.map((axis, i) => `${axis.label}: ${axis.names[genome.familyDigits[i]]}`)
}

// Film thinning (Reynolds drainage law: h ~ t^-1/2): fast at first, then slow.
export function thicknessAt(genome, seconds) {
  const t = Math.max(0, Number(seconds) || 0)
  return shapeFromMean(genome, Math.max(6, genome.birthNm / Math.sqrt(1 + t / genome.lifeSeconds)))
}

function shapeFromMean(genome, mean) {
  const progress = 1 - mean / genome.birthNm
  // Drainage thins the top first: the spread widens as the bubble ages.
  const k = Math.min(0.95, genome.spread * (1 + 0.4 * progress))
  return { meanNm: mean, topNm: Math.max(4, mean * (1 - k)), bottomNm: mean * (1 + k), progress }
}

// Thirteen age stages along Newton's sequence of interference colours
// (approximate mean film thickness, nm): from a nearly colourless newborn
// film to the black film of a bubble's last moments.
export const AGE_STAGES = [
  [1400, 'ilk nefes'],
  [1100, 'süt pastel'],
  [850, 'pastel'],
  [650, 'açılan renk'],
  [500, 'canlı'],
  [400, 'derin canlı'],
  [320, 'mavi-yeşil'],
  [250, 'mor-mavi'],
  [190, 'altın-turuncu'],
  [140, 'saman'],
  [90, 'gümüş'],
  [40, 'gri'],
  [0, 'siyah zar'],
]

export function ageStage(meanNm) {
  const index = AGE_STAGES.findIndex(([floor]) => meanNm > floor)
  return AGE_STAGES[index === -1 ? AGE_STAGES.length - 1 : index][1]
}

// ---- The ageing clock ----
// A bubble matures in real time for its first minutes (the birth moment: its
// colours open up). Once owned, the rest of its life is spread over years in
// equal small steps (log-linear thinning, ~0.2% a day), so it keeps the stage
// it was owned at for a long time. Thickness follows from elapsed time alone:
// every device shows the same bubble at the same moment, no long simulation.
export const OWNED_LIFE_YEARS = 4 // proposal; the product decision is open
const LAST_STAGE_NM = 30 // into the black-film stage
const YEAR_SECONDS = 365.25 * 24 * 3600

// `ownedAtSeconds`: seconds after birth when it was owned (null: never).
export function thicknessOnClock(genome, realSeconds, ownedAtSeconds = null) {
  const real = Math.max(0, Number(realSeconds) || 0)
  if (ownedAtSeconds === null || ownedAtSeconds === undefined || real <= ownedAtSeconds) {
    return thicknessAt(genome, real)
  }
  const atOwning = thicknessAt(genome, ownedAtSeconds).meanNm
  const end = Math.min(LAST_STAGE_NM, atOwning)
  const share = Math.min(1, (real - ownedAtSeconds) / (OWNED_LIFE_YEARS * YEAR_SECONDS))
  return shapeFromMean(genome, atOwning * (end / atOwning) ** share)
}

// Age at which the film reaches a given mean thickness (inverse of thicknessAt).
export function ageForThickness(genome, meanNm) {
  const ratio = genome.birthNm / Math.max(6, meanNm)
  return ratio <= 1 ? 0 : genome.lifeSeconds * (ratio * ratio - 1)
}

// A bubble is first seen once its upper part shows colour: film thicker than
// the 680-820 nm fade (filmLut.js greyFromNm) is drawn nearly transparent, so
// a thick newborn would appear as an empty sphere. Thick films drain fastest
// in their first seconds (h ~ t^-1/2), so this skips only that moment and
// keeps the genome (glycerin still makes films thicker) unchanged.
// Upper part: depth 0.3 from the top (0 = top, 1 = bottom), about the upper
// third of the picture, same drainage shape as flowMap.js drained().
export const FIRST_SEEN_NM = 650
export const FIRST_SEEN_DEPTH = 0.3

export function upperFilmNm(genome, seconds) {
  const { topNm, bottomNm } = thicknessAt(genome, seconds)
  return topNm + (bottomNm - topNm) * FIRST_SEEN_DEPTH ** genome.profile
}

// Age (seconds) at which the upper part reaches FIRST_SEEN_NM; 0 if it
// already starts there.
// Colour thresholds are water-film thicknesses: a denser film (genome.filmIor)
// shows the same colour thinner.
const inWater = (genome) => WATER_IOR / (genome.filmIor ?? WATER_IOR)

export function firstSeenSeconds(genome) {
  const seenNm = FIRST_SEEN_NM * inWater(genome)
  if (upperFilmNm(genome, 0) <= seenNm) return 0
  let lo = 0
  let hi = genome.lifeSeconds
  while (upperFilmNm(genome, hi) > seenNm) hi *= 2
  for (let i = 0; i < 40; i += 1) {
    const mid = (lo + hi) / 2
    if (upperFilmNm(genome, mid) > seenNm) lo = mid
    else hi = mid
  }
  return hi
}

// Mean film thickness (nm) a bubble is met at for each later life stage
// (genome.stage 1-10), along Newton's series (AGE_STAGES): deep colours,
// blue-green, purple-blue, gold, straw, silver, and silver with black film
// where the top has drained below the black-film onset.
export const STAGE_MEAN_NM = [560, 480, 410, 340, 280, 230, 185, 150, 115, 80]

// Age (seconds) at which the drainage law brings the film to the bubble's
// stage; 0 for a fresh bubble or a stage thicker than its birth film.
export function stageSeconds(genome) {
  if (!genome.stage) return 0
  return ageForThickness(genome, STAGE_MEAN_NM[genome.stage - 1] * inWater(genome))
}

// The age a bubble is first shown at: once its colour shows, or at its
// stage when it is met later in life.
export function appearSeconds(genome) {
  return Math.max(firstSeenSeconds(genome), stageSeconds(genome))
}
