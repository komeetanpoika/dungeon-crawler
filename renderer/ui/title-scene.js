// The title screen's picture: a forest clearing at night, the three heroes
// round a campfire, and a signpost whose planks are the menu's entries. The
// chosen plank is in the fire's colours, the rest in moonlight.
//
// menu.js owns the entries, the selection and the keys; this draws them and
// reports hover and clicks. The scene is laid out on a small grid of game
// pixels (about 180 rows) and shown at the largest whole-number scale that
// fills the window, so the tile art stays crisp. `sceneScale`, `titleLayout`
// and `armAt` are pure; everything that touches the DOM is in
// `startTitleScene`.

import { textCanvas1x, measure } from './pixfont.js'
import { loadAll } from '../render/sprites.js'

export const SCENE_ROWS = 180
export const ARM_H = 13
const ARM_STEP = 16
const ARM_PAD = 14          // a plank is its text plus this much wood and point
const TIP = 5
const BOARD_H = 48
const FPS = 30              // the fire flickers at this rate; the canvas here is software-drawn

// The scale and the scene's size in game pixels for a window of cssW×cssH.
// The scale counts device pixels, so a HiDPI screen still gets whole ones.
export function sceneScale(cssW, cssH, dpr = 1) {
  const devW = Math.max(1, Math.round(cssW * dpr)), devH = Math.max(1, Math.round(cssH * dpr))
  const S = Math.max(1, Math.floor(devH / SCENE_ROWS))
  return { S, W: Math.ceil(devW / S), H: Math.ceil(devH / S) }
}

// Where everything stands in a W×H scene. textWidths: each plank's text
// width; titleW: the title's width on the board. Planks alternate right and
// left, the first pointing right.
export function titleLayout(W, H, textWidths, titleW) {
  const cx = W >> 1, cy = H >> 1, n = textWidths.length
  const boardW = titleW + 16
  const widest = Math.max(0, ...textWidths) + ARM_PAD
  const post = Math.min(cx + 52, W - widest - 14, W - 4 - (boardW >> 1))
  let top = 8, step = ARM_STEP, gap = 8
  const need = () => top + BOARD_H + gap + (n - 1) * step + ARM_H + 9
  if (need() > H - 2) { top = 4; gap = 6 }
  if (need() > H - 2) step = Math.max(ARM_H + 1, Math.floor((H - 2 - 9 - ARM_H - top - BOARD_H - gap) / Math.max(1, n - 1)))
  const board = { x: post - (boardW >> 1), y: top, w: boardW, h: BOARD_H }
  const arms = textWidths.map((tw, i) => {
    const w = tw + ARM_PAD, dir = i % 2 === 0 ? 1 : -1
    return { i, w, h: ARM_H, dir, x: dir > 0 ? post - 2 : post + 2 - w, y: top + BOARD_H + gap + i * step }
  })
  const base = arms.length ? arms.at(-1).y + ARM_H + 9 : top + BOARD_H + 20
  const fire = { x: Math.max(40, Math.min(cx - 96, post - 150)), y: Math.min(H - 30, cy + 34) }
  // the three by the fire only when they clear the left-pointing planks
  const campers = fire.x + 30 < post - widest - 4
  return { W, H, post, board, arms, base, fire, campers }
}

// titleLayout for these entries, measured in the title's font (the title
// is drawn at twice the size, with a one-pixel outline).
export function layoutFor(W, H, labels) {
  const heavy = { face: 'heavy' }
  const titleW = (Math.max(measure('DUNGEON', heavy), measure('CRAWLER', heavy)) + 2) * 2
  return titleLayout(W, H, labels.map(s => measure(s)), titleW)
}

// The plank under a scene point, or -1.
export function armAt(layout, x, y) {
  const a = layout.arms.find(a => x >= a.x && x < a.x + a.w && y >= a.y && y < a.y + a.h)
  return a ? a.i : -1
}

