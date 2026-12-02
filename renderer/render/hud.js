import { resolveOffhand, offhandItem } from '../systems/inventory.js'
import { iconSrcFor } from './icons.js'
import { spellFor } from '../systems/spells.js'
import { isPoisoned } from '../systems/poison.js'
import { coinsOf, hasPurse } from '../systems/coin.js'
import { armorMax, armorNow } from '../systems/worn.js'
import { followerKeys } from '../systems/party.js'

function el(id) { return document.getElementById(id) }

// updateHUD runs every frame; setting innerHTML re-parses the markup and
// re-lays out the overlay even when nothing changed, so each slot remembers
// the markup it last wrote and only touches the DOM on a difference.
function setHTML(node, html) {
  if (node._hudHtml === html) return
  node._hudHtml = html
  node.innerHTML = html
}

// One pixel heart as inline SVG; state maps to which halves are filled.
const HEART_PATH = 'M1 1h2v1h1V1h2v3h-1v1h-1v1h-1V5H2V4H1z'   // 7x7 blocky heart
// A poisoned hero's hearts (systems/poison.js) are green.
function heart(state, poison = false, size = 14) {
  const red = poison ? '#84cc16' : '#ef4444'
  const fills = { full: [red, red], half: [red, '#3a3a44'], empty: ['#3a3a44', '#3a3a44'] }
  const [left, right] = fills[state]
  return `<svg class="heart" data-state="${state}"${poison ? ' data-poison="1"' : ''} viewBox="0 0 7 7" width="${size}" height="${size}">`
    + `<clipPath id="hl"><rect x="0" y="0" width="3.5" height="7"/></clipPath>`
    + `<path d="${HEART_PATH}" fill="${right}"/>`
    + `<path d="${HEART_PATH}" fill="${left}" clip-path="url(#hl)"/></svg>`
}

// Armor points (systems/worn.js), after the hearts: one grey shield for
// every two points, the odd one a half, and an empty one for points a blow
// has taken and time has not yet mended. Nothing for a hero with no armor.
const SHIELD_PATH = 'M1 1h5v3h-1v1h-1v1h-1V5H2V4H1z'   // 7x7 blocky shield
export function armorPips(max, now) {
  const lit = '#cbd5e1', dark = '#3a3a44'
  return Array.from({ length: Math.ceil(max / 2) }, (_, i) => {
    const pts = Math.max(0, Math.min(2, now - i * 2))
    const state = pts === 2 ? 'full' : pts === 1 ? 'half' : 'empty'
    return `<svg class="heart armor" data-armor="${state}" viewBox="0 0 7 7" width="14" height="14">`
      + `<clipPath id="al"><rect x="0" y="0" width="3.5" height="7"/></clipPath>`
      + `<path d="${SHIELD_PATH}" fill="${pts === 2 ? lit : dark}"/>`
      + `<path d="${SHIELD_PATH}" fill="${pts >= 1 ? lit : dark}" clip-path="url(#al)"/></svg>`
  }).join('')
}

// The followers' hearts, one row each under the driver's: a letter badge
// (a placeholder until the user sees it) and half-size hearts. Empty alone.
const BADGE = { melee: 'W', ranged: 'A', magic: 'M' }
export function partyRowHtml(state) {
  return followerKeys(state).map(k => {
    const m = state.party.members[k]
    const n = Math.ceil((m.maxHp ?? 10) / 2)
    const hearts = Array.from({ length: n }, (_, i) => {
      const h = Math.max(0, Math.min(2, m.hp - i * 2))
      return heart(h === 2 ? 'full' : h === 1 ? 'half' : 'empty', isPoisoned(m), 9)
    }).join('')
    return `<span class="hud-member${m.fainted ? ' fainted' : ''}" data-member="${k}"><b>${BADGE[k]}</b>${hearts}</span>`
  }).join('')
}

