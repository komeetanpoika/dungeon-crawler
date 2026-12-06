// Where a technique's time goes: the JS of its pass against the whole frame.
import { chromium } from 'playwright-core'
const browser = await chromium.launch({ args: ['--disable-gpu'] })
const page = await browser.newPage({ viewport: { width: 1920, height: 1500 } })
for (const sc of ['dungeon', 'wilds']) {
  await page.goto(`http://127.0.0.1:${process.env.PORT ?? 5197}/?scene=${sc}`)
  await page.waitForSelector('body[data-ready]', { timeout: 60_000 })
  const res = await page.evaluate(async () => {
    const { panels, sim, opts } = window.lab, scene = window.lab.scene
    opts.speed = 0
    const mod = await import('/lab/sim.js')
    const out = {}
    // a wide view like the game's, on each panel in turn
    for (const p of panels) {
      if (p.tech.id === 'gl') continue
      p.box.style.cssText = 'position:fixed;left:0;top:0;width:1024px;height:704px;z-index:9;aspect-ratio:auto'
      p.r.resize()
      const S = 32
      const run = (lightsFn, withPass) => {
        mod.resetSim(sim, scene)
        let js = 0
        const blockers = mod.blockersOf(scene)
        const t0 = performance.now()
        for (let f = 0; f < 150; f++) {
          mod.step(sim, scene, 1 / 60, { auto: true })
          const lights = lightsFn()
          p.r.camX = Math.round(scene.cam.x * S - p.r.viewW / 2); p.r.camY = Math.round(scene.cam.y * S - p.r.viewH / 2)
          const id = p.tech.id
          const dark = id === 'off' ? (scene.night ? scene.night.dark : 0) : opts.dark
          scene.state.weather = (id === 'off' || id === 'stamp') && dark > 0 ? { look: { dark, ambient: scene.ambient, fog: 0, t: sim.t,
            lights: (id === 'off' ? lights.filter(l => l.kind === 'campfire') : withPass ? lights : []).map(l => ({ px: Math.round(l.x), py: Math.round(l.y), r: l.r / S * 1.1, strength: Math.min(1, l.a), glow: id === 'off' ? undefined : 0 })), storm: null, heat: 0 }, fog: null } : null
          p.r.render(scene.state)
          if (p.impl) {
            const a = performance.now()
            p.impl.apply({ ctx: p.r.ctx, W: p.r.viewW, H: p.r.viewH, camX: p.r.camX, camY: p.r.camY, lights: withPass ? lights : [], blockers, scene, style: opts.style,
              mul: scene.ambient.map(c => 1 + (c / 255 - 1) * opts.dark), t: sim.t })
            js += performance.now() - a
          }
          p.r.ctx.getImageData(0, 0, 1, 1)
        }
        return [((performance.now() - t0) / 150).toFixed(2), (js / 150).toFixed(2)]
      }
      run(() => mod.lightsOf(sim, scene, {}), true)
      out[p.tech.id] = { darkOnly: run(() => mod.lightsOf(sim, scene, {}), false), shot: run(() => mod.lightsOf(sim, scene, {}), true) }
      p.box.style.cssText = ''
    }
    return out
  })
  console.log(sc, JSON.stringify(res))
}
await browser.close()
