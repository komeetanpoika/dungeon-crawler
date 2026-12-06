// Light lab: the tuning page of the game's light pass. A real dungeon room
// and a real Wilds village, by night and by day, each drawn by the game's own
// Renderer without the pass and with it, side by side, with the bench that
// weighs the pass against its frame budget. Nothing in renderer/ reads it.
//
//   node tools/light-lab/serve.mjs [port]   -> http://127.0.0.1:5197
import * as http from 'node:http'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
// The renderer directory is the web root, so the game's own module imports
// and './assets/tiles/...' paths resolve exactly as they do in the game; the
// lab's own files answer under /lab/.
const ROOT = path.resolve(HERE, '../../renderer')
const PORT = Number(process.argv[2] ?? process.env.PORT ?? 5197)
const TYPES = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.png': 'image/png', '.json': 'application/json',
  '.css': 'text/css', '.html': 'text/html; charset=utf-8' }

http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x')
  const send = (code, body, type) => { res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store' }); res.end(body) }
  try {
    let file
    if (u.pathname === '/' || u.pathname === '/index.html') file = path.join(HERE, 'index.html')
    else if (u.pathname.startsWith('/lab/')) {
      file = path.join(HERE, path.normalize(u.pathname.slice(5)).replace(/^(\.\.[/\\])+/, ''))
      if (!file.startsWith(HERE)) return send(404, 'not found', 'text/plain')
    } else {
      file = path.join(ROOT, path.normalize(u.pathname).replace(/^(\.\.[/\\])+/, ''))
      if (!file.startsWith(ROOT)) return send(404, 'not found', 'text/plain')
    }
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) return send(404, 'not found', 'text/plain')
    send(200, fs.readFileSync(file), TYPES[path.extname(file)] ?? 'application/octet-stream')
  } catch (e) { send(500, String(e), 'text/plain') }
}).listen(PORT, '127.0.0.1', () => console.log(`light lab -> http://127.0.0.1:${PORT}`))
