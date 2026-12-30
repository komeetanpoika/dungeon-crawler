// The scenery lab's server: the repository as plain files, so the gallery
// page imports the game's own modules (renderer/) and the lab's side by side.
// tools/pocket/render.mjs --look draws its page over it too.
//
//   node tools/scenery-lab/serve.mjs        ->  http://localhost:5199/  (PORT=… for another)
//
// It prints its process id: stop it with `kill <pid>`, never by a pattern
// (the playtest servers on other ports run node too).
import * as http from 'node:http'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const PORT = Number(process.env.PORT ?? 5199)
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.css': 'text/css' }
const LAB = '/tools/scenery-lab/'

http.createServer((req, res) => {
  let p
  try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname) } catch { res.writeHead(400); res.end(); return }
  if (p === '/') { res.writeHead(302, { location: LAB }); res.end(); return }
  if (p === LAB) p += 'index.html'
  // the game loads its tiles from ./assets/ beside the page, whichever tool's it is
  p = p.replace(/^\/tools\/[\w-]+\/assets\//, '/renderer/assets/')
  const file = path.join(ROOT, p)
  if (!file.startsWith(ROOT + path.sep) || p.includes('/node_modules/') || p.includes('/.')) { res.writeHead(403); res.end(); return }
  fs.readFile(file, (err, body) => {
    if (err) { res.writeHead(404); res.end('not found'); return }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' })
    res.end(body)
  })
}).listen(PORT, '127.0.0.1', () => console.log(`scenery lab: http://localhost:${PORT}/  (pid ${process.pid})`))
