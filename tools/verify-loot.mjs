// Boots the game, starts the Wilds, and reports what the surface chests hold
// against what the player can actually use.
// Usage: DISPLAY=:0 node tools/verify-loot.mjs [runs]   (≈19 s per run)
//
// Requires --dcdebug so game.js wires up window.__dc = { get state() {...} }
// (see renderer/game.js, main.cjs) — inert in a normal `npm start` launch.
//
// The surface rebuilds on every launch, so its chests re-roll each time; a few
// runs is enough to see the shape of the table. Each launch uses a throwaway
// profile, removed afterwards, so no real save is touched.
import { _electron as electron } from 'playwright-core'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'

// The tier-1 pools (systems/loot.js) — everything a first-map chest may hold.
// The hatchet joins them because the chest beside the spawn carries fixed
// contents (openmap.js `starter`) and never rolls the table at all; no loot
// pool holds one, so seeing it here always means that chest.
const TIER_1 = new Set(['dagger', 'sword', 'spear', 'sling', 'shortbow', 'sparkwand', 'hatchet', 'buckler', 'cap'])

const runs = Number(process.argv[2] ?? 1)
let chests = 0, unusable = 0, offTier = 0

for (let run = 0; run < runs; run++) {
  // a throwaway profile, so a run never touches the real saves
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'dc-verify-loot-'))
  const app = await electron.launch({
    args: ['--no-sandbox', `--user-data-dir=${profile}`, '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '.', '--dcdebug'],
    env: { ...process.env, DISPLAY: ':0' }, timeout: 45_000 })
  try {
    const page = await app.firstWindow()
    page.on('pageerror', e => console.log('PAGEERROR', e.message))
    await page.waitForFunction(() => window.__dc?.state || document.querySelector('canvas'))
    // the Wilds have no entry on the title: their cheat is typed on it
    await page.waitForTimeout(500)
    await page.keyboard.type('wilds', { delay: 60 })
    // the Wilds takes about 8 s to start: wait for the state, up to 20 s
    await page.waitForFunction(() => window.__dc?.state?.player, null, { timeout: 20_000 }).catch(() => {})

    const snap = await page.evaluate(() => {
      const s = window.__dc?.state
      if (!s) return null
      const p = s.player
      const bows = [p.ranged, ...p.inventory.filter(i => i.kind === 'ranged').map(i => i.payload)]
      return {
        level: s.level,
        joined: p.joinedClasses ?? ['melee'],
        talents: p.talents ?? [],
        ammoKinds: bows.filter(Boolean).map(b => b.ammoKind),
        chests: s.entities.filter(e => e.type === 'chest').map(e => e.contents),
      }
    })
    if (!snap) throw new Error('no game state — did the run start?')
    if (run === 0) console.log(`depth ${snap.level}  party [${snap.joined.join(', ')}]  talents [${snap.talents.join(', ') || 'none'}]  bows for [${snap.ammoKinds.join(', ') || 'none'}]\n`)

    const has = k => k === 'heavy_steel' ? snap.talents.includes(k) : snap.joined.includes(k)
    for (const c of snap.chests) {
      chests++
      const name = c.weaponType ?? c.ammoKind ?? c.gearType ?? c.garbType ?? c.type
      // Same gates as canEquip, restated here so the tool stays standalone.
      const dead =
        (c.type === 'ranged' && !has('ranged')) ||
        (c.type === 'wand' && !has('magic')) ||
        (c.heavy && !has('heavy_steel')) ||
        (c.type === 'ammo' && !snap.ammoKinds.includes(c.ammoKind))
      const stray = ((c.weaponType ?? c.gearType) && !TIER_1.has(c.weaponType ?? c.gearType))
      if (dead) unusable++
      if (stray) offTier++
      console.log(`  ${c.type.padEnd(7)} ${String(name).padEnd(12)} ${dead ? 'UNUSABLE' : 'usable'}${stray ? '  ← ABOVE TIER 1' : ''}`)
    }
  } finally {
    await app.close()
    fs.rmSync(profile, { recursive: true, force: true })
  }
}

console.log(`\n${chests} chests: ${unusable} unusable (${(100 * unusable / chests).toFixed(0)}%), ${offTier} above tier 1`)
if (offTier > 0) throw new Error(`${offTier} chest(s) held gear from above the map's loot tier`)
