// A level of the game's generator as the game dresses it (dungeon/dressed.js
// dressLevel, without the look in use: the depth's own kit), the same on
// every run: Math.random seeded for the generator, a seeded rng for the dress.
import { generateLevel } from '../../renderer/systems/map.js'
import { LEVEL_CONFIG } from '../../renderer/data/levels.js'
import { dressDungeon } from '../../renderer/dungeon/dress.js'
import { kitFor } from '../../renderer/data/dungeon-kits.js'
import { shutBy } from '../../renderer/dungeon/dressed.js'

export const mulberry = seed => { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }

export function plainLevel(depth, seed) {
  const real = Math.random, cfg = LEVEL_CONFIG.find(c => c.depth === depth)
  Math.random = mulberry(seed)
  try { return generateLevel(depth, cfg.mapW, cfg.mapH, {}) } finally { Math.random = real }
}

export function dressedLevel(depth, seed) {
  const lvl = plainLevel(depth, seed)
  dressDungeon(lvl.map, kitFor(depth), { depth, rng: mulberry(seed * 7 + 1), taken: new Set(lvl.entitySpawns.map(e => `${e.x},${e.y}`)), shut: shutBy(lvl.entitySpawns) })
  return lvl
}
