// The strand's own sheet of squares (assets/kaleva/strand-squares.png): what the rules put together of several
// pictures, as a stone's shade on a painted ground. Each different square once, 128 to a row, in the order they
// came: add(dots) -> its name, 'tide_<n>'; picture() the sheet. A square is 256 dots, each the four bytes of its colour in one number.
// Pure; DOM-free, and never part of the game.
export const PX = 16
// a tile of a picture
export function squareOf({ width, pixels }, col, row) {
  const dots = new Uint32Array(PX * PX), to = new Uint8Array(dots.buffer)
  for (let v = 0; v < PX; v++) { const i = ((row * PX + v) * width + col * PX) * 4; to.set(pixels.subarray(i, i + PX * 4), v * PX * 4) }
  return dots
}
// one square over another: what is half clear, as a shade, darkens what is there
export function laidOver(low, top) {
  const out = low.slice()
  for (let i = 0; i < out.length; i++) {
    const a = top[i] >>> 24, was = out[i]
    if (a === 255 || (a && !(was >>> 24))) out[i] = top[i]
    else if (a) { const q = a / 255, mix = s => Math.round((was >> s & 255) * (1 - q) + (top[i] >> s & 255) * q); out[i] = ((was >>> 24) << 24 | mix(16) << 16 | mix(8) << 8 | mix(0)) >>> 0 }
  }
  return out
}

export function makeSheet() {
  const names = new Map(), list = []
  return {
    add(dots) {
      const key = String.fromCharCode(...new Uint16Array(dots.buffer, dots.byteOffset, 512))
      if (!names.has(key)) { names.set(key, `tide_${list.length}`); list.push(dots) }
      return names.get(key)
    },
    picture() {
      const width = 128 * 16, height = Math.max(1, Math.ceil(list.length / 128)) * 16, pixels = new Uint32Array(width * height)
      list.forEach((dots, n) => { for (let y = 0; y < 16; y++) pixels.set(dots.subarray(y * 16, y * 16 + 16), ((n >> 7) * 16 + y) * width + (n & 127) * 16) })
      return { width, height, pixels: new Uint8Array(pixels.buffer) }
    },
  }
}
