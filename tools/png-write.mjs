// Minimal 8-bit RGBA PNG writer (no deps) — the twin of png-read.mjs.
import { deflateSync } from 'node:zlib'
import { writeFileSync } from 'node:fs'

const CRC_TABLE = new Uint32Array(256).map((_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
function crc32(buf) {
  let c = 0xffffffff
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body))
  return Buffer.concat([len, body, crc])
}
// `few`: for a picture of few colours, with a palette if there are no more than 256 of them, and packed as well as can be
export function encodePng(width, height, rgba, { few = false } = {}) {
  const paletted = few && withPalette(width, height, rgba)
  if (paletted) return paletted
  const raw = Buffer.alloc((width * 4 + 1) * height)
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0                       // filter: none
    Buffer.from(rgba.buffer, rgba.byteOffset + y * width * 4, width * 4).copy(raw, y * (width * 4 + 1) + 1)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: few ? 9 : -1 })), chunk('IEND', Buffer.alloc(0)),
  ])
}
function withPalette(width, height, rgba) {
  const known = new Map(), raw = Buffer.alloc((width + 1) * height)   // (each row begins with its filter: none)
  for (let y = 0, i = 0; y < height; y++) for (let x = 0; x < width; x++, i += 4) {
    const colour = (rgba[i] << 24 | rgba[i + 1] << 16 | rgba[i + 2] << 8 | rgba[i + 3]) >>> 0
    let n = known.get(colour)
    if (n === undefined) { if (known.size === 256) return null; known.set(colour, n = known.size) }
    raw[y * (width + 1) + 1 + x] = n
  }
  const ihdr = Buffer.alloc(13), colours = [...known.keys()]
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8; ihdr[9] = 3
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('PLTE', Buffer.from(colours.flatMap(c => [c >>> 24, c >>> 16 & 255, c >>> 8 & 255]))), chunk('tRNS', Buffer.from(colours.map(c => c & 255))),
    chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
  ])
}
export function writePng(path, width, height, rgba) { writeFileSync(path, encodePng(width, height, rgba)) }
