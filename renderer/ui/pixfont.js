// A small hand-drawn bitmap font: the title's signpost draws it on canvas
// (`textCanvas1x`), and the menus set their text in it as a web font built
// from the same glyphs (`registerPixelFont`, ui/pixfont-ttf.js). Seven rows
// of cap height and two more for descenders. `maskOf` and `measure` are pure.

import { buildTTF } from './pixfont-ttf.js'
import { resnapAll } from './pixel-snap.js'

const PLAIN = {
  A: '.###.|#...#|#...#|#####|#...#|#...#|#...#',
  B: '####.|#...#|#...#|####.|#...#|#...#|####.',
  C: '.###.|#...#|#....|#....|#....|#...#|.###.',
  D: '####.|#...#|#...#|#...#|#...#|#...#|####.',
  E: '#####|#....|#....|####.|#....|#....|#####',
  F: '#####|#....|#....|####.|#....|#....|#....',
  G: '.###.|#...#|#....|#.###|#...#|#...#|.####',
  H: '#...#|#...#|#...#|#####|#...#|#...#|#...#',
  I: '###|.#.|.#.|.#.|.#.|.#.|###',
  J: '..###|...#.|...#.|...#.|#..#.|#..#.|.##..',
  K: '#...#|#..#.|#.#..|##...|#.#..|#..#.|#...#',
  L: '#....|#....|#....|#....|#....|#....|#####',
  M: '#...#|##.##|#.#.#|#.#.#|#...#|#...#|#...#',
  N: '#...#|##..#|#.#.#|#..##|#...#|#...#|#...#',
  O: '.###.|#...#|#...#|#...#|#...#|#...#|.###.',
  P: '####.|#...#|#...#|####.|#....|#....|#....',
  Q: '.###.|#...#|#...#|#...#|#.#.#|#..#.|.##.#',
  R: '####.|#...#|#...#|####.|#.#..|#..#.|#...#',
  S: '.####|#....|#....|.###.|....#|....#|####.',
  T: '#####|..#..|..#..|..#..|..#..|..#..|..#..',
  U: '#...#|#...#|#...#|#...#|#...#|#...#|.###.',
  V: '#...#|#...#|#...#|#...#|#...#|.#.#.|..#..',
  W: '#...#|#...#|#...#|#.#.#|#.#.#|##.##|#...#',
  X: '#...#|#...#|.#.#.|..#..|.#.#.|#...#|#...#',
  Y: '#...#|#...#|.#.#.|..#..|..#..|..#..|..#..',
  Z: '#####|....#|...#.|..#..|.#...|#....|#####',
  a: '.....|.....|.###.|....#|.####|#...#|.####',
  b: '#....|#....|####.|#...#|#...#|#...#|####.',
  c: '....|....|.###|#...|#...|#...|.###',
  d: '....#|....#|.####|#...#|#...#|#...#|.####',
  e: '.....|.....|.###.|#...#|#####|#....|.###.',
  f: '..##|.#..|###.|.#..|.#..|.#..|.#..',
  g: '.....|.....|.####|#...#|#...#|#...#|.####|....#|.###.',
  h: '#....|#....|####.|#...#|#...#|#...#|#...#',
  i: '#|.|#|#|#|#|#',
  j: '..#|...|.##|..#|..#|..#|..#|..#|##.',
  k: '#...|#...|#..#|#.#.|##..|#.#.|#..#',
  l: '#.|#.|#.|#.|#.|#.|.#',
  m: '.....|.....|####.|#.#.#|#.#.#|#.#.#|#.#.#',
  n: '.....|.....|####.|#...#|#...#|#...#|#...#',
  o: '.....|.....|.###.|#...#|#...#|#...#|.###.',
  p: '.....|.....|####.|#...#|#...#|#...#|####.|#....|#....',
  q: '.....|.....|.####|#...#|#...#|#...#|.####|....#|....#',
  r: '....|....|#.##|##..|#...|#...|#...',
  s: '.....|.....|.####|#....|.###.|....#|####.',
  t: '.#..|.#..|###.|.#..|.#..|.#..|..##',
  u: '.....|.....|#...#|#...#|#...#|#...#|.####',
  v: '.....|.....|#...#|#...#|#...#|.#.#.|..#..',
  w: '.....|.....|#...#|#...#|#.#.#|#.#.#|.#.#.',
  x: '.....|.....|#...#|.#.#.|..#..|.#.#.|#...#',
  y: '.....|.....|#...#|#...#|#...#|#...#|.####|....#|.###.',
  z: '.....|.....|#####|...#.|..#..|.#...|#####',
  'ä': '.#.#.|.....|.###.|....#|.####|#...#|.####',
  'ö': '.#.#.|.....|.###.|#...#|#...#|#...#|.###.',
  0: '.###.|#...#|#..##|#.#.#|##..#|#...#|.###.',
  1: '..#..|.##..|..#..|..#..|..#..|..#..|.###.',
  2: '.###.|#...#|....#|...#.|..#..|.#...|#####',
  3: '####.|....#|....#|.###.|....#|....#|####.',
  4: '...#.|..##.|.#.#.|#..#.|#####|...#.|...#.',
  5: '#####|#....|####.|....#|....#|#...#|.###.',
  6: '.###.|#....|#....|####.|#...#|#...#|.###.',
  7: '#####|....#|...#.|..#..|.#...|.#...|.#...',
  8: '.###.|#...#|#...#|.###.|#...#|#...#|.###.',
  9: '.###.|#...#|#...#|.####|....#|....#|.###.',
  'Ä': '.#.#.|.....|.###.|#...#|#####|#...#|#...#',
  'Ö': '.#.#.|.....|.###.|#...#|#...#|#...#|.###.',
  'Å': '.###.|.#.#.|.###.|#...#|#####|#...#|#...#',
  'å': '..#..|.#.#.|.###.|....#|.####|#...#|.####',
  'é': '...#.|..#..|.###.|#...#|#####|#....|.###.',
  'ü': '.#.#.|.....|#...#|#...#|#...#|#...#|.####',
  'Ü': '.#.#.|.....|#...#|#...#|#...#|#...#|.###.',
  '"': '#.#|#.#|...|...|...|...|...',
  '#': '.#.#.|.#.#.|#####|.#.#.|#####|.#.#.|.#.#.',
  '$': '..#..|.####|#.#..|.###.|..#.#|####.|..#..',
  '%': '##..#|##.#.|...#.|..#..|.#...|.#.##|#..##',
  '&': '.##..|#..#.|#.#..|.#...|#.#.#|#..#.|.##.#',
  '(': '..#|.#.|#..|#..|#..|.#.|..#',
  ')': '#..|.#.|..#|..#|..#|.#.|#..',
  '*': '.....|..#..|#.#.#|.###.|#.#.#|..#..|.....',
  '+': '.....|..#..|..#..|#####|..#..|..#..|.....',
  ';': '..|..|.#|..|..|.#|.#|#.|..',
  '<': '...#|..#.|.#..|#...|.#..|..#.|...#',
  '=': '....|....|####|....|####|....|....',
  '>': '#...|.#..|..#.|...#|..#.|.#..|#...',
  '@': '.###.|#...#|#.###|#.#.#|#.##.|#....|.####',
  '[': '##|#.|#.|#.|#.|#.|##',
  '\\': '#....|.#...|.#...|..#..|...#.|...#.|....#',
  ']': '##|.#|.#|.#|.#|.#|##',
  '^': '..#..|.#.#.|#...#|.....|.....|.....|.....',
  '_': '.....|.....|.....|.....|.....|.....|.....|#####|.....',
  '`': '#.|.#|..|..|..|..|..',
  '{': '..#|.#.|.#.|#..|.#.|.#.|..#',
  '|': '#|#|#|#|#|#|#',
  '}': '#..|.#.|.#.|..#|.#.|.#.|#..',
  '~': '.....|.....|.#...|#.#.#|...#.|.....|.....',
  '—': '.......|.......|.......|#######|.......|.......|.......',
  '–': '.....|.....|.....|#####|.....|.....|.....',
  '…': '.....|.....|.....|.....|.....|.....|#.#.#',
  '’': '.#|.#|#.|..|..|..|..',
  '‘': '.#|#.|#.|..|..|..|..',
  '“': '.#.#|#.#.|#.#.|....|....|....|....',
  '”': '.#.#|.#.#|#.#.|....|....|....|....',
  '·': '.|.|.|#|.|.|.',
  '×': '.....|.....|#...#|.#.#.|..#..|.#.#.|#...#',
  '°': '.#.|#.#|.#.|...|...|...|...',
  '←': '.......|..#....|.#.....|#######|.#.....|..#....|.......',
  '→': '.......|....#..|.....#.|#######|.....#.|....#..|.......',
  '↑': '..#..|.###.|#.#.#|..#..|..#..|..#..|..#..',
  '↓': '..#..|..#..|..#..|..#..|#.#.#|.###.|..#..',
  '█': '#####|#####|#####|#####|#####|#####|#####',
  '░': '#.#.#|.#.#.|#.#.#|.#.#.|#.#.#|.#.#.|#.#.#',
  '▸': '...|#..|##.|###|##.|#..|...',
  ' ': '...|...|...|...|...|...|...',
  '.': '.|.|.|.|.|.|#',
  ',': '..|..|..|..|..|.#|.#|#.|..',
  ':': '.|.|#|.|.|#|.',
  '-': '....|....|....|####|....|....|....',
  "'": '#|#|.|.|.|.|.',
  '!': '#|#|#|#|#|.|#',
  '?': '.###.|#...#|....#|...#.|..#..|.....|..#..',
  '/': '....#|...#.|...#.|..#..|.#...|.#...|#....',
}

