// The ground a planned region is laid with where no piece of the generator's
// lays it: a tile of each kind, picked by the cell and the plan's seed.
// Pure; DOM-free.
import { hash, hashInt } from '../wilds/rand.js'
import { DIRT } from '../terrain/kit.js'
import { MTN } from '../terrain/mountain.js'

// (the mountain floor's plain pictures: the rest are gritty, or have stones on them)
const PLAIN = MTN.ground.slice(0, 7)
export const floorSkin = (seed, x, y) => PLAIN[hashInt(seed, x, y, 41) % PLAIN.length]
export const dirtSkin = (seed, x, y) => DIRT[hashInt(seed, x, y, 42) % DIRT.length]
// (as the generator lays its grass)
export const grassSkin = (seed, x, y) => { const u = hash(seed, x, y, 44); return u < 0.95 ? 'ow_grass_0' : u < 0.975 ? 'ow_grass_1' : 'ow_grass_2' }
