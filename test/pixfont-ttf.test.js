import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { contoursOf, signedArea2, buildTTF, PX, UNITS_PER_EM } from '../renderer/ui/pixfont-ttf.js'
import { GLYPHS, pixelFontSize, PF_SIZES } from '../renderer/ui/pixfont.js'
import { ACTIONS, keysLabel, defaultBindings } from '../renderer/systems/bindings.js'
import { CLASS_HINTS } from '../renderer/data/pvp.js'
import { volumeLabel } from '../renderer/ui/menu.js'
import { snapDelta } from '../renderer/ui/pixel-snap.js'
import { SLOT_NAMES } from '../renderer/ui/inventory-panel-model.js'
import { readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const inkOf = src => [...src].filter(c => c === '#').length

describe('tracing a glyph into outlines', () => {
  it('a lone pixel is one clockwise square', () => {
    const c = contoursOf(['#'])
    assert.equal(c.length, 1)
    assert.equal(c[0].length, 4)
    assert.ok(signedArea2(c[0]) === -2, 'clockwise, area 1')
  })
  it('a closed ring (the heavy O) is an outline and a hole wound the other way', () => {
    for (const rows of [['###', '#.#', '###'], GLYPHS.heavy.O.split('|')]) {
      const c = contoursOf(rows)
      assert.equal(c.length, 2)
      const areas = c.map(signedArea2).sort((a, b) => a - b)
      assert.ok(areas[0] < 0 && areas[1] > 0, `windings ${areas}`)
    }
  })
  it('two pixels touching at a corner stay two outlines', () => {
    assert.equal(contoursOf(['#.', '.#']).length, 2)
    assert.equal(contoursOf(['.#', '#.']).length, 2)
  })
  it('every glyph of both faces: closed, corners only, and its outlines cover exactly its ink', () => {
    for (const [face, table] of Object.entries(GLYPHS)) for (const [ch, src] of Object.entries(table)) {
      const rows = src.split('|')
      const contours = contoursOf(rows)
      const area = contours.reduce((s, c) => s + signedArea2(c), 0)
      assert.ok(area === -2 * inkOf(src), `${face} '${ch}': outlines cover ${-area / 2}, ink ${inkOf(src)}`)
      for (const c of contours) {
        for (let i = 0; i < c.length; i++) {
          const [x1, y1] = c[i], [x2, y2] = c[(i + 1) % c.length]
          assert.ok((x1 === x2) !== (y1 === y2), `${face} '${ch}': a slanted or empty edge`)
        }
      }
      // the baseline sits under the seventh row; descenders go below it
      const ys = contours.flat().map(p => p[1])
      if (ys.length) assert.ok(Math.max(...ys) <= 7 && Math.min(...ys) >= 7 - rows.length, `${face} '${ch}' out of its rows`)
    }
  })
})

// A reader for the bytes, enough to check what browsers' font checkers check.
function readFont(buf) {
  const v = new DataView(buf)
  const n = v.getUint16(4)
  const tables = {}
  for (let i = 0; i < n; i++) {
    const at = 12 + i * 16
    const tag = String.fromCharCode(...new Uint8Array(buf, at, 4))
    tables[tag] = { sum: v.getUint32(at + 4), offset: v.getUint32(at + 8), length: v.getUint32(at + 12) }
  }
  return { v, n, tables }
}
const sum32 = (buf, offset, length) => {
  const b = new Uint8Array(buf, offset, Math.ceil(length / 4) * 4)
  let s = 0
  for (let i = 0; i < b.length; i += 4) s = (s + ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3])) >>> 0
  return s
}

