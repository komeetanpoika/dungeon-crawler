// The big pictures of the Kalevanlinna map: its places kept as pictures
// (data/monuments.js), the light of the lock in the copper bowl, and the sheets
// of the map's own scenery (data/scenery-kaleva.js), and the strand's: what stands
// and lies there, the squares its rules put together, and the sheets its ground is
// painted from and its waves are on. Asked for when the map is opened, and by no other map.
import { MONUMENTS, squareName } from '../data/monuments.js'
import { COPPER_ROCK, sheetSquare, marshSquare } from '../data/scenery-kaleva.js'
import { thingSquare, tideSquare } from '../data/strand-things.js'
import { addSquares, loadPicture } from '../render/sheet.js'
import { SORRY, inTime } from './land-store.js'

const DIR = new URL('../assets/kaleva', import.meta.url).href
const LAYERS = { g: 'ground', s: 'stands' }
const LIGHT = ['shine', 'bloom', 'fire']

// Every square of the places and of the scenery's sheets into `sprites`, by the
// name it goes by, and for copper rock the tile of the rock it is, which has to
// be loaded already (a look without scenery draws every cell's own tile). All
// of the pictures or none: if one cannot be had, or does not come in time
// (land-store.js), this throws an Error with the player's words and `sprites` is
// as it was; whoever calls again asks for them again. Hands back the lock's
// three pictures and the strand's sheets (`grounds`: render/beds.js readGrounds; `waves` and `spray`: render/waves.js). `second`: how many ms a second has (the tests).
export async function loadKalevaArt(sprites, load = loadPicture, { second } = {}) {
  const get = file => inTime(load(`${DIR}/${file}.png`), second)
  const places = Object.keys(MONUMENTS).flatMap(id => Object.entries(LAYERS).map(([layer, file]) => ({ id, layer, file: `${id}-${file}` })))
  let pictures, light, sheets
  try {
    [pictures, light, sheets] = await Promise.all([places.map(p => p.file), LIGHT.map(n => `lock-${n}`), ['scenery', 'marsh', 'strand-things', 'strand-squares', 'strand-grounds', 'strand-waves', 'strand-spray']].map(files => Promise.all(files.map(get))))
  } catch (cause) { throw new Error(SORRY, { cause }) }
  places.forEach(({ id, layer }, i) => addSquares(sprites, pictures[i], (col, row) => squareName(id, layer, col, row)))
  const [scenery, marsh, things, squares, grounds, waves, spray] = sheets
  addSquares(sprites, scenery, sheetSquare)
  addSquares(sprites, marsh, marshSquare)
  addSquares(sprites, things, thingSquare)
  addSquares(sprites, squares, tideSquare)
  for (const [copper, n] of Object.entries(COPPER_ROCK)) if (sprites[n]) sprites[copper] = sprites[n]
  return { lock: Object.fromEntries(LIGHT.map((n, i) => [n, light[i]])), grounds, waves, spray }
}