// The heavy face, for titles: two-pixel strokes drawn letter by letter
// (not thickened, so the counters stay open). Capitals, digits and the
// punctuation titles use; anything else falls back to the plain face.
const HEAVY = {
  A: '.####.|##..##|##..##|######|##..##|##..##|##..##',
  B: '#####.|##..##|##..##|#####.|##..##|##..##|#####.',
  C: '.####.|##..##|##....|##....|##....|##..##|.####.',
  D: '#####.|##..##|##..##|##..##|##..##|##..##|#####.',
  E: '######|##....|##....|#####.|##....|##....|######',
  F: '######|##....|##....|#####.|##....|##....|##....',
  G: '.####.|##..##|##....|##.###|##..##|##..##|.#####',
  H: '##..##|##..##|##..##|######|##..##|##..##|##..##',
  I: '##|##|##|##|##|##|##',
  K: '##..##|##.##.|####..|###...|####..|##.##.|##..##',
  L: '##....|##....|##....|##....|##....|##....|######',
  M: '##...##|###.###|#######|##.#.##|##...##|##...##|##...##',
  N: '##..##|###.##|######|##.###|##..##|##..##|##..##',
  O: '.####.|##..##|##..##|##..##|##..##|##..##|.####.',
  P: '#####.|##..##|##..##|#####.|##....|##....|##....',
  R: '#####.|##..##|##..##|#####.|##.##.|##..##|##..##',
  S: '.#####|##....|##....|.####.|....##|....##|#####.',
  T: '######|..##..|..##..|..##..|..##..|..##..|..##..',
  U: '##..##|##..##|##..##|##..##|##..##|##..##|.####.',
  V: '##..##|##..##|##..##|##..##|##..##|.####.|..##..',
  W: '##...##|##...##|##...##|##.#.##|#######|###.###|##...##',
  Y: '##..##|##..##|.####.|..##..|..##..|..##..|..##..',
  J: '....##|....##|....##|....##|##..##|##..##|.####.',
  Q: '.####.|##..##|##..##|##..##|##.###|##.##.|.##.##',
  X: '##..##|##..##|.####.|..##..|.####.|##..##|##..##',
  Z: '######|....##|...##.|..##..|.##...|##....|######',
  'Ä': '##..##|......|.####.|##..##|######|##..##|##..##',
  'Ö': '##..##|......|.####.|##..##|##..##|##..##|.####.',
  'Å': '..##..|.#..#.|.####.|##..##|######|##..##|##..##',
  0: '.####.|##..##|##.###|######|###.##|##..##|.####.',
  1: '..##..|.###..|..##..|..##..|..##..|..##..|.####.',
  2: '.####.|##..##|....##|...##.|..##..|.##...|######',
  3: '#####.|....##|....##|.####.|....##|....##|#####.',
  4: '...##.|..###.|.####.|##.##.|######|...##.|...##.',
  5: '######|##....|#####.|....##|....##|##..##|.####.',
  6: '.####.|##....|##....|#####.|##..##|##..##|.####.',
  7: '######|....##|...##.|..##..|.##...|.##...|.##...',
  8: '.####.|##..##|##..##|.####.|##..##|##..##|.####.',
  9: '.####.|##..##|##..##|.#####|....##|....##|.####.',
  '!': '##|##|##|##|##|..|##',
  '?': '.####.|##..##|....##|...##.|..##..|......|..##..',
  '.': '..|..|..|..|..|##|##',
  ',': '..|..|..|..|..|##|##|.#|#.',
  ':': '..|##|##|..|##|##|..',
  "'": '##|##|.#|..|..|..|..',
  '-': '....|....|....|####|####|....|....',
  '…': '........|........|........|........|........|##.##.##|##.##.##',
  ' ': '....|....|....|....|....|....|....',
}

