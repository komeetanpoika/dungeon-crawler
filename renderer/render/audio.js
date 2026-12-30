// Web Audio engine — drains state.sfx cues and synthesizes them.
// The ONLY file that touches Web Audio. Never imported from systems/.
// Pure exports up top (recipes + spatial math) are node-tested; the
// engine below runs only in the real browser/Electron.

export const TILE_SIZE = 32
export const NEAR_PX = TILE_SIZE * 4    // full volume inside this
export const FAR_PX = TILE_SIZE * 14    // silent beyond this
export const PAN_MAX = 0.7
export const THROTTLE_S = 0.05          // per-name minimum gap
export const MAX_VOICES = 12
export const MASTER_VOL = 0.5

// One declarative recipe per cue. kind picks the synth building block:
//   blip   — oscillator, pitch sweeps f0→f1 (wave: square|triangle)
//   burst  — white noise through a bandpass at freq (q = resonance)
//   swoosh — white noise through a bandpass sweeping f0→f1
//   rumble — low sine at freq + filtered noise, longer decay
//   seq    — a train of the above: `parts`, each starting `at` seconds in, at
//            its own vol times the cue's; dur covers the whole train
// A hoof on hard ground in a train: a short low knock (the coach's cues).
const hoof = (at, vol) => ({ at, kind: 'burst', freq: 260, q: 1.6, dur: 0.07, vol })
export const RECIPES = {
  'melee-swing':    { kind: 'swoosh', f0: 900,  f1: 300,  dur: 0.12, vol: 0.5 },
  'whirl':          { kind: 'swoosh', f0: 300,  f1: 1400, dur: 0.30, vol: 0.7 },
  'melee-hit':      { kind: 'burst',  freq: 700,  q: 1.2,  dur: 0.09, vol: 0.9 },
  'ranged-shot':    { kind: 'swoosh', f0: 1400, f1: 2200, dur: 0.10, vol: 0.5 },
  'projectile-hit': { kind: 'burst',  freq: 900,  q: 1.5,  dur: 0.08, vol: 0.8 },
  'magic-cast':     { kind: 'swoosh', f0: 400,  f1: 1600, dur: 0.25, vol: 0.6 },
  'fire-burst':     { kind: 'rumble', freq: 90,  dur: 0.50, vol: 1.0 },
  'shockwave':      { kind: 'rumble', freq: 70,  dur: 0.35, vol: 0.9 },
  'wall-slam':      { kind: 'burst',  freq: 180,  q: 0.9,  dur: 0.16, vol: 1.0 },
  'player-hurt':    { kind: 'burst',  freq: 250,  q: 0.8,  dur: 0.15, vol: 1.0 },
  'shield-block':   { kind: 'burst',  freq: 420,  q: 2.0,  dur: 0.10, vol: 0.8 },
  'armor-clank':    { kind: 'burst',  freq: 900,  q: 6.0,  dur: 0.07, vol: 0.7 },   // a blow the armor held (systems/worn.js)
  'ram':            { kind: 'burst',  freq: 160,  q: 1.2,  dur: 0.16, vol: 1.0 },   // the Horned Helm running into someone (systems/ram.js)
  // the dragon boss: a blade skidding off scales (a thin, high ring), the
  // roar that opens a phase (a growl that climbs and falls), the jaws shutting
  'glance':         { kind: 'burst',  freq: 2600, q: 6.0,  dur: 0.07, vol: 0.55 },
  'dragon-roar':    { kind: 'seq', dur: 1.2, vol: 1.0, parts: [
    { at: 0,    kind: 'rumble', freq: 60, dur: 1.1, vol: 1 },
    { at: 0.05, kind: 'blip', wave: 'sawtooth', f0: 90,  f1: 210, dur: 0.45, vol: 0.7 },
    { at: 0.5,  kind: 'blip', wave: 'sawtooth', f0: 210, f1: 70,  dur: 0.65, vol: 0.7 }] },
  'dragon-bite':    { kind: 'seq', dur: 0.2, vol: 0.9, parts: [
    { at: 0,    kind: 'swoosh', f0: 500, f1: 1500, dur: 0.08, vol: 0.6 },
    { at: 0.07, kind: 'burst', freq: 300, q: 1.6, dur: 0.1, vol: 1 }] },
  'player-death':   { kind: 'blip',   wave: 'square',   f0: 440,  f1: 55,   dur: 0.80, vol: 1.0 },
  'enemy-death':    { kind: 'blip',   wave: 'square',   f0: 330,  f1: 90,   dur: 0.25, vol: 0.7 },
  'boss-death':     { kind: 'rumble', freq: 55,  dur: 1.20, vol: 1.0 },
  'pickup':         { kind: 'blip',   wave: 'square',   f0: 660,  f1: 990,  dur: 0.09, vol: 0.6 },
  // coin (systems/coin.js): two bright rings as it changes hands; and the
  // taproom (systems/tavern.js): a swallow, a bite, the room's cheer, a hiccup
  'coin':           { kind: 'seq', dur: 0.20, vol: 0.6, parts: [
    { at: 0,    kind: 'blip', wave: 'triangle', f0: 1760, f1: 1760, dur: 0.07, vol: 1 },
    { at: 0.08, kind: 'blip', wave: 'triangle', f0: 2349, f1: 2349, dur: 0.12, vol: 0.9 }] },
  'gulp':           { kind: 'seq', dur: 0.34, vol: 0.6, parts: [
    { at: 0,    kind: 'blip', wave: 'triangle', f0: 220, f1: 140, dur: 0.10, vol: 1 },
    { at: 0.16, kind: 'blip', wave: 'triangle', f0: 200, f1: 120, dur: 0.10, vol: 0.9 }] },
  'munch':          { kind: 'seq', dur: 0.36, vol: 0.6, parts: [
    { at: 0,    kind: 'burst', freq: 500, q: 1.4, dur: 0.07, vol: 1 },
    { at: 0.14, kind: 'burst', freq: 420, q: 1.4, dur: 0.07, vol: 0.9 },
    { at: 0.28, kind: 'burst', freq: 460, q: 1.4, dur: 0.07, vol: 0.8 }] },
  'cheer':          { kind: 'seq', dur: 0.70, vol: 0.7, parts: [
    { at: 0,    kind: 'swoosh', f0: 500, f1: 1500, dur: 0.45, vol: 1 },
    { at: 0.10, kind: 'blip', wave: 'triangle', f0: 392, f1: 523, dur: 0.20, vol: 0.7 },
    { at: 0.30, kind: 'blip', wave: 'triangle', f0: 523, f1: 784, dur: 0.30, vol: 0.7 }] },
  'hic':            { kind: 'blip',   wave: 'square',   f0: 520,  f1: 980,  dur: 0.05, vol: 0.4 },
  'mirror-turn':    { kind: 'blip',   wave: 'triangle', f0: 1400, f1: 1750, dur: 0.07, vol: 0.35 },
  'sun-bloom':      { kind: 'blip',   wave: 'triangle', f0: 392,  f1: 1568, dur: 1.10, vol: 0.6 },
  'key-pickup':     { kind: 'blip',   wave: 'triangle', f0: 660,  f1: 1320, dur: 0.18, vol: 0.7 },
  'heal':           { kind: 'blip',   wave: 'triangle', f0: 440,  f1: 880,  dur: 0.20, vol: 0.6 },
  'equip':          { kind: 'blip',   wave: 'square',   f0: 550,  f1: 660,  dur: 0.07, vol: 0.5 },
  'drop':           { kind: 'blip',   wave: 'square',   f0: 440,  f1: 330,  dur: 0.08, vol: 0.5 },
  'gate-open':      { kind: 'rumble', freq: 80,  dur: 0.80, vol: 0.9 },
  'door-locked':    { kind: 'blip',   wave: 'square',   f0: 220,  f1: 180,  dur: 0.15, vol: 0.6 },
  'descend':        { kind: 'rumble', freq: 65,  dur: 0.90, vol: 0.8 },
  'emerge':         { kind: 'blip',   wave: 'triangle', f0: 330,  f1: 660,  dur: 0.40, vol: 0.6 },
  'door-open':      { kind: 'burst',  freq: 200,  q: 1.5,  dur: 0.12, vol: 0.6 },
  'stance-switch':  { kind: 'blip',   wave: 'triangle', f0: 500,  f1: 750,  dur: 0.10, vol: 0.5 },
  'talent-learned': { kind: 'blip',   wave: 'triangle', f0: 523,  f1: 1046, dur: 0.50, vol: 0.7 },
  'rite':           { kind: 'rumble', freq: 100, dur: 1.00, vol: 0.7 },
  'ui-open':        { kind: 'blip',   wave: 'square',   f0: 500,  f1: 620,  dur: 0.06, vol: 0.4 },
  'ui-close':       { kind: 'blip',   wave: 'square',   f0: 620,  f1: 500,  dur: 0.06, vol: 0.4 },
  'ui-move':        { kind: 'blip',   wave: 'square',   f0: 700,  f1: 700,  dur: 0.03, vol: 0.3 },
  'npc-chicken':    { kind: 'blip',   wave: 'square',   f0: 880,  f1: 1320, dur: 0.10, vol: 0.5 },
  'npc-deer':       { kind: 'swoosh', f0: 600,  f1: 200,  dur: 0.18, vol: 0.4 },
  'npc-mouse':      { kind: 'blip',   wave: 'triangle', f0: 1500, f1: 2200, dur: 0.06, vol: 0.4 },
  'npc-hurt':       { kind: 'burst',  freq: 500,  q: 1.0,  dur: 0.08, vol: 0.6 },
  'npc-death':      { kind: 'blip',   wave: 'triangle', f0: 600,  f1: 200,  dur: 0.20, vol: 0.5 },
  'npc-wrath':      { kind: 'rumble', freq: 110, dur: 0.60, vol: 0.8 },
  'chop':           { kind: 'burst',  freq: 320,  q: 2.0,  dur: 0.10, vol: 0.8 },
  'tree-fall':      { kind: 'rumble', freq: 75,  dur: 0.60, vol: 0.9 },
  'campfire-light': { kind: 'swoosh', f0: 300,  f1: 1200, dur: 0.30, vol: 0.5 },
  'campfire-out':   { kind: 'blip',   wave: 'triangle', f0: 400,  f1: 150,  dur: 0.30, vol: 0.4 },
  'sizzle':         { kind: 'burst',  freq: 2400, q: 0.5,  dur: 0.35, vol: 0.5 },
  'grey-fire':      { kind: 'swoosh', f0: 200, f1: 900, dur: 0.45, vol: 0.5 },
  // a blue fire of the Kalevanlinna map flaring up (pocket/life.js): the flame's
  // breath, and three notes going up out of it, soft
  'fire-flare':     { kind: 'seq', dur: 1.3, vol: 0.6, parts: [
    { at: 0,    kind: 'swoosh', f0: 220, f1: 1100, dur: 0.45, vol: 0.9 },
    { at: 0.12, kind: 'blip', wave: 'triangle', f0: 392, f1: 392, dur: 0.50, vol: 0.5 },
    { at: 0.26, kind: 'blip', wave: 'triangle', f0: 587, f1: 587, dur: 0.55, vol: 0.5 },
    { at: 0.40, kind: 'blip', wave: 'triangle', f0: 784, f1: 784, dur: 0.90, vol: 0.45 }] },
  // Call Lightning: the strike is a long low roll, the mark a short fizz.
  'thunder':        { kind: 'rumble', freq: 50,  dur: 0.60, vol: 1.0 },
  'crackle':        { kind: 'burst',  freq: 3000, q: 0.6,  dur: 0.10, vol: 0.5 },
  'leap':           { kind: 'swoosh', f0: 200,  f1: 1800, dur: 0.60, vol: 0.7 },
  'echo':           { kind: 'blip',   wave: 'triangle', f0: 880, f1: 660, dur: 0.12, vol: 0.35 },
  'bell':           { kind: 'blip',   wave: 'triangle', f0: 1320, f1: 1300, dur: 0.90, vol: 0.7 },
  // the drowned church's bell in the pike's marsh (pocket/kaleva-pike.js): the
  // clapper's knock, a low note that takes its time to die, and two over it, which are
  // what a phone can sound of it. It tolls from farther off than anything else is
  // heard, so it carries (`far`).
  'marsh-bell': { kind: 'seq', dur: 3.5, vol: 0.7, far: TILE_SIZE * 40, parts: [
    { at: 0, kind: 'burst', freq: 620, q: 3, dur: 0.06, vol: 0.3 },
    { at: 0, kind: 'blip', wave: 'triangle', f0: 165, f1: 164, dur: 3.5, vol: 1 },
    { at: 0, kind: 'blip', wave: 'triangle', f0: 396, f1: 394, dur: 2.4, vol: 0.45 },
    { at: 0, kind: 'blip', wave: 'triangle', f0: 660, f1: 657, dur: 1.4, vol: 0.22 } ] },
  // the walrus's gong on the strand, stirred by the wind (pocket/life-strand.js): the notes of a stroke, with none of its
  // knock, and slow to die
  'gong-hum': { kind: 'seq', dur: 3, vol: 0.6, far: TILE_SIZE * 60, parts: [
    { at: 0, kind: 'blip', wave: 'triangle', f0: 190, f1: 188, dur: 3, vol: 0.8 },
    { at: 0.15, kind: 'blip', wave: 'triangle', f0: 378, f1: 375, dur: 2, vol: 0.35 },
    { at: 0.3, kind: 'blip', wave: 'sine', f0: 566, f1: 562, dur: 1.2, vol: 0.18 } ] },
  // and the drowned captain's bell there: one stroke, small and clear, with a little of the sea in it
  'ship-bell': { kind: 'seq', dur: 2.2, vol: 0.55, far: TILE_SIZE * 50, parts: [
    { at: 0, kind: 'burst', freq: 2100, q: 5, dur: 0.03, vol: 0.35 },
    { at: 0, kind: 'blip', wave: 'sine', f0: 784, f1: 781, dur: 2.2, vol: 0.8 },
    { at: 0, kind: 'blip', wave: 'sine', f0: 1570, f1: 1564, dur: 1.2, vol: 0.4 },
    { at: 0, kind: 'blip', wave: 'triangle', f0: 393, f1: 391, dur: 1.6, vol: 0.3 } ] },
  // the ogre's hammer at his smelter (pocket/life-mountain.js): a heavy knock and the iron ringing after it; and the
  // drum in the Mountain King's hall, a skin as wide as a room, with two notes over the low one, which are what a phone
  // can sound of it. One is meant to follow either, so they carry (`far`).
  'ogre-hammer': { kind: 'seq', dur: 0.9, vol: 0.85, far: TILE_SIZE * 40, parts: [
    { at: 0, kind: 'burst', freq: 480, q: 1.3, dur: 0.08, vol: 1 },
    { at: 0, kind: 'rumble', freq: 75, dur: 0.22, vol: 0.5 },
    { at: 0.01, kind: 'blip', wave: 'triangle', f0: 1175, f1: 1165, dur: 0.85, vol: 0.4 },
    { at: 0.01, kind: 'blip', wave: 'triangle', f0: 1870, f1: 1850, dur: 0.45, vol: 0.22 } ] },
  'king-drum': { kind: 'seq', dur: 0.6, vol: 0.9, far: TILE_SIZE * 190, parts: [
    { at: 0, kind: 'blip', wave: 'triangle', f0: 118, f1: 52, dur: 0.6, vol: 1 },
    { at: 0, kind: 'blip', wave: 'triangle', f0: 236, f1: 120, dur: 0.3, vol: 0.5 },
    { at: 0, kind: 'burst', freq: 380, q: 1.2, dur: 0.05, vol: 0.45 } ] },
  // the strand's sea as it draws back (pocket/kaleva-ebb.js): a hiss that goes away over four
  // seconds (one sweep dies too soon: each further one is lower and softer), stones rolling after
  // it, and a gull that cries over it, twice
  'sea-ebbs': { kind: 'seq', dur: 4.2, vol: 0.8, parts: [
    { at: 0, kind: 'swoosh', f0: 2400, f1: 420, dur: 4, vol: 1 },
    { at: 0.7, kind: 'swoosh', f0: 2000, f1: 400, dur: 3.2, vol: 0.75 },
    { at: 1.5, kind: 'swoosh', f0: 1600, f1: 360, dur: 2.6, vol: 0.5 },
    { at: 2.4, kind: 'swoosh', f0: 1200, f1: 320, dur: 1.8, vol: 0.3 },
    { at: 0.1, kind: 'rumble', freq: 70, dur: 2.2, vol: 0.45 },
    { at: 0.8, kind: 'blip', wave: 'triangle', f0: 1500, f1: 1000, dur: 0.35, vol: 0.3 },
    { at: 2.2, kind: 'blip', wave: 'triangle', f0: 1500, f1: 1000, dur: 0.35, vol: 0.2 } ] },
  // the whirl off the pier's end (pocket/kaleva-shore.js), one murmur after another while he is
  // near: water going round, low, and lost not far beyond where the last of them begins (`far`)
  'whirl-murmur': { kind: 'seq', dur: 2.4, vol: 0.75, far: TILE_SIZE * 11, parts: [
    { at: 0, kind: 'swoosh', f0: 260, f1: 620, dur: 1.3, vol: 0.5 },
    { at: 0.5, kind: 'swoosh', f0: 480, f1: 640, dur: 1.2, vol: 0.5 },
    { at: 1, kind: 'swoosh', f0: 640, f1: 240, dur: 1.4, vol: 0.5 },
    { at: 0, kind: 'rumble', freq: 58, dur: 2.2, vol: 0.3 },
    { at: 0.8, kind: 'rumble', freq: 52, dur: 1.6, vol: 0.3 } ] },
  'drag':           { kind: 'rumble', freq: 60,  dur: 0.30, vol: 0.8 },
  'sink':           { kind: 'swoosh', f0: 500, f1: 120, dur: 0.45, vol: 0.5 },
  // the piper's flute: four pitches (D5 G5 A5 B5) a tune is strung from (systems/tune.js)
  'flute-0':        { kind: 'blip',   wave: 'triangle', f0: 587,  f1: 587,  dur: 0.16, vol: 0.55 },
  'flute-1':        { kind: 'blip',   wave: 'triangle', f0: 784,  f1: 784,  dur: 0.16, vol: 0.55 },
  'flute-2':        { kind: 'blip',   wave: 'triangle', f0: 880,  f1: 880,  dur: 0.16, vol: 0.55 },
  'flute-3':        { kind: 'blip',   wave: 'triangle', f0: 988,  f1: 988,  dur: 0.16, vol: 0.55 },
  'erupt':          { kind: 'rumble', freq: 85,  dur: 0.40, vol: 0.9 },
  'wraith-touch':   { kind: 'swoosh', f0: 900,  f1: 200,  dur: 0.20, vol: 0.3 },
  'wraith-burn':    { kind: 'burst', freq: 1800, q: 0.7, dur: 0.30, vol: 0.35 },
  // Kalevanlinna's stocks: a low falling hoot from the crowd, a soft wet thud
  'jeer':           { kind: 'swoosh', f0: 520, f1: 220, dur: 0.45, vol: 0.5 },
  'splat':          { kind: 'burst',  freq: 240,  q: 0.7,  dur: 0.12, vol: 0.6 },
  // Kalevanlinna's town (wilds/city/ambience.js). All quieter than a blow, and
  // positioned: they fade out over FAR_PX like everything else. Not heard, only
  // shaped from the nearest recipes; tune them with tools/sfx-audition.
  // a murmur is a train of these: short low breathy puffs of crowd (pitch jitters per play)
  'city-murmur':    { kind: 'burst',  freq: 320,  q: 0.5,  dur: 0.10, vol: 0.22 },
  // the smith's hammer on iron: a short bright clink
  'hammer':         { kind: 'burst',  freq: 1100, q: 2.5,  dur: 0.09, vol: 0.55 },
  // a gull's mew: a thin falling cry
  'gull':           { kind: 'blip',   wave: 'triangle', f0: 1500, f1: 1000, dur: 0.35, vol: 0.3 },
  // pigeons lifting: a quick papery flutter
  'wings':          { kind: 'swoosh', f0: 2400, f1: 900, dur: 0.22, vol: 0.3 },
  // the inn at night: a muffled rattle of voices and mugs
  'tavern':         { kind: 'burst',  freq: 520,  q: 0.4,  dur: 0.22, vol: 0.25 },
  // the crier's hand bell: a small bright ding, higher and shorter than the church bell
  'crier-bell':     { kind: 'blip',   wave: 'triangle', f0: 1900, f1: 1850, dur: 0.25, vol: 0.4 },
  // a patrol's boots on cobbles: a soft low thud
  'boots':          { kind: 'burst',  freq: 140,  q: 1.0,  dur: 0.06, vol: 0.3 },
  // a dog's bark: a short falling yap
  'bark':           { kind: 'blip',   wave: 'square', f0: 420, f1: 220, dur: 0.12, vol: 0.4 },
  // The coach (game.js, wilds/coach-ride.js): a whip's crack and the hooves
  // setting off, closer and closer together; while it rolls a quiet
  // clip-clop on the beat (a knock and a lighter one after it, every
  // HOOF_EVERY s); and on arriving the hooves slowing, farther and farther
  // apart, and the cart's creak as it stops. Quieter than a blow, like the town.
  'coach-go': { kind: 'seq', dur: 1.25, vol: 0.4, parts: [
    { at: 0, kind: 'swoosh', f0: 600, f1: 3200, dur: 0.06, vol: 0.5 },
    { at: 0.05, kind: 'burst', freq: 2600, q: 3, dur: 0.05, vol: 0.9 },
    hoof(0.35, 0.6), hoof(0.62, 0.65), hoof(0.84, 0.7), hoof(1.0, 0.7), hoof(1.14, 0.7),
  ] },
  'coach-hoof': { kind: 'seq', dur: 0.2, vol: 0.25, parts: [hoof(0, 0.7), hoof(0.11, 0.45)] },
  // A sandstorm's gust (wilds/storm.js, one every STORM.windEvery s while it
  // blows hard): a low roar of wind rising and falling, and the hiss of sand
  // in it. Positionless, quieter than a blow, over before the next gust.
  'storm-wind': { kind: 'seq', dur: 2.4, vol: 0.32, parts: [
    { at: 0, kind: 'swoosh', f0: 180, f1: 420, dur: 0.9, vol: 0.45 },
    { at: 0.5, kind: 'swoosh', f0: 460, f1: 160, dur: 1.9, vol: 0.9 },
    { at: 0.35, kind: 'burst', freq: 3400, q: 0.6, dur: 1.6, vol: 0.35 },
  ] },
  // The desert's creatures (systems/monsters/skorpioni.js, hiekkamato.js,
  // kuoppaleuka.js, the jackal in systems/npc.js) and the poison's bite.
  'poison':    { kind: 'blip',   wave: 'triangle', f0: 300, f1: 180, dur: 0.22, vol: 0.5 },
  'sting':     { kind: 'seq', dur: 0.2, vol: 0.7, parts: [
    { at: 0, kind: 'swoosh', f0: 1800, f1: 600, dur: 0.08, vol: 0.8 },
    { at: 0.07, kind: 'burst', freq: 1400, q: 3, dur: 0.06, vol: 1 } ] },
  'burrow':    { kind: 'rumble', freq: 48, dur: 0.45, vol: 0.45 },
  'worm-erupt': { kind: 'seq', dur: 0.7, vol: 1, parts: [
    { at: 0, kind: 'rumble', freq: 60, dur: 0.6, vol: 1 },
    { at: 0.02, kind: 'swoosh', f0: 200, f1: 1600, dur: 0.3, vol: 0.7 } ] },
  'sand-toss': { kind: 'swoosh', f0: 500, f1: 1500, dur: 0.22, vol: 0.5 },
  'sand-land': { kind: 'burst',  freq: 320, q: 0.7, dur: 0.18, vol: 0.7 },
  'yip':       { kind: 'seq', dur: 0.36, vol: 0.5, parts: [
    { at: 0, kind: 'blip', wave: 'triangle', f0: 700, f1: 1100, dur: 0.1, vol: 1 },
    { at: 0.16, kind: 'blip', wave: 'triangle', f0: 800, f1: 1300, dur: 0.12, vol: 0.9 } ] },
  // The mountain trolls. The drum is heard from far off (the engine's own
  // falloff): a low thud with a skin's knock on it. A blow on the slab rings
  // like stone on iron. Stones land with a crack and a short rumble; the
  // King's boulder grinds as it sets off, his stomp is the deepest thing in
  // the game, and his bellow a long falling roar.
  'drum': { kind: 'seq', dur: 0.2, vol: 0.75, parts: [
    { at: 0, kind: 'blip', wave: 'triangle', f0: 150, f1: 70, dur: 0.16, vol: 1 },
    { at: 0, kind: 'burst', freq: 420, q: 1.4, dur: 0.05, vol: 0.6 } ] },
  'clank': { kind: 'seq', dur: 0.14, vol: 0.7, parts: [
    { at: 0, kind: 'burst', freq: 2400, q: 6, dur: 0.09, vol: 1 },
    { at: 0.01, kind: 'blip', wave: 'square', f0: 980, f1: 760, dur: 0.07, vol: 0.4 } ] },
  'rockfall': { kind: 'seq', dur: 0.5, vol: 0.9, parts: [
    { at: 0, kind: 'burst', freq: 260, q: 0.8, dur: 0.16, vol: 1 },
    { at: 0.03, kind: 'rumble', freq: 70, dur: 0.45, vol: 0.8 } ] },
  'boulder': { kind: 'seq', dur: 1.0, vol: 0.8, parts: [
    { at: 0, kind: 'burst', freq: 200, q: 0.7, dur: 0.14, vol: 0.8 },
    { at: 0.05, kind: 'rumble', freq: 52, dur: 0.95, vol: 1 } ] },
  'stomp': { kind: 'seq', dur: 0.7, vol: 1, parts: [
    { at: 0, kind: 'rumble', freq: 42, dur: 0.7, vol: 1 },
    { at: 0, kind: 'burst', freq: 150, q: 0.7, dur: 0.2, vol: 0.9 } ] },
  'troll-bellow': { kind: 'seq', dur: 1.1, vol: 0.8, parts: [
    { at: 0, kind: 'blip', wave: 'square', f0: 190, f1: 85, dur: 1.1, vol: 0.7 },
    { at: 0.05, kind: 'swoosh', f0: 420, f1: 160, dur: 1.0, vol: 0.8 } ] },
  // The marsh coven. A para's three spindle legs tick on the ground; with
  // nothing to steal it blows a raspberry. A hex leaves the witch's finger
  // with a rising shimmer and takes hold with a fall and a croak. Needles
  // click, the cupping horn sucks and pops, a viper hisses, Syöjätär spits.
  'para-skitter': { kind: 'seq', dur: 0.26, vol: 0.35, parts: [0, 0.06, 0.12, 0.18].map((at, i) =>
    ({ at, kind: 'burst', freq: 3000 + i * 200, q: 4, dur: 0.035, vol: 1 })) },
  'raspberry': { kind: 'seq', dur: 0.4, vol: 0.5, parts: [
    { at: 0, kind: 'burst', freq: 190, q: 0.5, dur: 0.38, vol: 0.9 },
    { at: 0, kind: 'blip', wave: 'square', f0: 130, f1: 85, dur: 0.36, vol: 0.5 } ] },
  'hex-cast': { kind: 'seq', dur: 0.36, vol: 0.55, parts: [
    { at: 0, kind: 'swoosh', f0: 500, f1: 2400, dur: 0.3, vol: 0.8 },
    { at: 0.08, kind: 'blip', wave: 'triangle', f0: 880, f1: 1320, dur: 0.26, vol: 0.6 } ] },
  'hex-hit': { kind: 'seq', dur: 0.5, vol: 0.7, parts: [
    { at: 0, kind: 'blip', wave: 'triangle', f0: 1300, f1: 300, dur: 0.24, vol: 0.8 },
    { at: 0.26, kind: 'blip', wave: 'square', f0: 150, f1: 230, dur: 0.1, vol: 0.7 },
    { at: 0.38, kind: 'blip', wave: 'square', f0: 150, f1: 240, dur: 0.1, vol: 0.6 } ] },
  'knit': { kind: 'seq', dur: 0.16, vol: 0.3, parts: [
    { at: 0, kind: 'burst', freq: 4200, q: 5, dur: 0.03, vol: 1 },
    { at: 0.1, kind: 'burst', freq: 3800, q: 5, dur: 0.03, vol: 0.8 } ] },
  'cup': { kind: 'seq', dur: 0.36, vol: 0.5, parts: [
    { at: 0, kind: 'swoosh', f0: 900, f1: 300, dur: 0.26, vol: 0.7 },
    { at: 0.28, kind: 'burst', freq: 520, q: 3, dur: 0.06, vol: 1 } ] },
  'hiss': { kind: 'burst', freq: 5200, q: 0.7, dur: 0.35, vol: 0.4 },
  'spit': { kind: 'seq', dur: 0.2, vol: 0.6, parts: [
    { at: 0, kind: 'burst', freq: 700, q: 1, dur: 0.05, vol: 0.9 },
    { at: 0.03, kind: 'swoosh', f0: 1300, f1: 420, dur: 0.16, vol: 0.8 } ] },
  // The seal folk. The song is four soft notes, up and back (it sounds once a
  // beat while she sings, so it is short and quiet); a bark is two short
  // yelps; the gong is a low note that hangs with its octave over it; the
  // walrus snorts through his moustache and comes down like a felled tree.
  'seal-song': { kind: 'seq', dur: 1.1, vol: 0.38, parts: [
    { at: 0, kind: 'blip', wave: 'triangle', f0: 523, f1: 587, dur: 0.26, vol: 0.9 },
    { at: 0.27, kind: 'blip', wave: 'triangle', f0: 659, f1: 659, dur: 0.24, vol: 0.9 },
    { at: 0.53, kind: 'blip', wave: 'triangle', f0: 784, f1: 740, dur: 0.26, vol: 0.8 },
    { at: 0.8, kind: 'blip', wave: 'triangle', f0: 659, f1: 587, dur: 0.3, vol: 0.8 } ] },
  'seal-bark': { kind: 'seq', dur: 0.3, vol: 0.5, parts: [
    { at: 0, kind: 'blip', wave: 'square', f0: 300, f1: 210, dur: 0.11, vol: 1 },
    { at: 0.17, kind: 'blip', wave: 'square', f0: 330, f1: 220, dur: 0.12, vol: 0.9 } ] },
  'harpoon': { kind: 'swoosh', f0: 1500, f1: 2700, dur: 0.13, vol: 0.5 },
  'gong': { kind: 'seq', dur: 1.5, vol: 0.9, parts: [
    { at: 0, kind: 'burst', freq: 900, q: 2, dur: 0.07, vol: 0.7 },
    { at: 0, kind: 'blip', wave: 'triangle', f0: 196, f1: 186, dur: 1.5, vol: 1 },
    { at: 0.01, kind: 'blip', wave: 'triangle', f0: 392, f1: 372, dur: 0.9, vol: 0.4 } ] },
  'flop': { kind: 'seq', dur: 0.6, vol: 1, parts: [
    { at: 0, kind: 'burst', freq: 320, q: 0.6, dur: 0.18, vol: 0.9 },
    { at: 0, kind: 'rumble', freq: 50, dur: 0.6, vol: 1 } ] },
  'walrus-snort': { kind: 'seq', dur: 0.4, vol: 0.6, parts: [
    { at: 0, kind: 'burst', freq: 210, q: 0.8, dur: 0.24, vol: 1 },
    { at: 0.06, kind: 'blip', wave: 'square', f0: 115, f1: 72, dur: 0.32, vol: 0.5 } ] },
  // The shore crab. Its claws knock together while they stand up, faster and faster, for the half second one has to
  // step aside; they close with a clap and a scrape; its shell cracks as it dies.
  'crab-click': { kind: 'seq', dur: 0.5, vol: 0.6, parts: [0, 0.14, 0.26, 0.35, 0.42].map((at, i) =>
    ({ at, kind: 'burst', freq: 2300 + i * 220, q: 7, dur: 0.035, vol: 0.7 + i * 0.07 })) },
  'crab-snap': { kind: 'seq', dur: 0.2, vol: 0.85, parts: [
    { at: 0, kind: 'burst', freq: 1500, q: 2.5, dur: 0.05, vol: 1 },
    { at: 0.02, kind: 'burst', freq: 480, q: 1.2, dur: 0.1, vol: 0.8 },
    { at: 0.06, kind: 'swoosh', f0: 1900, f1: 700, dur: 0.12, vol: 0.35 } ] },
  'crab-crack': { kind: 'seq', dur: 0.3, vol: 0.8, parts: [
    { at: 0, kind: 'burst', freq: 900, q: 1.5, dur: 0.06, vol: 1 },
    { at: 0.05, kind: 'burst', freq: 1700, q: 4, dur: 0.05, vol: 0.7 },
    { at: 0.12, kind: 'burst', freq: 600, q: 1.2, dur: 0.12, vol: 0.6 } ] },
  // What the kinds of dungeon do (systems/dungeon-mechanics.js). A band of
  // spike plates standing up: iron through stone. A mimic's bite: a snap, then
  // its growl. A tomb's lid dragged aside. Bones kicked apart, and bones
  // knocking together as they get up. Loose roof cracking before it comes
  // down (the landing is the trolls' `rockfall`). A glow crystal breaking.
  'spikes': { kind: 'seq', dur: 0.16, vol: 0.55, parts: [
    { at: 0, kind: 'swoosh', f0: 700, f1: 2600, dur: 0.07, vol: 0.7 },
    { at: 0.05, kind: 'burst', freq: 2100, q: 5, dur: 0.08, vol: 1 } ] },
  'mimic': { kind: 'seq', dur: 0.4, vol: 0.9, parts: [
    { at: 0, kind: 'burst', freq: 1300, q: 3, dur: 0.06, vol: 1 },
    { at: 0.07, kind: 'blip', wave: 'square', f0: 170, f1: 90, dur: 0.3, vol: 0.7 } ] },
  'tomb-open': { kind: 'seq', dur: 0.6, vol: 0.8, parts: [
    { at: 0, kind: 'rumble', freq: 62, dur: 0.5, vol: 1 },
    { at: 0.42, kind: 'burst', freq: 260, q: 1.2, dur: 0.12, vol: 0.8 } ] },
  'bones-scatter': { kind: 'seq', dur: 0.26, vol: 0.6, parts: [
    { at: 0, kind: 'burst', freq: 1500, q: 4, dur: 0.05, vol: 1 },
    { at: 0.07, kind: 'burst', freq: 1100, q: 4, dur: 0.05, vol: 0.8 },
    { at: 0.15, kind: 'burst', freq: 1800, q: 4, dur: 0.05, vol: 0.6 } ] },
  'bones-rise': { kind: 'seq', dur: 0.6, vol: 0.7, parts: [
    { at: 0, kind: 'burst', freq: 1200, q: 4, dur: 0.05, vol: 0.7 },
    { at: 0.1, kind: 'burst', freq: 1500, q: 4, dur: 0.05, vol: 0.8 },
    { at: 0.2, kind: 'burst', freq: 1800, q: 4, dur: 0.05, vol: 0.9 },
    { at: 0.28, kind: 'blip', wave: 'triangle', f0: 180, f1: 420, dur: 0.3, vol: 0.6 } ] },
  'rock-crack': { kind: 'seq', dur: 0.5, vol: 0.6, parts: [
    { at: 0, kind: 'burst', freq: 900, q: 2.5, dur: 0.05, vol: 1 },
    { at: 0.14, kind: 'burst', freq: 650, q: 2, dur: 0.06, vol: 0.8 },
    { at: 0.22, kind: 'rumble', freq: 70, dur: 0.28, vol: 0.5 } ] },
  'crystal-break': { kind: 'seq', dur: 0.5, vol: 0.55, parts: [
    { at: 0, kind: 'burst', freq: 3200, q: 6, dur: 0.06, vol: 1 },
    { at: 0.05, kind: 'blip', wave: 'triangle', f0: 1760, f1: 2640, dur: 0.18, vol: 0.6 },
    { at: 0.2, kind: 'blip', wave: 'triangle', f0: 2640, f1: 3520, dur: 0.28, vol: 0.4 } ] },
  // A drink at a well or an oasis's water (wilds/heat.js, once each time the
  // hero comes to it): the splash of water scooped up, then three gulps, each
  // a little lower. Positionless, quieter than a blow.
  'drink': { kind: 'seq', dur: 0.85, vol: 0.4, parts: [
    { at: 0, kind: 'burst', freq: 1600, q: 1.1, dur: 0.12, vol: 0.45 },
    { at: 0.2, kind: 'blip', wave: 'triangle', f0: 340, f1: 190, dur: 0.11, vol: 0.85 },
    { at: 0.43, kind: 'blip', wave: 'triangle', f0: 320, f1: 180, dur: 0.11, vol: 0.8 },
    { at: 0.66, kind: 'blip', wave: 'triangle', f0: 300, f1: 170, dur: 0.12, vol: 0.7 },
  ] },
  'coach-arrive': { kind: 'seq', dur: 1.3, vol: 0.4, parts: [
    hoof(0, 0.7), hoof(0.16, 0.7), hoof(0.36, 0.65), hoof(0.62, 0.55),
    { at: 0.85, kind: 'blip', wave: 'triangle', f0: 340, f1: 210, dur: 0.4, vol: 0.5 },
  ] },
}

