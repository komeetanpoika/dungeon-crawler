// The gallery: the fixed spots (spots.mjs) drawn under each look, side by
// side, by the game's own code: the Wilds generator makes the piece, the
// tile layer bakes it with the look's scenery, and Renderer.drawCover puts
// the cast behind the crowns. Nothing here is a copy of the game's drawing.
//
// Address: ?spot=<id>|all &look=a,b,c &size=desktop|phone &cast=0 &flip=1
//          &plain=1 (one bare canvas of the first spot and look, for shoot.mjs)
import { SPOTS, DUNGEON_SPOTS, SEED, SIZES, SETS, spotById, spotsOf } from './spots.mjs'
import { loadDungeon, drawDungeon, dungeonLegend } from './dungeon-view.js'
import { kitFor } from '../../renderer/data/dungeon-kits.js'
import { generatePiece } from '../../renderer/wilds/piece.js'
import { PIECE } from '../../renderer/wilds/layout.js'
import { Renderer } from '../../renderer/render/canvas.js'
import { makeTileLayer } from '../../renderer/render/tile-layer.js'
import { loadMoreSprites } from '../../renderer/render/sprites.js'
import { LOOKS, PICTURES, DEFAULT_LOOK, pictureTiles } from '../../renderer/data/scenery.js'
import { buildPictures, pictureDefsFromFile, wholeDefs } from '../../renderer/scenery/pictures.js'
import { isWalkable } from '../../renderer/systems/entities.js'

const S = 32
const q = new URLSearchParams(location.search)
const $ = id => document.getElementById(id)
const sprites = {}
const pieces = new Map()
let pictures = null
// the pictures drawn in the editor (renderer/data/scenery-pictures.json), asked for once
let fileDefs = null
const filePictures = () => fileDefs ??= fetch('../../renderer/data/scenery-pictures.json').then(r => (r.ok ? r.json() : {})).catch(() => ({})).then(pictureDefsFromFile)

// who and what stands in every view, to judge whether a look hides them
const CAST = [
  { key: 'gap', label: 'the hero in a gap between trees', tile: 'tile_0097' },
  { key: 'north', label: 'a helper just north of a tree', tile: 'tile_0112' },
  { key: 'near', label: 'a monster', tile: 'tile_0121' },
  { key: 'near', label: 'a villager', tile: 'tile_0098' },
  // (as in the game: what does not live is drawn in front of every crown)
  { key: 'near', label: 'a chest', tile: 'tile_0090', front: true },
  { key: 'near', label: 'loot', tile: 'item_meat', front: true },
  { key: 'shroom', label: 'a mushroom', overlay: 'ow_mushroom' },
]
// (&cast=deck, the bridges: who stands on the planks nearest the spot)
const DECK_CAST = [
  { key: 'deckS', label: 'the hero by a bridge\'s south side', tile: 'tile_0097' },
  { key: 'deckN', label: 'a helper by its north side', tile: 'tile_0112' },
  { key: 'deck', label: 'a villager on the deck', tile: 'tile_0098' },
]
const isDeck = n => typeof n === 'string' && n.startsWith('ow_pier_deck_')
const isTree = n => typeof n === 'string' && (n.startsWith('ow_tree_') || n.startsWith('ow_deadtree_') || n.startsWith('ow_greytree_'))

// Where the cast stands: the cells nearest the spot that fit each part.
function placeCast(cells, spot) {
  const tree = (x, y) => isTree(cells[y]?.[x]?.overlay)
  const free = (x, y) => { const c = cells[y]?.[x]; return !!c && isWalkable(c.tile, c) && !c.overlay }
  const deck = (x, y) => isDeck(cells[y]?.[x]?.overlay)
  const fits = {
    deck, deckS: (x, y) => deck(x, y) && !deck(x, y + 1) && deck(x - 1, y) && deck(x + 1, y), deckN: (x, y) => deck(x, y) && !deck(x, y - 1) && deck(x - 1, y) && deck(x + 1, y),
    gap: (x, y) => free(x, y) && tree(x - 1, y) && tree(x + 1, y),
    north: (x, y) => free(x, y) && tree(x, y + 1),
    near: (x, y) => free(x, y) && (tree(x, y + 1) || tree(x - 1, y + 1) || tree(x + 1, y + 1) || tree(x, y + 2)),
    shroom: (x, y) => free(x, y) && (tree(x - 1, y + 1) || tree(x + 1, y + 1) || tree(x, y + 1)),
  }
  const taken = new Set(), out = []
  for (const who of q.get('cast') === 'deck' ? DECK_CAST : CAST) {
    let best = null
    for (let r = 0; r < 12 && !best; r++) for (let dy = -r; dy <= r && !best; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue
      const x = spot.x + dx, y = spot.y + dy
      // (not in each other's pockets: two cells apart at least)
      if ([...taken].some(k => { const [tx, ty] = k.split(',').map(Number); return Math.abs(tx - x) < 2 && Math.abs(ty - y) < 2 })) continue
      if (fits[who.key](x, y)) { best = { x, y }; break }
    }
    if (!best) continue
    taken.add(`${best.x},${best.y}`)
    out.push({ ...who, ...best })
  }
  return out
}

