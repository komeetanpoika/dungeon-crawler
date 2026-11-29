// Keeps the game view the size of its canvas's box on the page.
//
// Two signals. A ResizeObserver on the canvas reports the box itself, after
// layout, whatever changed it: a rotation, fullscreen, a browser bar sliding
// away. The window's `resize` stays as the signal for where there is no
// ResizeObserver, and for a change of device pixel ratio that comes with a
// resize. renderer.fit() does nothing when the view already fits, so both
// firing for one change cost one resize and one repaint.
//
// Call it as soon as the renderer exists: a change nobody was listening for
// leaves the view stretched until the next one.
export function watchViewSize(renderer, repaint, win = window) {
  const fit = () => { if (renderer.fit()) repaint() }
  win.addEventListener('resize', fit)
  if (typeof win.ResizeObserver === 'function') new win.ResizeObserver(fit).observe(renderer.canvas)
}
