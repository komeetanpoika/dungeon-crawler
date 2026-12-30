// What a sheet of pictures is read back from, for Node: a canvas that holds the
// one picture drawn on it at its corner (as readPng gives it: width, height,
// pixels) and gives its dots. `off`: how far every dot that comes back is from what
// was drawn, as in a browser that will not tell.
export const paperOf = ({ off = 0 } = {}) => (width, height) => {
  let data = new Uint8ClampedArray(width * height * 4)
  const ctx = {
    imageSmoothingEnabled: true,
    drawImage(img, x = 0, y = 0) { if (x || y || img.width !== width || img.height !== height) throw new Error('one picture, at the corner'); data = Uint8ClampedArray.from(img.pixels) },
    getImageData(x, y, w, h) {
      const out = new Uint8ClampedArray(w * h * 4)
      for (let j = 0; j < h; j++) out.set(data.subarray(((y + j) * width + x) * 4, ((y + j) * width + x + w) * 4), j * w * 4)
      if (off) for (let i = 0; i < out.length; i += 4) out[i] += off
      return { width: w, height: h, data: out }
    },
    putImageData(img, x, y) { for (let j = 0; j < img.height; j++) data.set(img.data.subarray(j * img.width * 4, (j + 1) * img.width * 4), ((y + j) * width + x) * 4) },
  }
  return { width, height, getContext: () => ctx }
}