function pieceOf(spot) {
  const key = `${spot.wx},${spot.wy}`
  if (pieces.has(key)) return pieces.get(key)
  const piece = generatePiece(SEED, spot.wx, spot.wy)
  for (const row of piece.cells) for (const c of row) { c.explored = true; c.visible = true }
  const cast = placeCast(piece.cells, spot)
  // with the cast (a mushroom is a cell's overlay) and without
  const bare = piece.cells, withCast = piece.cells.map(row => row.slice())
  for (const who of cast) if (who.overlay) withCast[who.y][who.x] = { ...bare[who.y][who.x], overlay: who.overlay }
  const made = { bare, withCast, cast }
  pieces.set(key, made)
  return made
}

async function loadFor(cells) {
  const names = new Set([...CAST, ...DECK_CAST].map(c => c.tile ?? c.overlay))
  for (const row of cells) for (const c of row) for (const n of [c.skin, c.overlay, c.deco]) if (n) names.add(n)
  // as in the game: the built-in pictures and the editor's, one of the same name taking the place
  const mine = await filePictures()
  for (const t of [...pictureTiles(), ...pictureTiles(mine)]) names.add(t)
  const before = Object.keys(sprites).length
  await loadMoreSprites(sprites, [...names])
  if (Object.keys(sprites).length !== before || !pictures) pictures = buildPictures(sprites, () => document.createElement('canvas'), { ...PICTURES, ...wholeDefs(mine, sprites) }, S / 16)
}

// one renderer for every view: only its camera, its tile layer and its cover pass are used
const scratch = document.createElement('canvas')
const renderer = new Renderer(scratch, { tileLayer: makeTileLayer(() => document.createElement('canvas')), weatherLayer: null, tranceLayer: null, hueWheel: null })

// a dungeon spot is shown under the game's look (the dungeon as it is) and the
// looks that dress dungeons; an open-land spot under every look that does not
const looksFor = (spot, looks) => {
  if (spot.dungeon) return ['today', DEFAULT_LOOK]
  return looks.length ? looks : [DEFAULT_LOOK]
}
const load = spot => (spot.dungeon ? loadDungeon(sprites, spot).then(() => loadFor([])) : loadFor(pieceOf(spot).withCast))

function drawView(canvas, spot, lookName, size, withCast) {
  if (spot.dungeon) return drawDungeon(canvas, renderer, sprites, pictures, spot, lookName, SIZES[size], withCast)
  const { w, h } = SIZES[size]
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  ctx.imageSmoothingEnabled = false
  const made = pieceOf(spot), map = withCast ? made.withCast : made.bare
  const camX = Math.round(spot.x * S + S / 2 - w / 2), camY = Math.round(spot.y * S + S / 2 - h / 2)
  renderer.camX = camX
  renderer.camY = camY
  renderer.coverOff = false
  const layer = renderer.tileLayer
  layer.setScenery({ look: LOOKS[lookName], pictures, offX: spot.wx * PIECE, offY: spot.wy * PIECE, seed: SEED })
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, w, h)
  layer.draw(ctx, map, sprites, S, camX, camY, w, h, 0)
  if (withCast) for (const who of made.cast) {
    if (!who.tile || !sprites[who.tile]) continue
    ctx.drawImage(sprites[who.tile], who.x * S - camX, who.y * S - camY, S, S)
    if (!who.front) renderer.drawCover(ctx, map, who.x * S + S / 2, who.y * S + S / 2)
  }
  // what is walked under (a roof's top row, wilds/over.js) goes over the people, as in the game
  layer.drawOver?.(ctx, map, sprites, S, camX, camY, w, h, 0)
}

