// The numbers of the light pass: what each kind of light looks like and how
// dark each dungeon level is. r is in tiles, a is strength (1 = daylight at
// the heart), rgb is 0..255. Tune here; nothing else holds a light's number.
export const LIGHT = {
  band: 0.2, faceBack: 0.3, bodyShade: 0.45, shadowLen: 44, reachArt: 112, bins: 720,
  cap: 4,                       // lights worked in full per frame
  dayShare: 0.35,               // the share of its strength a light keeps in full daylight
  zone: { max: 3, gap: 3 },     // a fire patch: at most 3 lights, none further than 3 tiles from a tile of it
  core: { r: 0.3, a: 0.7 },
  watchdog: { tripMs: 4, tripOver: 2, clearMs: 2, clearOver: 10 },
}

export const LIGHTS = {
  fireball: { rgb: [255, 140, 50],  r: 3.8, a: 1.2, flick: 0.1, core: true },
  burst:    { rgb: [255, 205, 130], r: 6.2, a: 1.9, core: true },
  zone:     { rgb: [255, 128, 40],  r: 3.9, a: 0.9 },
  spark:    { r: 2.0, a: 0.7, core: true },            // rgb: the projectile's own colour
  strike:   { rgb: [255, 255, 255], r: 7,   a: 2.0 },
  campfire: { rgb: [255, 160, 60],  r: 4.5, a: 1.0 },
  blueFire: { rgb: [120, 170, 255], r: 4.5, a: 1.0 },
  hero:     { rgb: [255, 205, 150], r: 3.2, a: 0.72, flick: 0.03 },
}

// By state.level; a level not here has no dark.
export const DUNGEON_DARK = {
  1: { dark: 0.4, ambient: [52, 56, 104] }, 2: { dark: 0.4, ambient: [52, 56, 104] },
  3: { dark: 0.4, ambient: [96, 72, 48] },  4: { dark: 0.4, ambient: [36, 44, 96] },
  5: { dark: 0.4, ambient: [96, 40, 40] },  6: { dark: 0.4, ambient: [72, 76, 92] },
}
