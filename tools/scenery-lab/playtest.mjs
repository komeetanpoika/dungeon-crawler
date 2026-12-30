// A walkable build of the scenery: a copy of the committed tree (so work
// going on in the checkout does not show in it), the web game served from
// the copy, the gallery beside it, and a door page that sets the hero down
// in the deep wood and opens the game, as it is or under another look.
//
//   node tools/scenery-lab/playtest.mjs <dir> [--port 5194] [--lab-port 5199] [--worktree]
//
// --worktree copies the checkout as it stands (every file git tracks or
// would track, changed or new) in place of the committed tree: a walkable
// build of work not committed yet.
//
// <dir> is made new (it must not exist, or be empty). The two servers run
// until this process is stopped: it prints its process id; stop it with
// `kill <pid>`, never by a pattern (other playtest servers run node too).
// In the game F6 goes to the next look (only in a game opened with ?look=).
import { spawn, execFileSync } from 'node:child_process'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const args = process.argv.slice(2)
const opt = (name, fallback) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : fallback }
const asIs = args.includes('--worktree')
const dir = args.find((a, i) => !a.startsWith('--') && (!args[i - 1]?.startsWith('--') || args[i - 1] === '--worktree'))
const port = Number(opt('--port', 5194)), labPort = Number(opt('--lab-port', 5199))
if (!dir) { console.error('usage: playtest.mjs <dir> [--port 5194] [--lab-port 5199]'); process.exit(1) }
const out = path.resolve(dir)
if (fs.existsSync(out) && fs.readdirSync(out).length) { console.error(`${out} is not empty`); process.exit(1) }
fs.mkdirSync(out, { recursive: true })

// the committed tree, and the checkout's node_modules by a link
const tar = path.join(out, '.tree.tar')
if (asIs) {
  const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], { cwd: REPO, maxBuffer: 1 << 28 }).toString().split('\0').filter(f => f && fs.existsSync(path.join(REPO, f)))
  const list = path.join(out, '.files')
  fs.writeFileSync(list, files.join('\0'))
  execFileSync('tar', ['-cf', tar, '--null', '-T', list], { cwd: REPO })
  fs.rmSync(list)
} else execFileSync('git', ['archive', '-o', tar, 'HEAD'], { cwd: REPO })
execFileSync('tar', ['-xf', tar, '-C', out])
fs.rmSync(tar)
fs.symlinkSync(fs.realpathSync(path.join(REPO, 'node_modules')), path.join(out, 'node_modules'))
const commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: REPO }).toString().trim() + (asIs ? ' with the checkout\'s uncommitted work' : '')