// --- the art --------------------------------------------------------------

export const TITLE_TILES = ['ow_grass_0', 'ow_grass_1', 'ow_grass_2', 'ow_tree_pine_top', 'ow_tree_pine_trunk', 'ow_bush_0', 'ow_bush_round', 'ow_stump', 'ow_mushroom',
  'prop_campfire', 'tile_0097', 'tile_0112', 'tile_0084']
// Through the game's sprite loader: on the web they are cut from the tile sheet
// it has already fetched (no request), under Electron each is its own file. A
// missing tile is left out of the picture. `makeImage` and `sheet` are for tests.
export const loadTitleTiles = (loaded, makeImage, sheet) => loadAll(loaded, TITLE_TILES.map(name => [name, name]), makeImage, sheet)
const tiles = {}
let tilesReady = null
const loadTiles = () => tilesReady ??= loadTitleTiles(tiles)

// Moonlit wood for the post, the board and the planks not chosen; the chosen
// plank is in the fire's colours.
const WOOD = { line: '#15100c', base: '#6c5a4a', light: '#80705f', dark: '#53443a', grain: '#5c4c3f' }
const LIT = { line: '#3a200c', base: '#c98a48', light: '#ecb46c', dark: '#9a6230', grain: '#ad7438' }
const TITLE_ROWS = ['#fff8e6', '#f6ead0', '#f6ead0', '#ecdcb8', '#e2cc9e', '#d8bc88', '#cfae78']
// Darkness by distance from the fire, in dithered bands; the inner three are warm.
const BANDS = [0.04, 0.16, 0.32, 0.5, 0.66, 0.8]
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => v / 16)

function rng(seed) {
  return () => {
    seed = seed + 0x6D2B79F5 | 0
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed)
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t
    return ((t ^ t >>> 14) >>> 0) / 4294967296
  }
}

function rect(g, x, y, w, h, c) { g.fillStyle = c; g.fillRect(x, y, w, h) }

// A plank with a pointed end and a nail where it meets the post.
function drawArm(g, L, a, pal, label, dy = 0) {
  const { x, w, h, dir } = a, y = a.y + dy
  const bodyX = dir > 0 ? x : x + TIP, bodyW = w - TIP
  rect(g, bodyX, y, bodyW, h, pal.line)
  rect(g, bodyX + 1, y + 1, bodyW - 2, h - 2, pal.base)
  rect(g, bodyX + 1, y + 1, bodyW - 2, 1, pal.light)
  rect(g, bodyX + 1, y + h - 2, bodyW - 2, 1, pal.dark)
  for (let k = 0; k < h; k++) {
    const len = Math.min(TIP, Math.min(k, h - 1 - k) + 1)
    const tx = dir > 0 ? bodyX + bodyW : bodyX - len
    rect(g, tx, y + k, len, 1, k === 0 || k === h - 1 ? pal.line : pal.base)
    rect(g, dir > 0 ? tx + len - 1 : tx, y + k, 1, 1, pal.line)
  }
  rect(g, bodyX + 3, y + 4, 6, 1, pal.grain)
  rect(g, bodyX + bodyW - 12, y + 8, 7, 1, pal.grain)
  rect(g, L.post - 1, y + 5, 2, 2, '#2a2a2a'); rect(g, L.post - 1, y + 5, 1, 1, '#8a8a8a')
  const tx = dir > 0 ? bodyX + 5 : bodyX + bodyW - 5 - (label.width - 2 * label.ink.x)
  g.drawImage(label, tx - label.ink.x, y + 2 - label.ink.y)
}

