// Where two grounds meet: the longest stretch of a row, or of a column, along
// which they do so without a step, in tiles. A border the land drew for itself
// wanders; one that runs on straight was drawn by a grid. `map` a finished map,
// `box` { x0, y0, x1, y1 } the cells looked at, both ends in. Hands back
// { tiles, x, y, grounds }: the longest, and where it begins.
// What counts is one ground against another and one shade of water against
// another; a trail's side, a shore and what somebody built may be as straight as
// they like. Painted ground (a cell's `bed`) goes by its name, the painted sea too:
// its shore counts.
export function groundOf({ skin, tone, bed }) {
  if (bed) return bed
  if (/^ow_(water|pond_|shore_|mud_)/.test(skin ?? '')) return `water ${/^w(\d)/.exec(tone ?? '')?.[1] ?? 0}`
  if (skin?.startsWith('ow_grass')) return tone === 'm' ? 'moss' : 'grass'
  if (skin?.startsWith('ow_dirt')) return tone === 'p' ? 'peat' : null
  return /^ow_mtn_(ground|edge)/.test(skin ?? '') ? 'stone' : null
}
const wet = g => g.startsWith('water')

export function longestLevel(map, { x0, y0, x1, y1 }, counts = () => true) {
  const at = (x, y) => groundOf(map[y][x])
  const pair = (p, q) => (p && q && p !== q && wet(p) === wet(q) && counts(p, q) ? `${p} and ${q}` : null)
  let best = { tiles: 0 }
  const run = (n, met, cell) => {
    for (let i = 0, start = 0, was = null; i <= n; i++) {
      const now = i < n ? met(i) : null
      if (now === was) continue
      if (was && i - start > best.tiles) { const [x, y] = cell(start); best = { tiles: i - start, x, y, grounds: was } }
      was = now; start = i
    }
  }
  for (let y = y0; y < y1; y++) run(x1 - x0 + 1, i => pair(at(x0 + i, y), at(x0 + i, y + 1)), i => [x0 + i, y])
  for (let x = x0; x < x1; x++) run(y1 - y0 + 1, i => pair(at(x, y0 + i), at(x + 1, y0 + i)), i => [x, y0 + i])
  return best
}
