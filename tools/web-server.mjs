// Static server for the web release: serves renderer/ as the web root.
//   npm run web   ->  http://localhost:8080
// Any static host works equally well (the game is plain files + web-shim.js);
// this exists so "set up a server" is one command. The same server also
// carries the PvP WebSocket on /pvp.
//
// TRUST_PROXY=1 takes a client's address from the last X-Forwarded-For entry,
// for running behind a proxy that appends it (Cloud Run, nginx, Caddy; the
// Dockerfile sets it). Leave it unset when clients connect directly: the header
// is theirs to fake then, and the per-IP limits would be theirs to dodge.
import * as http from 'node:http'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'
import { attachPvp } from '../server/pvp-server.js'
import { makeStaticHandler } from '../server/static.js'
import { watchTileSheet, readTileSheet } from '../server/tile-sheet.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../renderer')
const PORT = process.env.PORT ? Number(process.env.PORT) : 8080
const TRUST_PROXY = process.env.TRUST_PROXY === '1'

// The tiles packed into one picture (server/tile-sheet.js). The Docker image
// carries it packed ahead (TILE_SHEET_DIR: packing at start took 18 s on a
// Cloud Run cold start); elsewhere it is packed before the server listens
// (about a second), so no request or PvP room waits behind it, and repacked
// when a tile changes. Without it the game still loads every tile as its own file.
const files = {}
try {
  const t0 = Date.now()
  const sheet = process.env.TILE_SHEET_DIR ? readTileSheet(process.env.TILE_SHEET_DIR) : watchTileSheet(path.join(ROOT, 'assets/tiles'))
  files['assets/tile-sheet.png'] = sheet.png
  files['assets/tile-sheet.json'] = sheet.json
  console.log(`tile sheet: ${JSON.parse(sheet.json()).names.length} tiles, ${Math.round(sheet.png().length / 1024)} KiB, ready in ${Date.now() - t0} ms`)
} catch (e) { console.warn(`tile sheet: not built (${e.message}); tiles load one file each`) }

const server = http.createServer(makeStaticHandler(ROOT, { files }))
attachPvp(server, { trustProxy: TRUST_PROXY })
server.listen(PORT, () => console.log(`dungeon-crawler web: http://localhost:${PORT}  (pvp on ws://localhost:${PORT}/pvp)`
  + (TRUST_PROXY ? '  client IPs from X-Forwarded-For' : '')))
