// The noise the strand's shapes are bent by. The rules that lay it, the depths of
// its sea and the painter of its ground share these: another run of numbers, and
// every shore would lie elsewhere. Pure.

// a number in 0..1 for a whole x and y
export function rnd(x, y, seed = 0) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1442695041)) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h ^= h >>> 16
  return (h >>> 0) / 4294967296
}
export const ease = t => t * t * (3 - 2 * t)
// 0..1, a number at every whole x and y and smooth between them
export function noise(x, y, seed = 0) {
  const X = Math.floor(x), Y = Math.floor(y), u = ease(x - X), v = ease(y - Y)
  return (rnd(X, Y, seed) * (1 - u) + rnd(X + 1, Y, seed) * u) * (1 - v) + (rnd(X, Y + 1, seed) * (1 - u) + rnd(X + 1, Y + 1, seed) * u) * v
}
// 0..1 over the tiles in two sizes of wave, on axes that lie askew to them: what is
// bent by it does not run along the tiles
export function askew(seed, salt, x, y, freq) {
  const u = (0.83 * x - 0.56 * y) * freq + 500, v = (0.56 * x + 0.83 * y) * freq + 500
  return 0.68 * noise(u, v, seed + salt) + 0.32 * noise(u * 2.1 + 7, v * 2.1 + 3, seed + salt + 50)
}