// `far`: where it is lost, for a cue that carries farther than the others (its recipe's)
export function falloffGain(distPx, far = FAR_PX) {
  if (distPx <= NEAR_PX) return 1
  if (distPx >= far) return 0
  return (far - distPx) / (far - NEAR_PX)
}

export function panFor(dxPx) {
  return Math.max(-1, Math.min(1, dxPx / FAR_PX)) * PAN_MAX
}

// ---------------------------------------------------------------------------
// Runtime engine — everything below needs a real AudioContext.

export function makeAudio() {
  const audio = {
    ctx: null, master: null, noiseBuf: null,
    lastPlayed: {},     // name -> ctx.currentTime of last play
    voices: [],         // active { stop } handles, oldest first
    warned: {},         // name -> true (one warning per unknown cue)
    muted: false,
    volume: 1,          // the player's setting, 0..1, over MASTER_VOL
    disabled: false,
  }
  const unlock = () => {
    ensureCtx(audio)
    audio.ctx?.resume?.()
    window.removeEventListener('keydown', unlock)
    window.removeEventListener('pointerdown', unlock)
  }
  window.addEventListener('keydown', unlock)
  window.addEventListener('pointerdown', unlock)
  return audio
}

function ensureCtx(audio) {
  if (audio.ctx || audio.disabled) return
  try {
    audio.ctx = new AudioContext()
    audio.master = audio.ctx.createGain()
    audio.master.gain.value = gainOf(audio)
    audio.master.connect(audio.ctx.destination)
    const len = audio.ctx.sampleRate           // 1 s of white noise, shared
    audio.noiseBuf = audio.ctx.createBuffer(1, len, audio.ctx.sampleRate)
    const data = audio.noiseBuf.getChannelData(0)
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1
  } catch (err) {
    console.warn('audio disabled:', err)
    audio.disabled = true
  }
}

