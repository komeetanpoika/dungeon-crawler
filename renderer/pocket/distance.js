// How far each cell of a map is from the nearest that `is`, near enough as the crow
// flies: a byte (or a truth) a cell, w to a row, 999 where there is none. The rules
// that lay the regions ask for it. Pure.
const SLANT = Math.SQRT2

export function distances(is, w) {
  const N = is.length, d = new Float32Array(N), last = w - 1
  for (let i = 0; i < N; i++) d[i] = is[i] ? 0 : 999
  for (let i = 0; i < N; i++) {
    const x = i % w, up = i >= w
    let v = d[i]
    if (x) v = Math.min(v, d[i - 1] + 1)
    if (up) v = Math.min(v, d[i - w] + 1)
    if (up && x) v = Math.min(v, d[i - w - 1] + SLANT)
    if (up && x < last) v = Math.min(v, d[i - w + 1] + SLANT)
    d[i] = v
  }
  for (let i = N - 1; i >= 0; i--) {
    const x = i % w, down = i < N - w
    let v = d[i]
    if (x < last) v = Math.min(v, d[i + 1] + 1)
    if (down) v = Math.min(v, d[i + w] + 1)
    if (down && x) v = Math.min(v, d[i + w - 1] + SLANT)
    if (down && x < last) v = Math.min(v, d[i + w + 1] + SLANT)
    d[i] = v
  }
  return d
}