describe('the TrueType font', () => {
  for (const [name, table, weight] of [['plain', GLYPHS.plain, 400], ['heavy', { ...GLYPHS.plain, ...GLYPHS.heavy }, 700]]) {
    const buf = buildTTF(table, { weight })
    const { v, n, tables } = readFont(buf)
    it(`${name}: the ten tables, in tag order, four-byte aligned, inside the file, checksums right`, () => {
      assert.equal(v.getUint32(0), 0x00010000)
      const tags = Object.keys(tables)
      assert.deepEqual(tags, ['OS/2', 'cmap', 'glyf', 'head', 'hhea', 'hmtx', 'loca', 'maxp', 'name', 'post'])
      assert.equal(n, 10)
      for (const [tag, t] of Object.entries(tables)) {
        assert.equal(t.offset % 4, 0, `${tag} misaligned`)
        assert.ok(t.offset + t.length <= buf.byteLength, `${tag} runs past the end`)
        if (tag !== 'head') assert.equal(t.sum, sum32(buf, t.offset, t.length), `${tag} checksum`)
      }
      assert.equal(sum32(buf, 0, buf.byteLength), 0xB1B0AFBA, 'the whole-file checksum adjustment')
      assert.equal(v.getUint16(tables.head.offset + 18), UNITS_PER_EM)
      assert.equal(v.getUint16(tables['OS/2'].offset + 4), weight)
    })
    it(`${name}: every character maps to a glyph as wide as its pixels plus one`, () => {
      const cm = tables.cmap.offset + v.getUint32(tables.cmap.offset + 8)
      assert.equal(v.getUint16(cm), 4, 'cmap format 4')
      const segX2 = v.getUint16(cm + 6), seg = segX2 / 2
      const ends = cm + 14, starts = ends + segX2 + 2, deltas = starts + segX2, ranges = deltas + segX2
      const glyphOf = code => {
        for (let i = 0; i < seg; i++) {
          if (code > v.getUint16(ends + i * 2)) continue
          if (code < v.getUint16(starts + i * 2) || v.getUint16(ranges + i * 2)) return 0
          return (code + v.getUint16(deltas + i * 2)) % 65536
        }
        return 0
      }
      const numGlyphs = v.getUint16(tables.maxp.offset + 4)
      assert.equal(numGlyphs, Object.keys(table).length + 1)
      const seen = new Set()
      for (const [ch, src] of Object.entries(table)) {
        const gid = glyphOf(ch.codePointAt(0))
        assert.ok(gid > 0 && gid < numGlyphs && !seen.has(gid), `'${ch}' maps to glyph ${gid}`)
        seen.add(gid)
        const adv = v.getUint16(tables.hmtx.offset + gid * 4)
        assert.equal(adv, (src.split('|')[0].length + 1) * PX, `'${ch}' advance`)
        // its outline: as many contours as tracing gives
        const start = v.getUint32(tables.loca.offset + gid * 4), end = v.getUint32(tables.loca.offset + gid * 4 + 4)
        const contours = contoursOf(src.split('|'))
        if (!contours.length) { assert.equal(end, start, `'${ch}' should be empty`); continue }
        assert.equal(v.getInt16(tables.glyf.offset + start), contours.length, `'${ch}' contours`)
      }
      assert.equal(glyphOf(0x263A), 0, 'a character it lacks goes to .notdef')
    })
  }
})

describe('menu sizes on whole device pixels', () => {
  it('a font pixel is a whole number of device pixels at every ratio', () => {
    for (const dpr of [1, 1.25, 1.5, 1.75, 2, 2.25, 2.625, 3, 3.5]) for (const css of Object.values(PF_SIZES)) {
      const dev = pixelFontSize(css, dpr) * dpr / 10
      assert.ok(Math.abs(dev - Math.round(dev)) < 1e-9 && dev >= 1, `${css} at ${dpr}: ${dev}`)
      assert.ok(Math.abs(pixelFontSize(css, dpr) / 10 - css) <= 0.5 / dpr + 1e-9, `${css} at ${dpr} strays to ${pixelFontSize(css, dpr) / 10}`)
    }
  })
  it('gives the plain sizes on an ordinary screen', () => {
    assert.equal(pixelFontSize(2, 1), 20)
    assert.equal(pixelFontSize(4, 1), 40)
    assert.equal(pixelFontSize(2, 1.25), 24)
    assert.equal(pixelFontSize(1.5, 2), 15)
  })
})