const gainOf = audio => (audio.muted ? 0 : MASTER_VOL * audio.volume)
function rampMaster(audio) {
  if (!audio.master) return
  const t = audio.ctx.currentTime             // ~20 ms ramp, no clicks
  audio.master.gain.cancelScheduledValues(t)
  audio.master.gain.setValueAtTime(audio.master.gain.value, t)
  audio.master.gain.linearRampToValueAtTime(gainOf(audio), t + 0.02)
}

// The player's volume setting, 0..1.
export function setVolume(audio, volume) {
  const v = Math.min(1, Math.max(0, Number(volume) || 0))
  if (v === audio.volume) return
  audio.volume = v
  rampMaster(audio)
}

export function playCues(audio, cues, player, muted = false) {
  if (audio.disabled) return
  if (muted !== audio.muted) {
    audio.muted = muted
    rampMaster(audio)
  }
  if (!cues.length || muted) return
  ensureCtx(audio)
  if (!audio.ctx || audio.ctx.state !== 'running') return   // pre-unlock: drop
  for (const cue of cues) {
    try { playCue(audio, cue, player) }
    catch (err) { console.warn(`sfx "${cue.name}" failed:`, err) }
  }
}

function playCue(audio, cue, player) {
  const recipe = RECIPES[cue.name]
  if (!recipe) {
    if (!audio.warned[cue.name]) {
      console.warn(`sfx: no recipe for cue "${cue.name}"`)
      audio.warned[cue.name] = true
    }
    return
  }
  const now = audio.ctx.currentTime
  if (now - (audio.lastPlayed[cue.name] ?? -Infinity) < THROTTLE_S) return

  let gain = 1, pan = 0
  if (cue.px !== undefined && player) {
    const dx = cue.px - player.px, dy = cue.py - player.py
    gain = falloffGain(Math.hypot(dx, dy), recipe.far)
    if (gain <= 0) return
    pan = panFor(dx)
  }
  audio.lastPlayed[cue.name] = now
  while (audio.voices.length >= MAX_VOICES) audio.voices.shift().stop()

  const out = audio.ctx.createGain()
  const panner = audio.ctx.createStereoPanner()
  panner.pan.value = pan
  out.connect(panner)
  panner.connect(audio.master)

  const handle = { stop: playRecipe(audio, recipe, out, gain) }
  audio.voices.push(handle)
  setTimeout(() => {
    const i = audio.voices.indexOf(handle)
    if (i !== -1) audio.voices.splice(i, 1)
  }, recipe.dur * 1000 + 100)
}

