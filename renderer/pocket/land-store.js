// The Kalevanlinna map's stored regions (land-file.js), got when the map is
// opened and kept for the next time. DOM-free.
import { REGIONS } from './kaleva.js'
import { wholeLand } from './land-file.js'

// what the player is told when they, or the map's pictures (kaleva-art.js), cannot be had
export const SORRY = 'The map could not be loaded. Check the connection and try again.'

// `load(name)` resolves to a region's file (gzipped). get() resolves to every
// region's land by name, unzipped; it throws an Error with the player's words
// if one cannot be had, does not come in time, is not whole or is something else
// (a page a network answers with, a file of another version), and then the next
// get() asks for that one again. `second`: how many ms a second has (the tests).
export function makeLandStore(load, { second = 1000 } = {}) {
  const had = {}
  const fetchLand = async name => wholeLand(await unzip(await inTime(load(name), second)), name)
  const land = name => had[name] ??= fetchLand(name).catch(e => { delete had[name]; throw e })
  return {
    async get() {
      try {
        const lands = await Promise.all(REGIONS.map(land))
        return Object.fromEntries(REGIONS.map((name, i) => [name, lands[i]]))
      } catch (cause) { throw new Error(SORRY, { cause }) }
    },
  }
}

// What `answer` resolves to, or a failure if it is still out after PATIENCE
// seconds: nothing else would ever say that a connection has gone quiet, and the
// next try would wait for the same dead answer. The seconds are counted while
// the page runs and not by the clock: its pictures can hold it up for half a
// minute, and what came in meanwhile is only read after.
const PATIENCE = 30
export function inTime(answer, second = 1000) {
  let left = PATIENCE, count
  const late = new Promise((_, no) => { count = setInterval(() => { if (!--left) no(new Error(`no answer in ${PATIENCE} seconds`)) }, second) })
  return Promise.race([answer, late]).finally(() => clearInterval(count))
}

// (gzip carries the length and a checksum: what is cut short throws)
async function unzip(bytes) {
  const plain = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  return new Uint8Array(await new Response(plain).arrayBuffer())
}
