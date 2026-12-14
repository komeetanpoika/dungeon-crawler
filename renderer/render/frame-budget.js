// How much the game draws: how many pixels a frame, and how many frames.
//
// A phone's screen has 2.5 to 3.5 device pixels to a CSS pixel, and drawing
// the canvas at that ratio made its frame 2.6 million pixels at 915 × 412:
// measured in phone-sized Chromium, the cost of turning the canvas into a
// picture grew with its pixels (16 fps at 2.625, 30 at 1.5, 42 at 1 on a CPU
// slowed four times). The art is 16 px tiles on 32 CSS px, two CSS px to an
// art pixel, so 1.5 device pixels a CSS px still shows every art pixel; the
// canvas is upscaled to the screen with `image-rendering: pixelated`.
// `?dpr=<n>` sets another cap, to compare on a device.
export const MAX_BACKING_RATIO = 1.5

export function backingRatio(dpr, cap = MAX_BACKING_RATIO) {
  const d = dpr > 0 ? dpr : 1
  return Math.min(d, cap)
}

export function ratioCapOf(search) {
  const v = Number(new URLSearchParams(search).get('dpr'))
  return v >= 0.5 && v <= 4 ? v : MAX_BACKING_RATIO
}

// At most about 60 frames a second. A 90, 120 or 144 Hz phone runs
// requestAnimationFrame at its refresh, and the game updated and drew every
// one: twice the work of 60 Hz on a 120 Hz screen, for motion this game does
// not need (the user's call, 2026-12-14: "just 60fps" is fine).
//
// A frame is drawn when the clock reaches the time the next one is due, less
// SLACK for the jitter of a 60 Hz screen; the next is then due a 60th of a
// second later. Due times step by a 60th from each other, not from the frame
// drawn, so a 75, 90 or 144 Hz screen still gets 60 (some frames shown for
// one refresh, some for two). A frame drawn early pulls the next due time
// in by up to DRIFT, so a screen a touch faster than 60 Hz (60.02, 60.5)
// never drifts into skipping a frame; that lets a fast screen run up to
// 1000 / (PERIOD - DRIFT), about 61 a second. After a pause or a slow frame
// the due time starts again from now, with no catching up.
const PERIOD = 1000 / 60
const SLACK = 3
const DRIFT = 0.3

export function makePacer() {
  let next = -Infinity
  return {
    due(t) {
      if (t < next - SLACK) return false
      next += PERIOD - Math.min(DRIFT, Math.max(0, next - t))
      if (next < t) next = t + PERIOD
      return true
    },
  }
}

// The camera's grid. Every layer places what is on the cell grid (the ground's
// chunks, the walked-under tops, the fog's runs, the scenery's covers) at
// Math.round(x - camX) CSS px. At 1.5 device px a CSS px an odd CSS px is
// half-way into a device pixel, and a GPU canvas (every phone) blends the
// edge of a chunk drawn there with the black under it: a darker line every
// 16 cells, flickering as the camera crosses odd and even pixels (seen on the
// user's phone 2026-12-14; the software canvas here does not show it). With
// the camera on a grid of 2 CSS px (one art pixel) all of it lands on whole
// device pixels together. Whole ratios need no grid; at one like 1.25 the
// grid would be 4 CSS px, steps coarse enough to show, so none is used.
export function cameraGrid(ratio) {
  if (Number.isInteger(ratio)) return 0
  return Number.isInteger(ratio * 2) ? 2 : 0
}

export const snapCamera = (v, grid) => grid ? Math.round(v / grid) * grid : v
