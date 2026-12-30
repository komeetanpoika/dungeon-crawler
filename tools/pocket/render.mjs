// Draw the pocket test map's outside and inside to PNGs with the real tile
// art, to look at them without running the game.
//
//   node tools/pocket/render.mjs [--scale 4] [--out dir] [--mirage]
//   node tools/pocket/render.mjs --kaleva [--scale 2] [--out dir] [--join]
//     (prints, per region, the largest window its switch shows exactly)
//   node tools/pocket/render.mjs --look mountain:236:440:76:46[:16[:name]] … [--out dir]
//     (as the game draws it: outside, or a region; from tile x, y; w x h tiles; pixels a tile;
//     --ebb 3: the strand after the sea has drawn back three times;
//     case:<file> for a map is land that is not in the game yet: look.js `add`)
//
// Writes <dir>/outside.png and <dir>/inside.png; marks the gates (and,
// inside, the landmarks and the oasis). With --mirage: the second test
// map, <dir>/mirage-outside.png and <dir>/mirage-deep.png. With --kaleva:
// the third, the Kalevanlinna map, <dir>/kaleva-outside.png and
// <dir>/kaleva-<region>.png for each deep, bare, and a -marks copy of each:
// on the outside the fields, each region's shared zone (mouth.js) and its
// two switch lines, and the signposts; in a deep the mouth, the zone and the
// switch lines, the landmarks by name with the chain between them, the place,
// the finds, and what a plan built. With --join besides,
// <dir>/kaleva-<region>-join.png and -join-outside.png at scale 8: the deep
// and the outside over the same tiles, 60 either side of the zone's far edge
// across the mouth and 30 into each flank, the zone's far edge marked, to see
// whether the two maps meet. All of these are the bare tiles. --look draws a
// piece of the third map with everything the game's own look lays over them
// (look.js): grass, big trees, mountains, shores. <dir>/<name>.png each, the
// name given or <map>-<x>-<y>.
import fs from 'node:fs'
import path from 'node:path'
import { drawPieces } from '../wilds/draw.mjs'
import { artsOf, overlay } from './render-lib.mjs'
import { funnelTopology } from '../../renderer/pocket/topology.js'
import { buildOutside } from '../../renderer/pocket/outside.js'
import { buildInside } from '../../renderer/pocket/inside.js'
import { GATES, gateCell } from '../../renderer/pocket/layout.js'

const args = process.argv.slice(2)
const flag = (name, dflt) => { const i = args.indexOf(name); return i < 0 ? dflt : args[i + 1] }
const scale = Number(flag('--scale', 4)), dir = flag('--out', '.')

// --look: pieces of the third map drawn by the game's own tile layer, in a page (look-page.mjs)
if (args.includes('--look')) {
  const { REGIONS } = await import('../../renderer/pocket/kaleva.js'), { withLook } = await import('./look-page.mjs')
  const views = args.filter(a => /^([a-z]+|case:[^:]+)(:\d+){4}/.test(a)).map(a => {
    const [, map, rest] = /^(case:[^:]+|[a-z]+):(.*)$/.exec(a), [x, y, w, h, px = 16, name = `${path.basename(map.replace(/^case:/, ''), '.json')}-${x}-${y}`] = rest.split(':')
    if (!map.startsWith('case:') && map !== 'outside' && !REGIONS.includes(map)) throw new Error(`no such map: ${map} (outside, ${REGIONS.join(', ')}, case:<file>)`)
    return { args: [map, ...[x, y, w, h, px].map(Number)], file: path.join(dir, `${name}.png`) }
  })
  const ebb = Number(flag('--ebb', 0))
  if (![0, 1, 2, 3, 4, 5].includes(ebb)) throw new Error(`--ebb ${flag('--ebb')}: 0 to 5`)
  if (!views.length) throw new Error('nothing to draw: --look <map>:<x>:<y>:<w>:<h>[:<pixels a tile>[:<name>]] …')
  fs.mkdirSync(dir, { recursive: true })
  await withLook(views.map(v => v.args[0]), async page => {
    for (const v of views) {
      const url = await page.evaluate(a => window.look.draw(...a), v.args)
      fs.writeFileSync(v.file, Buffer.from(url.split(',')[1], 'base64'))
      console.log('wrote', v.file)
    }
  }, { ebb })
  process.exit(0)
}

