import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { GLYPHS, measure, maskOf, CAP, FONT_H } from '../renderer/ui/pixfont.js'
import { sceneScale, layoutFor, armAt, SCENE_ROWS, ARM_H, TITLE_TILES, loadTitleTiles } from '../renderer/ui/title-scene.js'

const DESKTOP = ['Adventure', 'Dungeon Rush', 'PvP arena', 'Settings', 'Open Editor', 'Quit']
const WEB = ['Adventure', 'Dungeon Rush', 'PvP arena', 'Settings']

describe('the pixel font', () => {
  it('every glyph is a clean grid: 7 rows (9 with descenders), every row as wide as the first', () => {
    for (const [face, table] of Object.entries(GLYPHS)) {
      for (const [ch, src] of Object.entries(table)) {
        const rows = src.split('|')
        assert.ok(rows.length === CAP || rows.length === FONT_H, `${face} '${ch}' has ${rows.length} rows`)
        assert.ok(rows.every(r => r.length === rows[0].length), `${face} '${ch}' has ragged rows`)
        assert.ok(rows.every(r => /^[#.]+$/.test(r)), `${face} '${ch}' has a stray character`)
      }
    }
  })
  it('has every letter the title screen writes, in both faces where it is used', () => {
    for (const label of DESKTOP) for (const ch of label) assert.ok(GLYPHS.plain[ch], `no plain glyph for '${ch}' (${label})`)
    for (const ch of 'DUNGEON CRAWLER') assert.ok(GLYPHS.heavy[ch], `no heavy glyph for '${ch}'`)
  })
  it('measures letters plus one column between them', () => {
    assert.equal(measure('A'), 5)
    assert.equal(measure('Ai'), 5 + 1 + 1)
    assert.equal(measure('W', { face: 'heavy' }), 7)
    assert.equal(measure(''), 0)
  })
  it('puts ink where the glyph has it', () => {
    const { w, h, m } = maskOf('I')
    assert.equal(w, 3); assert.equal(h, FONT_H)
    assert.deepEqual([...m.slice(0, 3)], [1, 1, 1])        // the top bar
    assert.deepEqual([...m.slice(3, 6)], [0, 1, 0])        // the stem
  })
})

describe('the title scene layout', () => {
  it('scales by whole device pixels to fill the window, about 180 rows tall', () => {
    assert.deepEqual(sceneScale(1920, 1080), { S: 6, W: 320, H: 180 })
    assert.deepEqual(sceneScale(740, 360), { S: 2, W: 370, H: 180 })
    assert.deepEqual(sceneScale(1280, 720, 1.5), { S: 6, W: 320, H: 180 })   // a HiDPI laptop
    assert.equal(sceneScale(300, 150).S, 1)
    for (const [w, h] of [[1920, 1080], [1366, 768], [1024, 768], [3440, 1440], [844, 390]]) {
      const { S, H } = sceneScale(w, h)
      assert.ok(H >= SCENE_ROWS && H < SCENE_ROWS + SCENE_ROWS / S + 1, `${w}x${h}: ${H} rows at ${S}`)
    }
  })

  // Window sizes people play at: desktop 16:9 and 4:3, ultrawide, and phones in landscape.
  const SIZES = [[1920, 1080], [1600, 900], [1366, 768], [1280, 720], [1024, 768], [3440, 1440], [740, 360], [844, 390], [667, 375]]
  for (const [w, h] of SIZES) for (const [name, labels] of [['desktop', DESKTOP], ['web', WEB]]) {
    it(`${w}x${h} (${name}): the board and every plank sit inside the scene, one under another`, () => {
      const { W, H } = sceneScale(w, h)
      const L = layoutFor(W, H, labels)
      const inside = (x, y, bw, bh) => x >= 0 && y >= 0 && x + bw <= W && y + bh <= H
      assert.ok(inside(L.board.x, L.board.y, L.board.w, L.board.h), 'the title board leaves the scene')
      assert.equal(L.arms.length, labels.length)
      L.arms.forEach((a, i) => {
        assert.ok(inside(a.x, a.y, a.w, a.h), `plank ${labels[i]} leaves the scene`)
        assert.equal(a.dir, i % 2 === 0 ? 1 : -1, 'planks alternate right and left')
        assert.ok(a.y >= L.board.y + L.board.h, 'a plank overlaps the board')
        if (i) assert.ok(a.y >= L.arms[i - 1].y + ARM_H, 'two planks overlap')
      })
      assert.ok(L.base <= H, 'the post runs off the bottom')
    })
  }
  it('the three by the fire are there on ordinary screens, and clear of the planks', () => {
    for (const [w, h] of [[1920, 1080], [1366, 768], [740, 360], [844, 390]]) {
      const { W, H } = sceneScale(w, h)
      const L = layoutFor(W, H, DESKTOP)
      assert.ok(L.campers, `${w}x${h}: no campfire`)
      const leftmost = Math.min(...L.arms.map(a => a.x))
      assert.ok(L.fire.x + 30 < leftmost, `${w}x${h}: the fire sits under a plank`)
    }
  })
  it('a point finds the plank under it, and the fire finds none', () => {
    const L = layoutFor(320, 180, DESKTOP)
    L.arms.forEach((a, i) => assert.equal(armAt(L, a.x + a.w / 2, a.y + a.h / 2), i))
    assert.equal(armAt(L, L.fire.x, L.fire.y), -1)
    assert.equal(armAt(L, L.board.x + 5, L.board.y + 5), -1)
  })
})

describe('the title scene\'s pictures', () => {
  const makeCanvas = (width, height) => ({ width, height, getContext: () => ({ drawImage () {} }) })
  const fileImages = asked => () => {
    const img = {}
    Object.defineProperty(img, 'src', { set (v) { asked.push(v); queueMicrotask(() => img.onload()) } })
    return img
  }

  it('come from the tile sheet already loaded, and only a tile the sheet lacks is fetched', async () => {
    const [lacking, ...inSheet] = TITLE_TILES
    const sheet = { image: {}, size: 16, columns: 64, at: new Map(inSheet.map((n, i) => [n, i])), makeCanvas }
    const asked = [], tiles = {}
    await loadTitleTiles(tiles, fileImages(asked), sheet)
    assert.deepEqual(asked, [`./assets/tiles/${lacking}.png`])
    assert.deepEqual(Object.keys(tiles).sort(), [...TITLE_TILES].sort())
    assert.ok(inSheet.every(n => tiles[n].width === 16 && typeof tiles[n].getContext === 'function'), 'cut into canvases')
  })
})