export function updateHUD(state) {
  const { player } = state
  if (!player) return
  const hearts = Math.ceil((player.maxHp ?? 10) / 2)
  setHTML(el('hud-hearts'), Array.from({ length: hearts }, (_, i) => {
    const hpForHeart = Math.max(0, Math.min(2, player.hp - i * 2))
    return heart(hpForHeart === 2 ? 'full' : hpForHeart === 1 ? 'half' : 'empty', isPoisoned(player))
  }).join('') + armorPips(armorMax(player), armorNow(player)))
  const partyEl = el('hud-party')
  // (no first write of '': a run with no party leaves the slot untouched)
  const row = partyRowHtml(state)
  if (partyEl && (row || partyEl._hudHtml)) setHTML(partyEl, row)
  // Offhand slot: what Q acts on in the active loadout. A consumable pointer
  // shows the kind and the sack count (dimmed at zero); an empty offhand shows
  // the dimmed potion silhouette so the slot never vanishes.
  const off = resolveOffhand(player)
  const offEl = el('hud-offhand')
  if (off?.kind === 'consumable') {
    const src = iconSrcFor({ kind: off.item })
    const cls = off.count > 0 ? 'hud-icon' : 'hud-icon hud-icon-empty'
    setHTML(offEl, (src ? `<img class="${cls}" src="${src}" alt="">` : (off.slot?.emoji ?? ''))
      + (off.count > 0 ? `<span class="hud-count">×${off.count}</span>` : ''))
    offEl.dataset.offhand = off.count > 0 ? 'consumable' : ''
  } else if (off) {
    // An item in the offhand: shield, wand or blade. No count. Dimmed when it
    // cannot act — a shield below its block cost or still dropped, a wand
    // below its tap cost. A blade is always ready.
    const src = iconSrcFor(offhandItem(off))
    const dim = off.kind === 'shield' ? ((player.stamina ?? 0) < off.blockCost || (player.shieldDropT ?? 0) > 0)
      : off.kind === 'wand' ? (player.stamina ?? 0) < spellFor(player, 'off').cost.tap
      : false
    setHTML(offEl, src ? `<img class="${dim ? 'hud-icon hud-icon-empty' : 'hud-icon'}" src="${src}" alt="${off.name ?? ''}">` : '')
    offEl.dataset.offhand = dim ? '' : off.kind
  } else {
    const emptySrc = iconSrcFor({ kind: 'potion' })
    setHTML(offEl, emptySrc ? `<img class="hud-icon hud-icon-empty" src="${emptySrc}" alt="">` : '')
    offEl.dataset.offhand = ''
  }
  // Tool slot: which hand it shows follows the stance, not what's merely
  // carried — magic stance shows the wand hand, ranged/melee show the bow
  // hand. Hidden when that hand is empty; dimmed by its own rule per hand
  // (wand: stamina below the spell's tap cost; bow: ammo pool at 0).
  const ammoEl = el('hud-ammo')
  if (player.attackMode === 'magic') {
    const wand = player.wand
    ammoEl.hidden = !wand
    if (wand) {
      const src = iconSrcFor({ kind: 'wand', payload: { weaponType: wand.weaponType } })
      const spell = spellFor(player)
      const dim = (player.stamina ?? 0) < spell.cost.tap
      const cls = dim ? 'hud-icon hud-icon-empty' : 'hud-icon'
      // No count badge for the wand — it draws on stamina, not a pool.
      setHTML(ammoEl, src ? `<img class="${cls}" src="${src}" alt="${wand.name ?? ''}">` : '🪄')
    } else {
      setHTML(ammoEl, '')
    }
    ammoEl.dataset.active = '1'
  } else {
    const ranged = player.ranged
    ammoEl.hidden = !ranged
    if (ranged) {
      const src = iconSrcFor({ kind: 'ranged', payload: { weaponType: ranged.weaponType } })
      // (the Blowpipe draws on no quiver: its darts cost breath, so no count and never "empty")
      const quiver = !!ranged.ammoKind
      const count = quiver ? player.ammo?.[ranged.ammoKind] ?? 0 : 1
      const cls = count > 0 ? 'hud-icon' : 'hud-icon hud-icon-empty'
      setHTML(ammoEl, (src ? `<img class="${cls}" src="${src}" alt="${ranged.name ?? ''}">` : '🏹')
        + (quiver ? `<span class="hud-count">×${count}</span>` : ''))
    } else {
      setHTML(ammoEl, '')
    }
    ammoEl.dataset.active = player.attackMode === 'ranged' ? '1' : ''
  }
  // The purse: the coin and how many, shown once the hero has met coin
  // (systems/coin.js): an empty purse still shows, a hero who never had one has none.
  const purseEl = el('hud-purse')
  if (purseEl) {
    purseEl.hidden = !hasPurse(player)
    // (a slot never written stays unwritten for a hero without one)
    if (hasPurse(player) || purseEl._hudHtml) setHTML(purseEl, hasPurse(player) ? `<img src="./assets/tiles/item_coin.png" alt="coin"><span>${coinsOf(player)}</span>` : '')
  }
  const staminaEl = el('hud-stamina')
  el('hud-stamina-fill').style.width =
    `${Math.round(100 * (player.stamina ?? 0) / (player.maxStamina ?? 100))}%`
  staminaEl.dataset.refused = (player.staminaRefusedT ?? 0) > 0 ? '1' : ''
}