const jitter = () => 0.95 + Math.random() * 0.1   // ±5 % pitch variance

function playRecipe(audio, r, out, gain) {
  if (r.kind === 'seq') {
    const stops = r.parts.map(p => playPart(audio, p, out, gain * r.vol, p.at))
    return () => stops.forEach(stop => stop())
  }
  return playPart(audio, r, out, gain, 0)
}

// One basic sound, `at` seconds from now, through its own envelope into `out`.
function playPart(audio, r, out, gain, at) {
  const ctx = audio.ctx
  const t0 = ctx.currentTime + at
  const t1 = t0 + r.dur
  const j = jitter()
  const env = ctx.createGain()
  env.gain.setValueAtTime(gain * r.vol, t0)
  env.gain.exponentialRampToValueAtTime(0.001, t1)
  env.connect(out)
  out = env
  const started = []

  if (r.kind === 'blip') {
    const osc = ctx.createOscillator()
    osc.type = r.wave
    osc.frequency.setValueAtTime(r.f0 * j, t0)
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, r.f1 * j), t1)
    osc.connect(out)
    osc.start(t0); osc.stop(t1)
    started.push(osc)
  } else if (r.kind === 'burst' || r.kind === 'swoosh') {
    const src = ctx.createBufferSource()
    src.buffer = audio.noiseBuf
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.Q.value = r.q ?? 1
    if (r.kind === 'burst') bp.frequency.setValueAtTime(r.freq * j, t0)
    else {
      bp.frequency.setValueAtTime(r.f0 * j, t0)
      bp.frequency.exponentialRampToValueAtTime(Math.max(1, r.f1 * j), t1)
    }
    src.connect(bp); bp.connect(out)
    src.start(t0); src.stop(t1)
    started.push(src)
  } else if (r.kind === 'rumble') {
    const osc = ctx.createOscillator()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(r.freq * j, t0)
    const noise = ctx.createBufferSource()
    noise.buffer = audio.noiseBuf
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = r.freq * 4
    osc.connect(out)
    noise.connect(lp); lp.connect(out)
    osc.start(t0); osc.stop(t1)
    noise.start(t0); noise.stop(t1)
    started.push(osc, noise)
  }
  return () => started.forEach(n => { try { n.stop() } catch {} })
}
