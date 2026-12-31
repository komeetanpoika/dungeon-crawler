// The Kalevanlinna map's ground in other colours. A finished cell may carry a
// `tone` beside its `skin`: the skin stays the pack's own name, so whatever asks
// what the ground is (footsteps, the map screen, the look's rules) needs to know
// nothing of it, and the tone says in which colours it is drawn:
//   p        earth as black peat
//   m        grass as moss
//   w1..w8   water, a shade darker each (SHADES); a bank may have two: w2p, w3m
//   G        an edge of grass, drawn as one of peat: the rim of bare stone
// Pictures of the scenery have some more (data/scenery-tones.js):
//   G        ... and a trail's
//   M r o d  a patch of lighter grass as a patch of moss, red, golden or deep moss
//   L D      ... as a paler or a blacker patch of peat
//   W1..W8   ... as a patch of water in that shade
// and one of the strand's own grounds as the tile editor shows it (the game paints
// those: render/beds.js)
//   dry wet shoal heath
// Where one word has to say both (a loaded picture's name, the stored field, the
// tile editor) it is the skin, `~` and the tone: `named`, `splitTone`.
// Pure; DOM-free.

export const SHADES = 8
export const named = (skin, tone) => (tone ? `${skin}~${tone}` : skin)
export function splitTone(name) {
  const i = name.indexOf('~')
  return i < 0 ? { skin: name, tone: null } : { skin: name.slice(0, i), tone: name.slice(i + 1) }
}

// what each colour of the pack becomes
const EARTH = { eaa56c: '7a5b4b', cf8254: '634739', fec99c: '90705e' }
const BANK = { '8f673f': '3f2f2a', c58f5c: '664b3e', b48355: '533c33' }
const GRASS = { '84c669': '97a658', '65a556': '7b8c48', '8bd87d': 'aebb69', '8dc435': 'a3ab4c', '74bc5e': 'a5ab5c', '55a352': '8b9450', '3b8e49': '727d44' }
const OVER_TRAIL = { '84c669': '7a5b4b', '65a556': '634739' }
// (of the darkest shade: the others lie between it and the pack's blue)
const WATER = { '63c5cf': '4d707a', '8ed4db': '7d989c', '53b7c9': '3f5f6a', '6cc8d3': '55767e', '42a2c0': '324d59', '58b4ca': '41606b', ffffff: 'c3d2cf' }
// a patch of the meadow's lighter grass (scenery-ground.js `gr_lite_`), its colours by turns
const PATCH_FROM = ['8ccd6f', '93d375', '7cbf63', '75b85e']
const PATCH = { M: ['97a658', '9fae60'], r: ['a0624d', 'ab7159'], o: ['b0a552', 'bbb05d'], d: ['87984f', '7f904a'], D: ['6d5041', '64493b'], L: ['866553', '8e6d5a'] }

// (the tiles the strand's grounds go by, in the colours they are painted in: assets/kaleva/strand-grounds.png)
const BED = {
  dry: { e6dabf: 'e6dabf', d9caa9: 'd9caa9' }, wet: { d9caa9: 'd4c39b' }, shoal: { d9caa9: '8ad9d9' },
  heath: { '84c669': 'a2ad59', '8bd87d': 'a2ad59', '65a556': '8c984b', fdbe53: 'c77fb4', e38628: '8c5f86', ffffff: 'c77fb4' },
}

const rgb = s => [0, 2, 4].map(i => parseInt(s.slice(i, i + 2), 16))
const between = (a, b, t) => rgb(a).map((v, i) => Math.round(v + (rgb(b)[i] - v) * t))

// The colours a tone changes, 0xrrggbb -> [r, g, b]; any other stays as it is.
export function coloursOf(tone) {
  const out = new Map(), put = o => { for (const [from, to] of Object.entries(o)) out.set(parseInt(from, 16), rgb(to)) }
  if (BED[tone]) { put(BED[tone]); return out }
  const patch = PATCH[tone], water = /^W(\d)$/.exec(tone)
  if (patch || water) {
    const c = patch ? patch.map(rgb) : [between('63c5cf', WATER['63c5cf'], water[1] / SHADES)]
    PATCH_FROM.forEach((from, i) => out.set(parseInt(from, 16), c[i % c.length]))
    return out
  }
  const shade = /w(\d)/.exec(tone)
  if (shade) for (const [from, to] of Object.entries(WATER)) out.set(parseInt(from, 16), between(from, to, shade[1] / SHADES))
  if (tone.includes('p')) { put(EARTH); put(BANK) }
  if (tone.includes('m')) { put(BANK); put(GRASS) }
  if (tone.includes('G')) put(OVER_TRAIL)
  return out
}

// The ground of finished maps that is drawn in other colours: the names of its tiles.
// (Half a million cells are asked while the map opens: a name is put together once.)
export function tonedGround(maps) {
  const tones = new Map()
  for (const map of maps) for (const row of map) for (const { skin, tone } of row) {
    if (!tone || !skin) continue
    const of = tones.get(skin)
    if (of) of.add(tone)
    else tones.set(skin, new Set([tone]))
  }
  return [...tones].flatMap(([skin, of]) => [...of].map(tone => named(skin, tone)))
}
