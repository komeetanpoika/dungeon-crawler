// What the tile editor may write into renderer/assets/tiles (main.cjs
// `editor-save-tile`). Checked here, in the main process, and not only in
// the page: the pack's own tiles are never writable, and every file in that
// folder is 16x16 (the web build's tile sheet carries only that size).

const SIZE = 16
// a tile drawn in the editor
const TILE_NAME = /^custom_[a-z0-9_]+$/
// a piece of a scenery picture drawn in the editor: sc_<name>_<col>_<row>
const PIECE_NAME = /^sc_[a-z0-9_]+_\d+_\d+$/
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

const writableTileName = name => typeof name === 'string' && (TILE_NAME.test(name) || PIECE_NAME.test(name))

// { w, h } from a PNG's header, or null when the bytes are not a PNG.
function pngSize(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 24) return null
  if (!buf.subarray(0, 8).equals(PNG_SIGNATURE) || buf.toString('latin1', 12, 16) !== 'IHDR') return null
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) }
}

// The bytes to write for tile `name` from the page's data URL. Throws on a
// name the editor may not write, on anything but a PNG, and on any size but 16x16.
function tilePng(name, dataURL) {
  if (!writableTileName(name)) throw new Error(`Invalid tile name: ${name}`)
  if (!String(dataURL).startsWith('data:image/png;base64,')) throw new Error('Expected PNG data URL')
  const buf = Buffer.from(String(dataURL).replace(/^data:image\/png;base64,/, ''), 'base64')
  const size = pngSize(buf)
  if (!size) throw new Error('Expected PNG data URL')
  if (size.w !== SIZE || size.h !== SIZE) throw new Error(`A tile is 16x16, not ${size.w}x${size.h}: ${name}`)
  return buf
}

module.exports = { writableTileName, pngSize, tilePng }