describe('putting text on whole device pixels', () => {
  it('says how far a position must move to land on a device pixel', () => {
    assert.equal(snapDelta(10, 1), 0)
    assert.equal(snapDelta(10.5, 1), 0.5)      // (half way rounds up)
    assert.equal(snapDelta(10.25, 1), -0.25)
    assert.ok(Math.abs(snapDelta(100.4, 1.25) - 0.4) < 1e-9, '100.4 CSS px is 125.5 device px: on to 126')
    assert.ok(Math.abs(snapDelta(100.3, 1.25) - (-0.3)) < 1e-9, '100.3 CSS px is 125.375 device px: back to 125')
    assert.ok(Math.abs(snapDelta(7.5, 2)) < 1e-9, 'a half CSS px is a whole device px at 2')
    for (const dpr of [1, 1.25, 1.5, 1.75, 2, 3]) for (const v of [0, 3.3, 17.81, 250.5, 1023.49]) {
      const at = (v + snapDelta(v, dpr)) * dpr
      assert.ok(Math.abs(at - Math.round(at)) < 1e-9 && Math.abs(snapDelta(v, dpr) * dpr) <= 0.5 + 1e-9, `${v} at ${dpr}`)
    }
  })
})

const stringsIn = file => {
  const src = readFileSync(new URL(file, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
  const quoted = [...src.matchAll(/'((?:[^'\\\n]|\\.)*)'/g)].map(m => m[1])
  // the words of a template, without what it fills in or any markup
  const templated = [...src.matchAll(/`((?:[^`\\]|\\.)*)`/g)].map(m => m[1].replace(/\$\{[^}]*\}/g, ' ').replace(/<[^>]*>/g, ' '))
  return [...quoted, ...templated]
    .filter(s => !/^[.#/]|\.js$|^(menu|inv)-|^[a-z]+$|^\[|^\.\//.test(s.trim()))
    .filter(s => !/\p{Extended_Pictographic}/u.test(s))   // an emoji stands in for a missing icon: the emoji font draws it
}

describe('the bag writes only letters the font has', () => {
  const missing = s => [...s].filter(ch => !GLYPHS.plain[ch] && !/\s/.test(ch))
  it('every string in the bag and its model, the slot names', () => {
    const texts = [...stringsIn('../renderer/ui/inventory-panel.js'), ...stringsIn('../renderer/ui/inventory-panel-model.js'), ...Object.values(SLOT_NAMES), '×12']
    assert.ok(texts.length > 40, `only ${texts.length} strings found: the scan is broken`)
    for (const t of texts) assert.deepEqual(missing(t), [], `"${t}"`)
  })
  it('every name the game gives a thing (items, places, people)', () => {
    const root = new URL('../renderer/', import.meta.url).pathname
    const files = []
    const walk = d => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) { if (f !== 'assets') walk(p) } else if (/\.(js|json)$/.test(f) && f !== 'painter-maps.json') files.push(p) } }
    walk(root)
    let names = 0
    for (const f of files) for (const m of readFileSync(f, 'utf8').matchAll(/["']?name["']?\s*:\s*(['"])((?:(?!\1)[^\\\n]|\\.)*)\1/g)) {
      names++
      assert.deepEqual(missing(m[2]), [], `${f.slice(root.length)}: "${m[2]}"`)
    }
    assert.ok(names > 100, `only ${names} names found: the scan is broken`)
  })
})

describe('the menus write only letters the font has', () => {
  const missing = s => [...s].filter(ch => !GLYPHS.plain[ch])
  it('every string in menu.js, the action names, key names and class hints', () => {
    const src = readFileSync(new URL('../renderer/ui/menu.js', import.meta.url), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
    const strings = [...src.matchAll(/'((?:[^'\\\n]|\\.)*)'/g)].map(m => m[1])
      .filter(s => !/^[.#/]|\.js$|^menu-|^[a-z]+$/.test(s))   // imports, class names, ids, events
    const texts = [...strings, ...ACTIONS.map(a => `${a.label}:  ${keysLabel(defaultBindings(), a.id)}`), ...Object.values(CLASS_HINTS), volumeLabel(0.4), '1. Väinö — warrior — 3 / 1', '…']
    for (const t of texts) assert.deepEqual(missing(t), [], `"${t}"`)
  })
})