export const GLYPHS = { plain: PLAIN, heavy: HEAVY }

// The web font's family. Weight 400 is the plain face, 700 the heavy one
// (with the plain glyphs behind it for anything it has no letter for).
export const FAMILY = 'DC Pixel'

// The em is ten font pixels, so a font-size of 10·k CSS px makes each font
// pixel k CSS px. For the pixels to stay sharp k must be a whole number of
// *device* pixels: the CSS font-size that gives about `css` CSS px per font
// pixel at this pixel ratio. 2 at a ratio of 1 is 20px; at 1.25 it is 24px
// (three device pixels); 1.5 at a ratio of 3 is 16.67px (five).
export const pixelFontSize = (css, dpr = 1) => 10 * Math.max(1, Math.round(css * dpr)) / dpr

// The sizes index.html's CSS reads, by how many CSS px a font pixel should
// be about: --pf-xs 1 (the bag's slot names, counts and key caps), --pf-sm
// 1.25 (the bag's labels on a phone), --pf-s 1.5 (hints, prices, the small
// lines, the bag's words), --pf-m 2 (buttons), --pf-l 3 and --pf-xl 4
// (headings).
export const PF_SIZES = { xs: 1, sm: 1.25, s: 1.5, m: 2, l: 3, xl: 4 }
function fitSizes() {
  const dpr = window.devicePixelRatio || 1
  for (const [k, css] of Object.entries(PF_SIZES)) document.documentElement.style.setProperty(`--pf-${k}`, `${pixelFontSize(css, dpr)}px`)
}

