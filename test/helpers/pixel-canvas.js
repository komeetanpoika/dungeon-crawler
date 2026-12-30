// A canvas of real pixels for Node: as much of a 2D context as the pictures are
// made and drawn with (scenery/pictures.js, scenery/draw.js, render/tones.js):
// drawImage in its three forms, never smoothed, under a translate and a scale;
// whole pixels, a pixel either there or not. `pixels` rows of [r, g, b, a].
// (Under a globalAlpha, and of a colour or a picture that is see-through itself, they mix with what is there.)
const colourOf = s => { const m = /^rgba?\(([^)]*)\)$/.exec(s); if (m) { const [r, g, b, a = 1] = m[1].split(',').map(Number); return [r, g, b, a] } const h = s.length === 4 ? [...s.slice(1)].map(c => c + c).join('') : s.slice(1); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)).concat(1) }
export function pixelCanvas(width = 0, height = 0) {
  let w = width, h = height, data = new Uint8ClampedArray(w * h * 4)
  let at = [1, 0, 1, 0]   // x scaled and moved, y scaled and moved
  const again = () => { data = new Uint8ClampedArray(w * h * 4); at = [1, 0, 1, 0] }
  const canvas = {
    get width() { return w }, set width(v) { w = v; again() },
    get height() { return h }, set height(v) { h = v; again() },
    get data() { return data },
    pixel: (x, y) => [...data.subarray((y * w + x) * 4, (y * w + x) * 4 + 4)],
    getContext: () => ctx,
  }
  const mix = (j, from, i, a) => { for (let k = 0; k < 3; k++) data[j + k] = from[i + k] * a + data[j + k] * (1 - a); data[j + 3] = Math.max(data[j + 3], 255 * a) }
  const kept = [], ctx = {
    canvas, imageSmoothingEnabled: false, globalAlpha: 1, fillStyle: '#000',
    clearRect(x, y, rw, rh) { for (let v = Math.max(0, y); v < Math.min(h, y + rh); v++) data.fill(0, (v * w + Math.max(0, x)) * 4, (v * w + Math.min(w, x + rw)) * 4) },
    fillRect(x, y, rw, rh) {
      const [r, g, b, a] = colourOf(ctx.fillStyle), much = a * ctx.globalAlpha
      for (let v = Math.max(0, y); v < Math.min(h, y + rh); v++) for (let u = Math.max(0, x); u < Math.min(w, x + rw); u++) mix((v * w + u) * 4, [r, g, b, 255], 0, much)
    },
    save() { kept.push(at) }, restore() { at = kept.pop() ?? at },
    translate(x, y) { at = [at[0], at[1] + at[0] * x, at[2], at[3] + at[2] * y] },
    scale(x, y) { at = [at[0] * x, at[1], at[2] * y, at[3]] },
    drawImage(img, ...a) {
      const [sx, sy, sw, sh, dx, dy, dw, dh] = a.length === 8 ? a : [0, 0, img.width, img.height, a[0], a[1], a[2] ?? img.width, a[3] ?? img.height]
      const u0 = at[0] * dx + at[1], u1 = at[0] * (dx + dw) + at[1], v0 = at[2] * dy + at[3], v1 = at[2] * (dy + dh) + at[3]
      for (let y = Math.max(0, Math.min(v0, v1)); y < Math.min(h, Math.max(v0, v1)); y++) for (let x = Math.max(0, Math.min(u0, u1)); x < Math.min(w, Math.max(u0, u1)); x++) {
        const px = sx + Math.floor((x + 0.5 - u0) / (u1 - u0) * sw), py = sy + Math.floor((y + 0.5 - v0) / (v1 - v0) * sh)
        const i = (py * img.width + px) * 4, j = (y * w + x) * 4
        const much = img.data[i + 3] / 255 * ctx.globalAlpha
        if (!much) continue
        if (much < 1) mix(j, img.data, i, much)
        else for (let k = 0; k < 4; k++) data[j + k] = img.data[i + k]
      }
    },
    getImageData: (x0, y0, iw, ih) => {
      const out = new Uint8ClampedArray(iw * ih * 4)
      for (let y = 0; y < ih; y++) for (let x = 0; x < iw; x++) for (let k = 0; k < 4; k++) out[(y * iw + x) * 4 + k] = data[((y0 + y) * w + x0 + x) * 4 + k] ?? 0
      return { width: iw, height: ih, data: out }
    },
    createImageData: (iw, ih) => ({ width: iw, height: ih, data: new Uint8ClampedArray(iw * ih * 4) }),
    putImageData(img, x0, y0, bx = 0, by = 0, bw = img.width, bh = img.height) { for (let y = by; y < by + bh; y++) for (let x = bx; x < bx + bw; x++) for (let k = 0; k < 4; k++) data[((y0 + y) * w + x0 + x) * 4 + k] = img.data[(y * img.width + x) * 4 + k] },
  }
  return canvas
}