// The door page. It lives only in the copy: the game's own tree has no such page.
const { LOOKS, DEFAULT_LOOK } = await import(path.join(out, 'renderer/data/scenery.js'))
const { spotById, SEED } = await import(path.join(out, 'tools/scenery-lab/spots.mjs'))
// where the door can set the hero down: the water of round 6, the villages of round 5, the ground spots of round 4, the deep wood, and the mountain spots of round 2
const spots = ['woodlake', 'river', 'pond', 'pools', 'alake', 'beach', 'boat', 'opensea', 'wadi', 'harbour', 'village', 'vsea', 'vmountain', 'vautumn', 'farmyard', 'inn', 'mill', 'ruin', 'meadow', 'dirt', 'farm', 'ameadow', 'marsh', 'deep', 'pass', 'range'].map(spotById).filter(Boolean)
// round 7, stage 1: where the bridges run now (seed 7): the gallery's two bridge spots, and three places
// the round changed that the gallery has no spot for
const BRIDGES = [
  { ...spotById('river'), id: 'footbridge', title: 'On a footbridge (the full eight cells)' },
  { ...spotById('opensea'), id: 'roadbridge', title: 'On a road\'s bridge over the sea' },
  { id: 'round', title: 'The lake south of home: the road goes round it now', wx: 0, wy: 1, x: 44, y: 48 },
  { id: 'seavillage', title: 'The road into the village by the sea', wx: 4, wy: 2, x: 30, y: 52 },
  { id: 'shut', title: 'A coast where the plank ways are gone', wx: -4, wy: 0, x: 62, y: 40 },
]
// round 7, stage 2: how a bridge is drawn (the pick: stone for a road, timber for a trail, rails on the
// longer timber ones), at the gallery's bridge spots; `waterside` is the game before it
const BRIDGE_BEFORE = 'waterside'
const BRIDGE_SPOTS = ['river', 'railew', 'footew', 'tarn', 'roadew', 'roadsea', 'opensea', 'roadns'].map(spotById).filter(Boolean)
// round 9, the roads: the pick (the paved road, but little of it: only by a town, giving out quickly) at the
// gallery's road spots; `drylands` is the game before it
const ROAD_BEFORE = 'drylands'
const ROAD_SPOTS = ['rcobble', 'rout', 'rmvillage', 'rdvillage', 'rgate', 'inn', 'rfarm', 'rcross'].map(spotById).filter(Boolean)
// round 8, the desert: the pick ("Giants on Windworn's ground", the tall things gathered on the banks of dry
// washes and by water) at the gallery's desert spots; `crossings` draws the same land as the desert was drawn
const DESERT_BEFORE = 'crossings'
const DESERT_SPOTS = ['wash', 'wash2', 'oasis', 'scrub', 'dunes', 'hardpan', 'dvillage', 'dedge', 'stones', 'arch', 'bones', 'druin', 'dcamp', 'dcave', 'dwell'].map(spotById).filter(Boolean)
// round 5's village looks (the user's pick: all of them as varieties, house by house: `hamlet`, the game's look) and round 4's grounds
const ROUND = ['grounded', 'homely', 'thatched'].filter(n => LOOKS[n])
const GROUNDS = ['mended', 'meadow', 'rough'].filter(n => LOOKS[n])
// round 6's water looks as they were shown (the user's pick: deeps and reedbank together: `waterside`, the game's look until the bridges of round 7)
const WATERS = ['deeps', 'reedbank', 'swell'].filter(n => LOOKS[n])
const looks = Object.keys(LOOKS)
fs.writeFileSync(path.join(out, 'renderer/scenery.html'), `<!doctype html>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Scenery playtest</title>
<style>
  body { font: 16px/1.5 system-ui, sans-serif; background: #1d2a22; color: #e8efe6; max-width: 40rem; margin: 2rem auto; padding: 0 1rem }
  a, button { font: inherit; color: #1d2a22; background: #9fd47f; border: 0; border-radius: 6px; padding: .5rem .9rem; margin: .25rem .25rem .25rem 0; display: inline-block; text-decoration: none; cursor: pointer }
  a.plain { background: none; color: #9fd47f; padding: 0; text-decoration: underline }
  small { color: #a9b8a6 } code { background: #0004; padding: 0 .3em; border-radius: 3px }
</style>
<h1>Scenery playtest</h1>
<p><small>Build ${commit}. Its saves are this address's own and touch no other playtest.</small></p>
<h2>The roads (round 9): a paved road by a town, its stones soon giving out</h2>
<p><small>Your pick of 2026-12-09 (the highway, used sparingly), built: a village's cobbles are setts between kerbs, a road is paved for its first two cells out of a town's stone (a village, the city's walls and gates), then the stones thin out to none ten cells out; everywhere else a road is the gravel it was. A trail now thins into a road where they meet. Stand somewhere, then play:</small></p>
<p>${ROAD_SPOTS.map(s => `<button class="put" data-id="${s.id}" data-spot='${JSON.stringify({ wx: s.wx, wy: s.wy, x: s.x, y: s.y, city: !!s.city })}'>${s.title}</button>`).join(' ')}</p>
<p><a href="index.html">Play</a> the roads as picked. <a href="index.html?look=${ROAD_BEFORE}">Play them as they were drawn</a>, to compare. <a class="plain" id="lab9" href="#">Side by side</a>.</p>
<h2>The desert (round 8, shipped): tall cactus and palms by the dry washes and the water, a pale trodden ground</h2>
<p><small>Your pick of 2026-12-09 (Giants on Windworn's ground), built, with the trees gathered where there is or was water: on the banks of the dry washes (new: winding beds of pale cracked clay) and round an oasis. The open sand keeps only low scrub. Stand somewhere, then play:</small></p>
<p>${DESERT_SPOTS.map(s => `<button class="put" data-id="${s.id}" data-spot='${JSON.stringify({ wx: s.wx, wy: s.wy, x: s.x, y: s.y })}'>${s.title}</button>`).join(' ')}</p>
<p><a href="index.html">Play</a> the desert as picked. <a href="index.html?look=${DESERT_BEFORE}">Play it as it was drawn</a>, to compare (the same land in the old drawing). <a class="plain" id="lab8" href="#">Side by side</a>.</p>
<h2>The bridges (round 7, stage 2, shipped): stone for a road, timber for a trail, rails on the longer ones</h2>
<p><small>How a bridge is drawn: your pick of 2026-12-09, built. Stand on a bridge, then play:</small></p>
<p>${BRIDGE_SPOTS.map(s => `<button class="put" data-id="${s.id}" data-spot='${JSON.stringify({ wx: s.wx, wy: s.wy, x: s.x, y: s.y })}'>${s.title}</button>`).join(' ')}</p>
<p><a href="index.html">Play</a> with the bridges as picked. <a href="index.html?look=${BRIDGE_BEFORE}">Play as it was</a>, to compare. <a class="plain" id="lab7" href="#">Side by side</a>: seven bridges, before and now.</p>
<h2>The bridges (round 7, stage 1, shipped): where they run</h2>
<p><small>Ways go by land first; a footbridge is one straight span of eight cells at most; a road crosses on one straight bridge; where the water is too wide the land simply ends. How a bridge is drawn is not changed yet. Stand at one of these, then <b>Play</b> and choose Adventure:</small></p>
<p>${BRIDGES.map(s => `<button class="put" data-id="${s.id}" data-spot='${JSON.stringify({ wx: s.wx, wy: s.wy, x: s.x, y: s.y })}'>${s.title}</button>`).join(' ')}</p>
<p><a href="index.html">Play</a></p>
<h2>The water (round 6, shipped)</h2>
<p><small>The depth and the grown banks together: part of the game's look. Stand somewhere by water (step 1 below: <b>A lake in the wood</b>, <b>A river and its bridge</b>, <b>Marsh pools and lilies</b>, <b>A sand shore</b>), then:</small></p>
<p><a href="index.html">Play</a></p>
<p><small>The three as they were shown: ${WATERS.map(n => `<a class="plain" href="index.html?look=${n}">${n}</a>`).join(', ')}; <a class="plain" href="index.html?look=hamlet">the water as it is live</a>. <a class="plain" id="lab6" href="#">Side by side</a>: the water before, as picked, and the three; fourteen spots, desktop and phone size. Not shipped yet.</small></p>
<h2>The villages and the ground (rounds 5 and 4, shipped)</h2>
<p><small>The looks they were picked from: ${[...ROUND, ...GROUNDS].map(n => `<a class="plain" href="index.html?look=${n}">${n}</a>`).join(', ')}. <a class="plain" id="lab5" href="#">The villages side by side</a>, <a class="plain" id="lab4" href="#">the grounds side by side</a>.</small></p>
<h2>The dungeons (round 3, shipped)</h2>
<p>${[1, 2, 3, 4, 5].map(d => `<a href="index.html?depth=${d}">Depth ${d}: ${({ 1: 'the keep', 2: 'the crypt', 3: 'the sand halls', 4: 'the drowned crypt', 5: 'the dragon\'s cave' })[d]}</a>`).join(' ')}<br>
<small>Each starts Dungeon Rush at that depth (on the title, typing <code>level3</code> does the same; <b>Dungeon Rush</b> itself plays down from the top). <a class="plain" href="index.html?look=today&depth=1">The dungeons as they were drawn</a>, to compare (their new mechanics stay). A cave of the open land is one of these too, by how far from home it is.</small></p>
<p><small><b>The keep</b>: bands of spike plates across corridors (down, points showing, up: cross on the beat), and now and then a chest that is no chest (watch its lid). <b>The crypt</b>: what dies there leaves bones and gets up again unless somebody walks over them; tombs against the walls hold loot or the dead (a restless one stirs when you are near). <b>The dragon's cave</b>: real caves, loose roof over the tunnels (grit on the floor; it comes down a breath after you pass under), glow crystals that lend sight, bats in flocks, chests in the dead ends. <b>Everywhere</b>: you walk behind a wall from its far side, one row deep, as behind the north row of a wall in the city (walk south against any wall); once more than 40 % of you is behind it, the wall over you turns see-through.</small></p>
<p><a class="plain" id="lab3" href="#">The dungeons side by side</a>: eight views of the five depths, before and now.</p>
<h2>1. Stand somewhere</h2>
<p>${spots.map((s, i) => `<button class="put" data-id="${s.id}" data-spot='${JSON.stringify({ wx: s.wx, wy: s.wy, x: s.x, y: s.y })}'>${s.title}</button>`).join(' ')} <span id="said"></span><br>
<small>Writes a new save of the Wilds for this address (seed ${SEED}), standing where that spot's gallery picture was taken. Skip it to walk from the village.</small></p>
<h2>2. Walk it</h2>
<p><a href="index.html">Play</a> The game as it now is: its look is <b>${DEFAULT_LOOK}</b>. Type <code>wilds</code> on the title, or open <a href="index.html?wilds">the Wilds</a> at once.</p>
<h2>To compare: the same game under each look</h2>
${looks.filter(n => !LOOKS[n].dungeon).map(n => `<p><a href="index.html?look=${n}">${n}</a> ${LOOKS[n].about ?? ''}</p>`).join('\n')}
<p><small>Opened from one of these, <b>F6</b> goes to the next look while you play.</small></p>
<h2>The same spots side by side</h2>
<p><a class="plain" id="lab" href="#">The gallery</a>: every spot under every look, desktop and phone size. <a class="plain" id="lab2" href="#">Only the mountains</a>.</p>
<script type="module">
  import { makeWorld, exportWorld } from './wilds/world.js'
  import { generatePiece } from './wilds/piece.js'
  import { generateCityPiece } from './wilds/city/piece.js'
  import { isCityPiece } from './wilds/city/geometry.js'
  import { PIECE } from './wilds/layout.js'
  import { normalizeAdventureSave } from './systems/adventure.js'
  import { isWalkable } from './systems/entities.js'
  document.getElementById('lab').href = location.protocol + '//' + location.hostname + ':${labPort}/tools/scenery-lab/?spot=all'
  document.getElementById('lab2').href = location.protocol + '//' + location.hostname + ':${labPort}/tools/scenery-lab/?spot=mountains'
  document.getElementById('lab8').href = location.protocol + '//' + location.hostname + ':${labPort}/tools/scenery-lab/?spot=desert&look=${[DESERT_BEFORE, DEFAULT_LOOK].join(',')}'
  document.getElementById('lab7').href = location.protocol + '//' + location.hostname + ':${labPort}/tools/scenery-lab/?spot=bridges&cast=deck&look=${[BRIDGE_BEFORE, DEFAULT_LOOK].join(',')}'
  document.getElementById('lab9').href = location.protocol + '//' + location.hostname + ':${labPort}/tools/scenery-lab/?spot=roads&look=${[ROAD_BEFORE, DEFAULT_LOOK].join(',')}'
  document.getElementById('lab6').href = location.protocol + '//' + location.hostname + ':${labPort}/tools/scenery-lab/?spot=water&look=${['hamlet', DEFAULT_LOOK, ...WATERS].join(',')}'
  document.getElementById('lab5').href = location.protocol + '//' + location.hostname + ':${labPort}/tools/scenery-lab/?spot=village&look=${['meadow', 'hamlet', ...ROUND].join(',')}'
  document.getElementById('lab4').href = location.protocol + '//' + location.hostname + ':${labPort}/tools/scenery-lab/?spot=ground&look=${['peaks', ...GROUNDS].join(',')}'
  document.getElementById('lab3').href = location.protocol + '//' + location.hostname + ':${labPort}/tools/scenery-lab/?spot=dungeons'
  for (const button of document.querySelectorAll('button.put')) button.addEventListener('click', () => {
    const spot = JSON.parse(button.dataset.spot), seed = ${SEED}
    const cells = (spot.city && isCityPiece(spot.wx, spot.wy) ? generateCityPiece(seed, spot.wx, spot.wy) : generatePiece(seed, spot.wx, spot.wy)).cells
    // the free cell nearest the spot (a bridge's deck is one: a spot may lie out on a causeway)
    let at = null
    for (let r = 0; r < 12 && !at; r++) for (let dy = -r; dy <= r && !at; dy++) for (let dx = -r; dx <= r; dx++) {
      const c = cells[spot.y + dy]?.[spot.x + dx]
      if (Math.max(Math.abs(dx), Math.abs(dy)) === r && c && isWalkable(c.tile, c) && (!c.overlay || c.overlay.startsWith('ow_pier_deck'))) { at = { x: spot.x + dx, y: spot.y + dy }; break }
    }
    const world = makeWorld(null, { seed })
    world.pos = { X: spot.wx * PIECE + at.x, Y: spot.wy * PIECE + at.y }
    const save = normalizeAdventureSave(null)
    save.wilds = exportWorld(world)
    localStorage.setItem('dungeon-crawler-wilds', JSON.stringify(save))
    document.getElementById('said').textContent = 'Done (' + button.textContent + '): now pick a look below.'
  })
</script>
`)

const kids = [
  spawn(process.execPath, ['tools/web-server.mjs'], { cwd: out, env: { ...process.env, PORT: String(port) }, stdio: 'inherit' }),
  spawn(process.execPath, ['tools/scenery-lab/serve.mjs'], { cwd: out, env: { ...process.env, PORT: String(labPort) }, stdio: 'inherit' }),
]
const stop = () => { for (const k of kids) k.kill(); process.exit(0) }
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
for (const k of kids) k.on('exit', code => { if (code) { console.error('a server stopped'); stop() } })
console.log(`scenery playtest ${commit} (pid ${process.pid}): door http://localhost:${port}/scenery.html   gallery http://localhost:${labPort}/tools/scenery-lab/?spot=all`)
