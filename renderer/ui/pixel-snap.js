// Text in the pixel face is sharp only where its glyphs start on a whole
// device pixel. Centring breaks that: a panel centred in a window an odd
// number of pixels wider than itself, or a word centred in a box, starts half
// a pixel off, and every edge of every letter comes out soft. This pass puts
// it back after a screen is drawn (menu.js, inventory-panel.js):
//
// 1. Each box (the caller's selector: panels, buttons, tiles, key caps),
//    outermost first, is moved onto whole device pixels, so its border is
//    sharp and what it holds starts square.
// 2. Each element that holds text is then measured where its text starts.
//    A box that owns text has its padding shifted (one side gains what the
//    other loses, so its size never changes); any other element is moved.
//
// A move is relative positioning (`left`/`top`): it is part of the layout,
// so the text paints where it measures. (A CSS `translate` measured right but
// painted the text off the grid on a real 1.25 display.) An element already
// placed absolutely or fixed is moved by `translate`, which it may still
// share. The pass changes only these and inline padding, and resets them
// before each run. Without a real layout (the node tests' DOM stub) it does nothing.
// A box that owns text should be a block, or a flex or grid item: an
// inline-block sits on its text's baseline, so moving the text inside it by
// padding moves the box instead.

// How far `v` CSS px must move to land on a whole device pixel.
export const snapDelta = (v, dpr = 1) => (Math.round(v * dpr) - v * dpr) / dpr

const EPS = 0.001
const roots = new Map()   // root → box selector, for the passes again after a resize or a font load

export function snapToPixels(root, boxes = '') {
  if (!root || typeof document === 'undefined' || typeof document.createRange !== 'function' || typeof root.getBoundingClientRect !== 'function') return
  roots.set(root, boxes)
  if (!root.isConnected || getComputedStyle(root).display === 'none') return
  const dpr = window.devicePixelRatio || 1
  const isBox = new Set(boxes ? root.querySelectorAll(boxes) : [])
  const textOf = new Map()   // element → its first text that is not blank
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  for (let n; (n = walker.nextNode());) {
    const el = n.parentElement
    if (el && n.textContent.trim() && !textOf.has(el)) textOf.set(el, n)
  }
  // page order, so a parent has moved before its children are measured
  const all = [...new Set([...isBox, ...textOf.keys()])]
    .sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))
  for (const el of all) {
    if (el.dataset.snapMove) { el.style.position = el.style.left = el.style.top = el.style.translate = ''; delete el.dataset.snapMove }
    if (el.dataset.snapPad) { el.style.padding = ''; delete el.dataset.snapPad }
  }
  const range = document.createRange()
  const move = (el, dx, dy) => {
    const pos = getComputedStyle(el).position
    if (pos === 'static' || pos === 'relative') {
      if (pos === 'static') el.style.position = 'relative'
      el.style.left = `${(parseFloat(el.style.left) || 0) + dx}px`
      el.style.top = `${(parseFloat(el.style.top) || 0) + dy}px`
    } else {
      const [tx, ty] = (el.style.translate || '0px 0px').split(' ').map(parseFloat)
      el.style.translate = `${(tx || 0) + dx}px ${(ty || 0) + dy}px`
    }
    el.dataset.snapMove = '1'
  }
  for (const el of all) {
    const cs = getComputedStyle(el)
    if (isBox.has(el)) {
      const r = el.getBoundingClientRect()
      const dx = snapDelta(r.left, dpr), dy = snapDelta(r.top, dpr)
      if ((r.width || r.height) && (Math.abs(dx) > EPS || Math.abs(dy) > EPS)) move(el, dx, dy)
    }
    const text = textOf.get(el)
    if (!text) continue
    range.selectNodeContents(text)
    const r = range.getClientRects()[0]
    if (!r) continue
    const dx = snapDelta(r.left, dpr), dy = snapDelta(r.top, dpr)
    if (Math.abs(dx) <= EPS && Math.abs(dy) <= EPS) continue
    if (isBox.has(el)) {
      // the box stays put and the same size: its text moves inside it
      const px = k => parseFloat(cs[k]) || 0
      el.style.paddingLeft = `${px('paddingLeft') + dx}px`
      el.style.paddingRight = `${Math.max(0, px('paddingRight') - dx)}px`
      el.style.paddingTop = `${px('paddingTop') + dy}px`
      el.style.paddingBottom = `${Math.max(0, px('paddingBottom') - dy)}px`
      el.dataset.snapPad = '1'
    } else move(el, dx, dy)
  }
}

// Again for every root still on the page: the window was resized (the sizes
// refit) or a face finished loading (the text moved).
export function resnapAll() {
  for (const [root, boxes] of roots) {
    if (!root.isConnected) roots.delete(root)
    else snapToPixels(root, boxes)
  }
}