function drawSign(g, L, art) {
  const b = L.board, postTop = b.y + b.h - 2, postH = L.base - postTop
  rect(g, L.post - 6, L.base, 12, 2, 'rgba(0,0,0,.35)')
  rect(g, L.post - 3, postTop, 6, postH, WOOD.line)
  rect(g, L.post - 2, postTop, 4, postH, WOOD.base)
  rect(g, L.post - 2, postTop, 1, postH, WOOD.light)
  rect(g, L.post + 1, postTop, 1, postH, WOOD.dark)
  rect(g, b.x + 1, b.y, b.w - 2, b.h, WOOD.line)
  rect(g, b.x, b.y + 1, b.w, b.h - 2, WOOD.line)
  rect(g, b.x + 1, b.y + 1, b.w - 2, b.h - 2, WOOD.base)
  for (let y = b.y + 1; y < b.y + b.h - 1; y += 8) {
    rect(g, b.x + 1, y, b.w - 2, 1, WOOD.light)
    if (y + 7 < b.y + b.h - 1) rect(g, b.x + 1, y + 7, b.w - 2, 1, WOOD.dark)
  }
  for (const [nx, ny] of [[b.x + 3, b.y + 3], [b.x + b.w - 5, b.y + 3], [b.x + 3, b.y + b.h - 5], [b.x + b.w - 5, b.y + b.h - 5]]) {
    rect(g, nx, ny, 2, 2, '#2a2a2a'); rect(g, nx, ny, 1, 1, '#9a9a9a')
  }
  const { t1, t2 } = art
  g.drawImage(t1, b.x + ((b.w - t1.width * 2) >> 1), b.y + 6, t1.width * 2, t1.height * 2)
  g.drawImage(t2, b.x + ((b.w - t2.width * 2) >> 1), b.y + 25, t2.width * 2, t2.height * 2)
  L.arms.forEach(a => drawArm(g, L, a, WOOD, art.dim[a.i]))
}

// The ground, a few things lying about and the trees round the clearing.
function drawLand(g, L) {
  const { W, H, fire, board, post, base } = L
  const r = rng(7)
  for (let y = 0; y < H; y += 16) for (let x = 0; x < W; x += 16) {
    const v = r(), t = tiles[v < 0.78 ? 'ow_grass_0' : v < 0.9 ? 'ow_grass_1' : 'ow_grass_2']
    if (t) g.drawImage(t, x, y)
  }
  if (L.campers && tiles.ow_stump) g.drawImage(tiles.ow_stump, fire.x + 22, fire.y + 10)
  if (tiles.ow_mushroom) g.drawImage(tiles.ow_mushroom, post + 22, base - 14)
  const clear = (x, y) => {
    const dx = (x - (fire.x + post) / 2) / ((post - fire.x) / 2 + 40), dy = (y - (H / 2 + 20)) / (H * 0.36)
    if (dx * dx + dy * dy < 1) return true
    const fx = x - fire.x, fy = (y - fire.y) * 1.2
    if (fx * fx + fy * fy < 46 * 46) return true
    if (Math.abs(x - fire.x) < 52 && y > fire.y - 30 && y < fire.y + 60) return true
    return x > board.x - 20 && x < board.x + board.w + 20 && y > board.y - 4 && y < base + 18
  }
  const trees = []
  for (let k = 0; k < W * H / 140; k++) {
    const x = (r() * (W + 32) - 16) | 0, y = (r() * (H + 24)) | 0
    const kind = r() < 0.82 ? 'pine' : r() < 0.5 ? 'ow_bush_0' : 'ow_bush_round'
    if (!clear(x, y)) trees.push({ x, y, kind })
  }
  trees.sort((a, b) => a.y - b.y)
  for (const t of trees) {
    if (t.kind === 'pine') {
      if (tiles.ow_tree_pine_top) g.drawImage(tiles.ow_tree_pine_top, t.x - 8, t.y - 24)
      if (tiles.ow_tree_pine_trunk) g.drawImage(tiles.ow_tree_pine_trunk, t.x - 8, t.y - 8)
    } else if (tiles[t.kind]) g.drawImage(tiles[t.kind], t.x - 8, t.y - 8)
  }
}

