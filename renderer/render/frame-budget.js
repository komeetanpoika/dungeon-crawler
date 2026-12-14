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

// A 90, 120 or 144 Hz phone runs requestAnimationFrame at its refresh, and
// the game updated and drew every one: twice the work of 60 Hz on a 120 Hz
// screen, for motion the art (stepped walk cycles) does not show. The pacer
// measures the vsync from the gaps between frames (a low percentile of the
// last 30: the drawn frames that ran long do not count as the vsync) and
// draws once in `stride` vsyncs, stride being the screen's rate over 60
// rounded down (from x.75 up): 60-100 Hz every frame, 120 and 144 every
// second, 240 every fourth. It goes by the time since the last frame drawn,
// not a count, so a frame drawn late (one that took two vsyncs) is not
// followed by a skipped one: a device already at 60 stays at 60.
const TARGET_HZ = 60
const GAPS = 30
const MEASURED = 10

export function makePacer() {
  const gaps = []
  let last = null, lastDraw = -Infinity, vsync = 1000 / TARGET_HZ, stride = 1
  return {
    due(t) {
      if (last !== null) {
        const g = t - last
        // (a gap under 2 ms is a catch-up frame, over 50 a pause or a hitch: neither is the vsync)
        if (g > 2 && g < 50) { gaps.push(g); if (gaps.length > GAPS) gaps.shift() }
      }
      last = t
      if (gaps.length >= MEASURED) {
        const sorted = [...gaps].sort((a, b) => a - b)
        vsync = sorted[Math.floor(sorted.length * 0.2)]
        stride = Math.max(1, Math.floor(1000 / vsync / TARGET_HZ + 0.25))
      }
      if (stride > 1 && t - lastDraw < (stride - 0.5) * vsync) return false
      lastDraw = t
      return true
    },
    get stride() { return stride },
  }
}