// --kaleva: the third test map (kaleva.js), its outside and its three deeps,
// as their rules lay them (kaleva-lay.js)
if (args.includes('--kaleva')) {
  const S = Number(flag('--scale', 2))
  const { REGIONS, fieldAt } = await import('../../renderer/pocket/kaleva.js')
  const { layKaleva } = await import('../../renderer/pocket/kaleva-lay.js'), { given } = await import('./lay-land.mjs')
  const { squareAt } = await import('./monuments.mjs')
  const file = n => path.join(dir, n)
  const marksOf = n => file(n.replace(/\.png$/, '-marks.png'))
  let t = performance.now()
  const { lands, deeps, outside: o } = layKaleva(given())
  console.log(`built in ${(performance.now() - t).toFixed(0)} ms`)
  const Ts = Object.fromEntries(REGIONS.map(n => [n, lands[n].T]))
  // the largest window each region's switch shows exactly (mouth.js exactWindow)
  const { exactWindow } = await import('../../renderer/pocket/mouth.js')
  for (const n of REGIONS) { const e = exactWindow(Ts[n]); console.log(`${n}: a switch is exact for a window up to ${e.w} x ${e.h} (the zone's room beyond the band, in tiles: ${JSON.stringify(e.room)})`) }
  // a switch line (d) across the mouth, as two outside or deep cells
  const lineIn = (T, d, outside) => [T.mouth.a0, T.mouth.a1].map(a => { const c = T.cell(a, d); if (!outside) return [c.x, c.y]; const p = T.toOutside(c.x, c.y); return [p.X, p.Y] })

  // the outside: each field's edge, each region's zone, the switch lines
  const edge = [], zone = []
  const inField = (x, y) => REGIONS.some(n => fieldAt(n, x, y))
  for (let y = 0; y < o.h; y++) for (let x = 0; x < o.w; x++) {
    if (inField(x, y) && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => !inField(x + dx, y + dy))) edge.push(x, y)
    if (REGIONS.some(n => Ts[n].zone(x, y))) zone.push(x, y)
  }
  const oName = 'kaleva-outside.png'
  console.log('wrote', await drawPieces(artsOf(o.map, []), { scale: S, out: file(oName) }))
  console.log('wrote', await overlay(file(oName), marksOf(oName), S, {
    fills: [{ c: 'rgba(59,130,246,0.18)', cells: zone }, { c: 'rgba(255,255,255,0.85)', cells: edge }],
    lines: REGIONS.flatMap(n => [{ c: '#f97316', width: 2, pts: lineIn(Ts[n], Ts[n].lines.out, true) }, { c: '#dc2626', width: 2, pts: lineIn(Ts[n], Ts[n].lines.in, true) }]),
    points: [
      { ...o.spawn, c: '#fff', label: 'spawn' },
      ...o.signs.map(s => ({ x: s.x, y: s.y, c: '#facc15', label: `sign: ${s.title}` })),
      ...Object.entries(o.posts).map(([k, p]) => ({ ...p, c: '#a3e635', r: 3, label: `post ${k}`, below: true })),
    ],
    legend: [['#fff', 'field edge'], ['#3b82f6', 'shared zone'], ['#f97316', 'switch line out'], ['#dc2626', 'switch line in'], ['#facc15', 'signpost'], ['#a3e635', 'post (beside it)']],
  }))

  // each deep: bare, then the chain over it
  for (const n of REGIONS) {
    const T = Ts[n], d = deeps[n]
    const xy = p => { const c = T.cell(p.a, p.d); return [c.x, c.y] }
    const L = d.laid, name = `kaleva-${n}.png`, dz = []
    // (what a plan built: the main thing of each piece by its kind, the small ones by a dot)
    const built = (lands[n].pieces ?? []).flatMap(p => [...(p.main ? [{ ...p.main, big: true }] : []), ...p.small].map(m => ({ x: p.x0 + m.x, y: p.y0 + m.y, c: '#e879f9', r: m.big ? 4 : 2, label: m.big ? m.kind : undefined })))
    for (let y = 0; y < d.h; y++) for (let x = 0; x < d.w; x++) { const p = T.toOutside(x, y); if (T.zone(p.X, p.Y)) dz.push(x, y) }
    console.log('wrote', await drawPieces(artsOf(d.map, []), { scale: S, out: file(name), squareAt }))
    console.log('wrote', await overlay(file(name), marksOf(name), S, {
      fills: [{ c: 'rgba(59,130,246,0.18)', cells: dz }],
      lines: [
        { c: '#fff', width: 3, pts: [xy({ a: T.mouth.a0, d: 0 }), xy({ a: T.mouth.a1, d: 0 })] },
        { c: '#fff', width: 1, dash: [4, 4], pts: [xy({ a: T.mouth.a0, d: T.mouth.length }), xy({ a: T.mouth.a1, d: T.mouth.length })] },
        { c: '#f97316', width: 2, pts: lineIn(T, T.lines.out) },
        { c: '#dc2626', width: 2, pts: lineIn(T, T.lines.in) },
        { c: '#ef4444', width: 2, dash: [6, 4], pts: [xy({ a: Math.round((T.mouth.a0 + T.mouth.a1) / 2), d: 0 }), ...L.marks.map(xy), xy(L.place)] },
      ],
      points: [
        ...L.marks.map(m => { const [x, y] = xy(m); return { x, y, c: '#ef4444', label: `${m.id}: ${m.name}` } }),
        { x: d.place.x, y: d.place.y, c: '#3b82f6', r: 5, label: `place: ${d.place.id}` },
        ...(d.place.points ?? []).map(p => ({ x: p.x, y: p.y, c: '#93c5fd', r: 2.5 })),
        ...d.finds.map(f => ({ x: f.x, y: f.y, c: '#22c55e', label: `find: ${f.id}` })),
        ...built,
      ],
      legend: [['#fff', 'the mouth: the field\'s first row (dashed: its far wall)'], ['#3b82f6', 'shared zone'], ['#f97316', 'switch line out'], ['#dc2626', 'switch line in'], ['#ef4444', 'the way in, landmarks, the chain'], ['#3b82f6', 'place (its points pale)'], ['#22c55e', 'finds'], ...(lands[n].pieces ? [['#e879f9', 'what the plan built']] : [])],
    }))
    if (!args.includes('--join')) continue
    // the join: the same tiles on both maps, the deep's box by its cells
    let far = -Infinity
    for (let i = 0; i < dz.length; i += 2) { const { a, d: dd } = T.adOf(dz[i], dz[i + 1]); if (a >= T.mouth.a0 && a <= T.mouth.a1) far = Math.max(far, dd) }
    const corners = [T.cell(T.mouth.a0 - 30, far - 60), T.cell(T.mouth.a1 + 30, far - 60), T.cell(T.mouth.a0 - 30, far + 60), T.cell(T.mouth.a1 + 30, far + 60)]
    const x0 = Math.min(...corners.map(c => c.x)), x1 = Math.max(...corners.map(c => c.x)), y0 = Math.min(...corners.map(c => c.y)), y1 = Math.max(...corners.map(c => c.y))
    const none = { skin: null }
    const crop = f => Array.from({ length: y1 - y0 + 1 }, (_, j) => Array.from({ length: x1 - x0 + 1 }, (_, i) => f(x0 + i, y0 + j) ?? none))
    const deepCrop = crop((x, y) => d.map[y]?.[x])
    const outCrop = crop((x, y) => { const p = T.toOutside(x, y); return o.map[p.Y]?.[p.X] })
    const farLine = [T.cell(T.mouth.a0 - 30, far + 0.5), T.cell(T.mouth.a1 + 30, far + 0.5)].map(c => [c.x - x0, c.y - y0])
    for (const [m, sfx] of [[deepCrop, 'join'], [outCrop, 'join-outside']]) {
      const jn = `kaleva-${n}-${sfx}.png`
      console.log('wrote', await drawPieces(artsOf(m, []), { scale: 8, out: file(jn), squareAt }))
      console.log('wrote', await overlay(file(jn), marksOf(jn), 8, {
        lines: [{ c: '#3b82f6', width: 2, dash: [8, 6], pts: farLine }],
        legend: [['#3b82f6', `the zone's far edge (${sfx === 'join' ? 'the deep' : 'the outside, read at the deep\'s cells'})`]],
      }))
    }
  }
  process.exit(0)
}