// Start the picture in `host` (it fills the host's box). labels: the
// entries, top to bottom. onHover(i) when the mouse moves onto a plank,
// onPick(i) when one is clicked or tapped. Returns { highlight(i), stop() }.
// Without a 2D canvas (node tests) it does nothing.
export function startTitleScene(host, { labels, onHover, onPick }) {
  const canvas = document.createElement('canvas')
  const out = canvas.getContext?.('2d')
  if (!out) return { highlight() {}, stop() {} }
  canvas.className = 'title-scene'
  host.appendChild(canvas)

  // (a browser that lost its graphics process gives every canvas back blank)
  canvas.addEventListener?.('contextrestored', () => { if (!stopped) size() })

  const still = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const art = {
    t1: textCanvas1x('DUNGEON', { face: 'heavy', rows: TITLE_ROWS, outline: '#1f1309' }),
    t2: textCanvas1x('CRAWLER', { face: 'heavy', rows: TITLE_ROWS, outline: '#1f1309' }),
    dim: labels.map(s => textCanvas1x(s, { fill: '#1d140d' })),
    lit: labels.map(s => textCanvas1x(s, { fill: '#2a1408' })),
  }

  const land = document.createElement('canvas'), sign = document.createElement('canvas'), dark = document.createElement('canvas')
  let L = null, S = 1, dist = null, dith = null, darkImg = null
  let sel = 0, jolt = 0, sparks = [], lastSpark = 0, lastDraw = -1e9, raf = 0, stopped = false

  function size() {
    const box = host.getBoundingClientRect?.() ?? { width: 0, height: 0 }
    const cssW = box.width || window.innerWidth, cssH = box.height || window.innerHeight
    const dpr = window.devicePixelRatio || 1
    const sc = sceneScale(cssW, cssH, dpr)
    S = sc.S
    L = layoutFor(sc.W, sc.H, labels)
    for (const c of [canvas, land, sign, dark]) { c.width = L.W; c.height = L.H }
    canvas.style.width = (L.W * S / dpr) + 'px'
    canvas.style.height = (L.H * S / dpr) + 'px'
    // how far each pixel is from the fire (squashed: the ground is seen from above)
    dist = new Float32Array(L.W * L.H); dith = new Float32Array(L.W * L.H)
    for (let y = 0; y < L.H; y++) for (let x = 0; x < L.W; x++) {
      const dx = x - L.fire.x, dy = (y - L.fire.y) * 1.25
      dist[y * L.W + x] = Math.sqrt(dx * dx + dy * dy)
      dith[y * L.W + x] = BAYER[(y & 3) * 4 + (x & 3)] * 0.9
    }
    darkImg = dark.getContext('2d').createImageData(L.W, L.H)
    bake()
  }

  function bake() {
    const lg = land.getContext('2d'), sg = sign.getContext('2d')
    lg.imageSmoothingEnabled = sg.imageSmoothingEnabled = false
    lg.fillStyle = '#2f5a2a'; lg.fillRect(0, 0, L.W, L.H)
    drawLand(lg, L)
    sg.clearRect(0, 0, L.W, L.H)
    drawSign(sg, L, art)
  }

  function drawDark(t) {
    const flick = still ? 0 : Math.sin(t * 7.3) * 2.2 + Math.sin(t * 13.1) * 1.4 + Math.sin(t * 2.1) * 1.5
    const k = 4.2 / (74 + flick), D = darkImg.data, last = BANDS.length - 1
    for (let i = 0, n = dist.length; i < n; i++) {
      let band = Math.floor(dist[i] * k + dith[i])
      if (band > last) band = last
      const warm = band <= 2, j = i * 4
      D[j] = warm ? 40 : 6; D[j + 1] = warm ? 18 : 9; D[j + 2] = warm ? 6 : 24
      D[j + 3] = BANDS[band] * 255
    }
    dark.getContext('2d').putImageData(darkImg, 0, 0)
  }

  function draw(now) {
    const t = now / 1000, dt = Math.min(0.1, Math.max(0, (now - lastDraw) / 1000))
    lastDraw = now
    jolt = Math.max(0, jolt - dt)
    const g = out
    g.imageSmoothingEnabled = false
    g.drawImage(land, 0, 0)
    const f = L.fire
    if (L.campers) {
      if (tiles.prop_campfire) g.drawImage(tiles.prop_campfire, f.x - 8, f.y - 10)
      if (!still) for (let k = 0; k < 4; k++) {
        rect(g, f.x + ((Math.sin(t * 9 + k * 2.1) * 3) | 0), f.y - 9 - ((Math.abs(Math.sin(t * 6 + k)) * 4) | 0), 1, 1, k % 2 ? '#ffd65a' : '#ff8a2a')
      }
      const seats = [[f.x - 22, f.y - 4, 'tile_0097', false], [f.x + 20, f.y - 6, 'tile_0084', true], [f.x - 3, f.y + 17, 'tile_0112', false]]
      for (const [x, y, name, flip] of seats) {
        const im = tiles[name]
        if (!im) continue
        if (flip) { g.save(); g.translate(x + 8, 0); g.scale(-1, 1); g.drawImage(im, -8, y - 8); g.restore() }
        else g.drawImage(im, x - 8, y - 8)
      }
    }
    drawDark(t)
    g.drawImage(dark, 0, 0)
    g.drawImage(sign, 0, 0)
    const a = L.arms[sel]
    if (a) drawArm(g, L, a, LIT, art.lit[sel], jolt > 0.06 ? 1 : 0)
    // embers that climb and fade
    if (L.campers && !still) {
      if (t - lastSpark > 0.12) { lastSpark = t; sparks.push({ x: f.x + Math.random() * 6 - 3, y: f.y - 5, vy: -(10 + Math.random() * 10), ph: Math.random() * 6, life: 0, max: 1.2 + Math.random() * 1.4 }) }
      for (const s of sparks) { s.life += dt; s.y += s.vy * dt; s.x += Math.sin(s.ph + s.life * 3) * 6 * dt }
      sparks = sparks.filter(s => s.life < s.max)
      for (const s of sparks) { const k = s.life / s.max; rect(g, s.x | 0, s.y | 0, 1, 1, k < 0.4 ? '#ffe08a' : k < 0.75 ? '#ff9a3a' : '#a8402a') }
    }
  }

  function loop(now) {
    if (stopped) return
    if (now - lastDraw >= 1000 / FPS - 2) draw(now)
    raf = requestAnimationFrame(loop)
  }
  const redraw = () => { if (!stopped) draw(performance.now()) }

  function at(e) {
    const r = canvas.getBoundingClientRect()
    return armAt(L, (e.clientX - r.left) / r.width * L.W, (e.clientY - r.top) / r.height * L.H)
  }
  const onMove = e => {
    if (e.pointerType && e.pointerType !== 'mouse') return
    const i = at(e)
    canvas.style.cursor = i >= 0 ? 'pointer' : 'default'
    if (i >= 0 && i !== sel) onHover?.(i)
  }
  const onClick = e => { const i = at(e); if (i >= 0) onPick?.(i) }
  const onResize = () => { size(); if (still) redraw() }
  canvas.addEventListener('pointermove', onMove)
  canvas.addEventListener('click', onClick)
  window.addEventListener('resize', onResize)

  size()
  if (still) redraw(); else raf = requestAnimationFrame(loop)
  // the tiles may still be coming in: bake again once they are all here
  loadTiles().then(() => { if (stopped) return; bake(); redraw() })

  return {
    highlight(i) {
      if (i !== sel) jolt = 0.12
      sel = i
      if (still) redraw()
    },
    stop() {
      stopped = true
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', onResize)
      canvas.remove()
    },
  }
}
