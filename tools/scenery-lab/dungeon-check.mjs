// A live check of what the kinds of dungeon hold and do, in the running web
// build: Dungeon Rush at each depth (?depth=N), the hero set down
// by one of each thing, a screenshot, and what happened to him there.
//
//   PORT=5196 node tools/web-server.mjs &        (stop it by its own PID)
//   node tools/scenery-lab/dungeon-check.mjs http://localhost:5196 <outDir> [--depths 1,2,5] [--look today]
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright-core'

const args = process.argv.slice(2)
const flag = (name, dflt) => { const i = args.indexOf(name); if (i < 0) return dflt; const v = args[i + 1]; args.splice(i, 2); return v }
const depths = flag('--depths', '1,2,3,4,5').split(',').map(Number)
const look = flag('--look', '')
const [base, outDir] = args
if (!base || !outDir) { console.error('usage: dungeon-check.mjs <http://host:port> <outDir> [--depths 1,2] [--look name]'); process.exit(1) }
fs.mkdirSync(outDir, { recursive: true })

const browser = await chromium.launch()
let errors = 0
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  page.on('pageerror', e => { errors++; console.error('page error:', e.message) })
  for (const depth of depths) {
    await page.goto(`${base}/?dcdebug&depth=${depth}${look ? `&look=${look}` : ''}`)
    await page.waitForTimeout(3500)
    const info = await page.evaluate(() => {
      const s = window.__dc.state, n = {}
      for (const e of s.entities) { const k = e.type === 'monster' ? `monster:${e.variant}` : e.type === 'chest' && e.mimic ? 'mimic' : e.type; n[k] = (n[k] ?? 0) + 1 }
      return { level: s.level, kind: s.theme?.kind, bg: s.theme?.bgColor, size: `${s.map[0].length}x${s.map.length}`, party: Object.keys(s.party?.members ?? {}).length, n }
    })
    console.log(`depth ${depth}:`, JSON.stringify(info))
    // set the party down beside the first of a kind of thing, look, then step onto it
    const visit = async (type, pick = 'e => true', onto = true, linger = 2600) => {
      const at = await page.evaluate(([type, pick, onto]) => {
        const s = window.__dc.state, S = 32, ok = eval(pick)
        const e = s.entities.find(e => (type === 'mimic' ? e.type === 'chest' && e.mimic : e.type === type) && ok(e))
        if (!e) return null
        const free = (x, y) => { const c = s.map[y]?.[x]; return !!c && c.tile !== 0 && c.tile !== 8 }
        const side = [[0, 1], [1, 0], [-1, 0], [0, -1], [0, 2], [2, 0], [-2, 0]].map(([dx, dy]) => ({ x: e.x + dx, y: e.y + dy })).find(p => free(p.x, p.y) && !s.entities.some(o => o.x === p.x && o.y === p.y))
        const to = onto ? { x: e.x, y: e.y } : side ?? { x: e.x, y: e.y }
        const bodies = s.party ? Object.values(s.party.members) : [s.player]
        for (const b of bodies) { b.x = (b === s.player ? to : side ?? to).x; b.y = (b === s.player ? to : side ?? to).y; b.px = (b.x + 0.5) * S; b.py = (b.y + 0.5) * S }
        return { x: e.x, y: e.y, hp: s.player.hp }
      }, [type, pick, onto])
      if (!at) { console.log(`  ${type}: none on this level`); return }
      await page.waitForTimeout(linger)
      await page.screenshot({ path: path.join(outDir, `d${depth}-${type}.png`) })
      const after = await page.evaluate(([type, at]) => {
        const s = window.__dc.state
        const e = s.entities.find(e => e.x === at.x && e.y === at.y && (e.type === type || (type === 'mimic' && e.type === 'monster')))
        return { hp: s.player.hp, thing: e ? { frame: e.frame, state: e.state, opened: e.opened, holds: e.holds, broken: e.broken, t: e.t, variant: e.variant } : null, glow: s.glowT, monsters: s.entities.filter(e => e.type === 'monster').length, floating: s.entities.filter(e => e.type === 'floating_item').length }
      }, [type, at])
      console.log(`  ${type} at ${at.x},${at.y}: hp ${at.hp} -> ${after.hp}`, JSON.stringify(after))
    }
    if (info.kind === 'keep') { await visit('spikes'); await visit('mimic', 'e => true', true, 900) }
    if (info.kind === 'crypt') { await visit('tomb', "e => e.holds === 'loot'", false, 600); await visit('tomb', "e => e.holds === 'loot'"); await visit('tomb', "e => e.holds === 'dead' && !e.opened", true, 900) }
    if (info.kind === 'cavern') { await visit('rockfall', 'e => true', true, 1500); await visit('crystal', 'e => !e.broken', false, 500); await visit('crystal', 'e => !e.broken') }
    await page.screenshot({ path: path.join(outDir, `d${depth}-end.png`) })
  }
} finally {
  await browser.close()
}
console.log(errors ? `${errors} page errors` : 'no page errors')
process.exit(errors ? 1 : 0)