// --mirage: the second test map (mirage.js), its outside and its deep
if (args.includes('--mirage')) {
  const { mirageTopology } = await import('../../renderer/pocket/mirage.js')
  const { buildMirageOutside, buildDeep } = await import('../../renderer/pocket/mirage-maps.js')
  const MT = mirageTopology(), mo = buildMirageOutside()
  const t = performance.now()
  const md = buildDeep(MT)
  console.log(`deep built in ${(performance.now() - t).toFixed(0)} ms`)
  console.log('wrote', await drawPieces(artsOf(mo.map, [{ ...mo.spawn, c: '#fff', label: 'spawn' }]), { scale, marks: true, out: path.join(dir, 'mirage-outside.png') }))
  const marks = [...md.landmarks.map((l, i) => ({ ...l, c: '#facc15', label: `mark ${i + 1}` })), { ...md.oasis, c: '#60a5fa', label: 'oasis' }]
  console.log('wrote', await drawPieces(artsOf(md.map, marks), { scale: Math.min(scale, 2), marks: true, out: path.join(dir, 'mirage-deep.png') }))
  process.exit(0)
}

const T = funnelTopology()
const out = buildOutside()
const t0 = performance.now()
const ins = buildInside(T, out.map)
console.log(`inside built in ${(performance.now() - t0).toFixed(0)} ms`)
const outMarks = [{ ...out.spawn, c: '#fff', label: 'spawn' }, ...GATES.map(g => { const c = gateCell(g); return { x: c.X, y: c.Y, c: '#e2462b', label: g.id } })]
const inMarks = [
  ...T.gates.map(g => ({ x: g.inside.x, y: g.inside.y, c: '#e2462b', label: g.id })),
  ...ins.landmarks.map((l, i) => ({ ...l, c: '#facc15', label: `mark ${i + 1}` })),
  { ...ins.oasis, c: '#60a5fa', label: 'oasis' },
]
console.log('wrote', await drawPieces(artsOf(out.map, outMarks), { scale, marks: true, out: path.join(dir, 'outside.png') }))
console.log('wrote', await drawPieces(artsOf(ins.map, inMarks), { scale, marks: true, out: path.join(dir, 'inside.png') }))
