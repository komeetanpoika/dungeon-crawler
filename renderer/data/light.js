// The numbers of the light pass: what each kind of light looks like and how
// dark each dungeon level is. r is in tiles, a is strength (1 = daylight at
// the heart), rgb is 0..255. Tune here; nothing else holds a light's number.
export const LIGHT = {
  band: 0.2, faceBack: 0.3, bodyShade: 0.45, shadowLen: 44, reachArt: 112, bins: 720,
  cap: 4,                       // lights worked anew in full per frame (a still light whose work is kept takes no place)
  keep: 40,                     // the work of lights that stand still, kept for at most this many (more while all are in use)
  heroKeep: 0.1,                // the hero's light is kept once he has stood this long (s)
  bakeFrame: 2,                 // chunks of fixed light (torches, candles, crystals, stairs) baked anew at most this many a frame
  bakeKeep: 48,                 // and their bakes kept for at most this many chunks (the cavern, the largest level, is 28)
  dayShare: 0.35,               // the share of its strength a light keeps in full daylight
  zone: { max: 3, gap: 3 },     // a fire patch: at most 3 lights, none further than 3 tiles from a tile of it
  core: { r: 0.3, a: 0.7 },
  addK: 120,                    // what is past daylight, laid on at this much of a byte per unit
  glowK: 0.62,                  // a glow stamp lays this share of its colour on at its heart
  // the pass goes plain when its last 2 s took over 4 ms a frame on the mean, full again after 10 s under
  // 2 ms; a trip within `again` s of going full holds plain twice as long (up to `maxOver` s), `calm` s full
  // with no trip brings the hold back to 10 s, and a frame counts as at most `clip` × 4 ms (one hitch is not slow)
  watchdog: { tripMs: 4, tripOver: 2, clearMs: 2, clearOver: 10, again: 30, maxOver: 320, calm: 60, clip: 4 },
}

export const LIGHTS = {
  fireball: { rgb: [255, 140, 50],  r: 3.8, a: 1.2, flick: 0.1, core: true },
  burst:    { rgb: [255, 205, 130], r: 6.2, a: 1.9, core: true },
  zone:     { rgb: [255, 128, 40],  r: 3.9, a: 0.9 },
  spark:    { r: 2.0, a: 0.7, core: true },            // rgb: the projectile's own colour
  strike:   { rgb: [255, 255, 255], r: 7,   a: 2.0 },
  campfire: { rgb: [255, 160, 60],  r: 4.5, a: 1.0 },
  blueFire: { rgb: [120, 170, 255], r: 4.5, a: 1.0 },
  hero:     { rgb: [255, 205, 150], r: 3.2, a: 0.5, flick: 0.03 },
  torch:    { rgb: [255, 170, 90],  r: 3.4, a: 0.7, core: false },   // what the dressing hangs on a dark dungeon's wall (FIXTURES)
  stairs:   { rgb: [150, 190, 255], r: 2.4, a: 0.35, core: false },  // one over each run of a dark dungeon's stair cells
}

// What gives light of the things the dressing (dungeon/dress.js, its kits in
// data/dungeon-kits.js) hangs on a wall's face or lays on a floor, by the
// name it puts in the cell's overlay; a name not here gives none. Each is a
// fixed light (systems/light.js placeLightsOf): `hung` says it hangs on a
// face (its light just south of it) or lies (its light at its cell's middle);
// left out, it is as the dressing put it, on a wall or on a floor.
export const FIXTURES = {
  in_torch:          { ...LIGHTS.torch, hung: true },
  in_candle:         { rgb: [255, 190, 110], r: 1.8, a: 0.45, hung: false },
  dg_cave_crystal_0: { rgb: [110, 215, 255], r: 2.0, a: 0.4 },
  dg_cave_crystal_1: { rgb: [110, 215, 255], r: 2.0, a: 0.4 },
}

// By state.level (Dungeon Rush and the Wilds' caves); a level not here has no
// dark. Level 6 is the old overworld (systems/map.js generateOverworld), open
// air, so it has none.
export const DUNGEON_DARK = {
  1: { dark: 0.7, ambient: [52, 56, 104] }, 2: { dark: 0.7, ambient: [52, 56, 104] },
  3: { dark: 0.7, ambient: [96, 72, 48] },  4: { dark: 0.7, ambient: [36, 44, 96] },
  5: { dark: 0.7, ambient: [96, 40, 40] },
}