// Builds the two faces (some tens of ms, once) and adds them to the page.
// With `idle` it waits for a quiet moment instead: the title draws on canvas
// and does not need the font, so its first frame should not wait for it. A
// menu that does need it calls without `idle` and gets it at once.
let registered = false, pending = false
export function registerPixelFont({ idle = false } = {}) {
  if (registered || typeof document === 'undefined' || !document.fonts || typeof FontFace === 'undefined') return
  if (idle) {
    if (!pending) {
      pending = true
      const later = window.requestIdleCallback ?? (f => setTimeout(f, 300))
      later(() => registerPixelFont(), { timeout: 2000 })
    }
    return
  }
  registered = true
  fitSizes()
  // browser zoom and a move to another screen change the ratio; both resize.
  // Whatever is open is laid out afresh, so its words are put back on whole
  // pixels once the new layout stands.
  window.addEventListener('resize', () => { fitSizes(); requestAnimationFrame(resnapAll) })
  for (const [table, weight] of [[PLAIN, 400], [{ ...PLAIN, ...HEAVY }, 700]]) {
    const face = new FontFace(FAMILY, buildTTF(table, { family: FAMILY, weight }), { weight: String(weight) })
    document.fonts.add(face)
    // a font from bytes loads at once; a rejection means the browser's font
    // checker refused it, and the menus fall back to monospace
    face.load().then(() => requestAnimationFrame(resnapAll), err => console.warn(`${FAMILY} ${weight}:`, err))
  }
}
export const CAP = 7       // rows of a capital
export const FONT_H = 9    // rows with the descenders