const caption = (name, spot) => (!spot?.dungeon ? `<b>${name}</b> — ${LOOKS[name].about ?? ''}`
  : LOOKS[name].dungeon === 'none' ? '<b>before</b> — The dungeon as it was drawn.' : `<b>now</b> — Depth ${spot.dungeon.depth} in its kit: ${kitFor(spot.dungeon.depth)?.name ?? 'none'}.`)

const lookList = () => {
  const asked = (q.get('look') ?? '').split(',').filter(n => Object.hasOwn(LOOKS, n))
  return asked.length ? asked : Object.keys(LOOKS)
}

async function show() {
  const size = SIZES[$('size').value] ? $('size').value : 'desktop'
  const group = spotsOf($('spot').value)
  const spots = group.length ? group : [spotById($('spot').value) ?? SPOTS[0]]
  const chosen = [...document.querySelectorAll('#looks button.on')].map(b => b.dataset.look)
  const withCast = $('cast').checked, flip = $('flip').checked
  const main = $('main')
  main.textContent = ''
  main.className = flip ? 'flip' : ''
  for (const spot of spots) {
    $('status').textContent = `drawing ${spot.title}…`
    await new Promise(r => setTimeout(r))
    await load(spot)
    const looks = looksFor(spot, chosen)
    const section = document.createElement('section')
    const h2 = document.createElement('h2')
    h2.textContent = spot.dungeon ? `${spot.title} — seed ${spot.dungeon.seed}` : `${spot.title} — seed ${SEED}, piece ${spot.wx},${spot.wy}, cell ${spot.x},${spot.y}`
    const row = document.createElement('div')
    row.className = 'row'
    const figure = name => {
      const fig = document.createElement('figure'), cap = document.createElement('figcaption'), canvas = document.createElement('canvas')
      cap.innerHTML = caption(name, spot)
      drawView(canvas, spot, name, size, withCast)
      fig.append(cap, canvas)
      return { fig, cap, canvas }
    }
    if (flip) {
      let i = 0
      const f = figure(looks[0])
      f.canvas.addEventListener('click', () => {
        i = (i + 1) % looks.length
        f.cap.innerHTML = caption(looks[i], spot)
        drawView(f.canvas, spot, looks[i], size, withCast)
      })
      row.append(f.fig)
    } else for (const name of looks) row.append(figure(name).fig)
    const legend = document.createElement('p')
    legend.className = 'legend'
    legend.textContent = !withCast ? '' : spot.dungeon ? dungeonLegend(spot) : `In the view: ${pieceOf(spot).cast.map(c => c.label).join(', ')}.`
    section.append(h2, row, legend)
    main.append(section)
  }
  $('status').textContent = ''
}

async function plain() {
  document.body.className = 'plain'
  document.querySelector('header').remove()
  const spot = spotById(q.get('spot')) ?? SPOTS[0], size = SIZES[q.get('size')] ? q.get('size') : 'desktop'
  await load(spot)
  const canvas = document.createElement('canvas')
  canvas.id = 'view'
  drawView(canvas, spot, lookList()[0], size, q.get('cast') !== '0')
  $('main').style.padding = '0'
  $('main').append(canvas)
  document.title = 'ready'
}

if (q.get('plain')) plain()
else {
  for (const s of [{ id: 'all', title: 'All spots' }, ...SETS.map(id => ({ id, title: `All: the ${id}` })), ...SPOTS, ...DUNGEON_SPOTS]) $('spot').add(new Option(s.title, s.id))
  $('spot').value = q.get('spot') ?? 'deep'
  if (SIZES[q.get('size')]) $('size').value = q.get('size')
  $('cast').checked = q.get('cast') !== '0'
  $('flip').checked = q.get('flip') === '1'
  const on = lookList()
  for (const name of Object.keys(LOOKS)) {
    const b = document.createElement('button')
    b.textContent = name
    b.dataset.look = name
    if (on.includes(name)) b.className = 'on'
    b.addEventListener('click', () => { b.classList.toggle('on'); show() })
    $('looks').append(b, ' ')
  }
  for (const id of ['spot', 'size', 'cast', 'flip']) $(id).addEventListener('change', show)
  show()
}