const cache = new Map()
function glyph(ch, face) {
  const key = face + ch
  let g = cache.get(key)
  if (!g) {
    const src = (face === 'heavy' && HEAVY[ch]) || PLAIN[ch] || PLAIN['?']
    const rows = src.split('|')
    g = { w: rows[0].length, rows }
    cache.set(key, g)
  }
  return g
}

// Width in font pixels, `spacing` empty columns between letters.
export function measure(text, { spacing = 1, face = 'plain' } = {}) {
  let w = 0
  for (const ch of text) w += glyph(ch, face).w + spacing
  return Math.max(0, w - spacing)
}

// The text as a mask: { w, h, m } with m[y * w + x] = 1 where there is ink.
export function maskOf(text, { spacing = 1, face = 'plain' } = {}) {
  const w = measure(text, { spacing, face }), h = FONT_H
  const m = new Uint8Array(Math.max(1, w * h))
  let x0 = 0
  for (const ch of text) {
    const g = glyph(ch, face)
    g.rows.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) if (row[x] === '#') m[y * w + x0 + x] = 1
    })
    x0 += g.w + spacing
  }
  return { w, h, m }
}

const rgba = c => {
  const s = c.replace('#', '')
  const n = parseInt(s.slice(0, 6), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255, s.length === 8 ? parseInt(s.slice(6, 8), 16) : 255]
}

// The text in a canvas at one pixel per font pixel. Colours are #rrggbb or
// #rrggbbaa. opts: fill, or rows (a colour per font row, for a banded fill);
// outline (a one-pixel ring, diagonals included unless outline8 is false);
// spacing; face ('plain' or 'heavy'). The ink starts at canvas.ink {x, y}.
export function textCanvas1x(text, { fill = '#ffffff', rows = null, outline = null, outline8 = true, spacing = 1, face = 'plain' } = {}) {
  const mk = maskOf(text, { spacing, face })
  const pad = outline ? 1 : 0
  const W = mk.w + pad * 2, H = mk.h + pad * 2
  const ink = new Uint8Array(W * H)   // 1 fill, 2 outline
  for (let y = 0; y < mk.h; y++) for (let x = 0; x < mk.w; x++) if (mk.m[y * mk.w + x]) ink[(y + pad) * W + x + pad] = 1
  if (outline) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (ink[y * W + x]) continue
      let near = false
      for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1; dx++) {
        if ((!dx && !dy) || (!outline8 && dx && dy)) continue
        const nx = x + dx, ny = y + dy
        if (nx >= 0 && ny >= 0 && nx < W && ny < H && ink[ny * W + nx] === 1) { near = true; break }
      }
      if (near) ink[y * W + x] = 2
    }
  }
  const c = document.createElement('canvas')
  c.width = W; c.height = H
  const ctx = c.getContext('2d')
  const img = ctx.createImageData(W, H)
  const fills = (rows ?? [fill]).map(rgba), oc = outline && rgba(outline)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const k = ink[y * W + x]
    if (!k) continue
    const col = k === 1 ? fills[Math.min(fills.length - 1, Math.max(0, y - pad))] : oc
    const i = (y * W + x) * 4
    img.data[i] = col[0]; img.data[i + 1] = col[1]; img.data[i + 2] = col[2]; img.data[i + 3] = col[3]
  }
  ctx.putImageData(img, 0, 0)
  c.ink = { x: pad, y: pad }
  return c
}
