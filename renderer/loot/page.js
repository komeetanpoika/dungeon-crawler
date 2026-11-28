// The loot page's drawing (renderer/loot.html). It knows nothing of the
// game: it is handed one snapshot (loot/data.js buildSnapshot) and draws it,
// so the same file serves the live page, which builds the snapshot from the
// game's tables as it loads, and a single-file copy with the snapshot baked
// in (tools/loot-page/snapshot.mjs). No imports.
//
//   mount(root, snap, { icon })   `icon(name)` gives the URL of a tile's picture

const h = (tag, attrs = {}, ...kids) => {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue
    if (k === 'class') el.className = v
    else if (k === 'text') el.textContent = v
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v)
    else el.setAttribute(k, v === true ? '' : v)
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid)
  return el
}

// 12.5 %, 0.84 %: three figures at most, and never "0.0 %" for something that can happen
export const pct = c => c <= 0 ? '–' : c >= 0.00995 ? `${(c * 100).toFixed(1)} %` : `${(c * 100).toFixed(2)} %`
export const oneIn = c => c <= 0 ? '' : c >= 0.5 ? 'more than every second chest' : `1 chest in ${Math.round(1 / c)}`

const BAND = {
  potion: ['Potions', '#e43b44'], melee: ['Blades', '#c0cbdc'], shield: ['Shields', '#8b9bb4'], ranged: ['Bows', '#63c74d'],
  wand: ['Wands', '#4d9be6'], ammo: ['Ammunition', '#f2c14e'], armor: ['Armor', '#bd6c4a'], head: ['Headwear', '#e19a65'],
  boots: ['Boots', '#b86f50'], ring: ['Rings', '#feae34'],
}
const SLOTS = [['all', 'All'], ['weapon', 'Blades'], ['shield', 'Shields'], ['ranged', 'Bows'], ['wand', 'Wands'], ['head', 'Headwear'],
  ['armor', 'Armor'], ['boots', 'Boots'], ['ring', 'Rings'], ['outfit', 'Outfits']]
const STACK_NAMES = { cooked_meat: 'Cooked Meat', mushroom: 'Mushroom', lumber: 'Lumber', meat: 'Meat' }

export function mount(root, snap, { icon }) {
  const img = (name, size = 32) => name
    ? h('img', { class: 'px', src: icon(name), alt: '', width: size, height: size, loading: 'lazy' })
    : h('span', { class: 'px none', style: `width:${size}px;height:${size}px` })
  const caseKey = (tier, outfits, ammo) =>
    `${tier}|${snap.outfits.map(o => (outfits.has(o.key) ? 1 : 0)).join('')}|${snap.ammo.map(a => (ammo.has(a.key) ? 1 : 0)).join('')}`

  // ---- what is in a chest --------------------------------------------------------
  const state = { tier: 1, outfits: new Set(), ammo: new Set() }
  const bar = h('div', { class: 'bar', role: 'img' })
  const table = h('div', { class: 'bands' })
  const tierNote = h('p', { class: 'note' })
  const tierBtns = snap.tiers.map(t => h('button', { type: 'button', class: 'seg', 'aria-pressed': 'false', onclick: () => { state.tier = t.tier; draw() } },
    h('b', { text: `Tier ${t.tier}` }), h('span', { text: t.name })))
  const tick = (set, key, label, id) => {
    const box = h('input', { type: 'checkbox', id, onchange: e => { e.target.checked ? set.add(key) : set.delete(key); draw() } })
    return h('label', { class: 'tick', for: id }, box, h('span', { text: label }))
  }
  function draw() {
    tierBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(snap.tiers[i].tier === state.tier)))
    const t = snap.tiers.find(x => x.tier === state.tier)
    tierNote.textContent = `${t.where} ${t.rush}`
    const bands = snap.cases[caseKey(state.tier, state.outfits, state.ammo)]
    bar.replaceChildren(...bands.map(b => h('div', { style: `flex:${b.s};background:${BAND[b.n][1]}`, title: `${BAND[b.n][0]} ${pct(b.s)}` })))
    bar.setAttribute('aria-label', bands.map(b => `${BAND[b.n][0]} ${pct(b.s)}`).join(', '))
    table.replaceChildren(...bands.map(b => h('div', { class: 'band' },
      h('div', { class: 'band-head' },
        h('i', { style: `background:${BAND[b.n][1]}` }), h('b', { text: BAND[b.n][0] }), h('span', { class: 'num', text: pct(b.s) }),
        b.t ? h('em', { text: 'You cannot use these yet, so a chest only hints at them: a fifth of the usual share, the plainest of the kind.' }) : null),
      h('ul', { class: 'things' }, b.i.map(([id, c]) => {
        const thing = snap.things[id]
        return h('li', {}, img(thing.icon), h('span', { class: 'name', text: thing.name }),
          h('span', { class: 'num', text: pct(c) }), h('span', { class: 'dim odds', text: oneIn(c) }))
      })))))
  }
  const chest = h('section', { id: 'chest' },
    h('h2', { text: 'What is in a chest' }),
    h('p', { class: 'lede', text: 'A chest rolls once. Where it stands picks the tier; what you wear decides which kinds it bothers to offer. Set both and read the exact odds.' }),
    h('div', { class: 'controls' },
      h('div', { class: 'segs', role: 'group', 'aria-label': 'Where the chest stands' }, tierBtns),
      h('fieldset', {}, h('legend', { text: 'You wear' }), snap.outfits.map(o => tick(state.outfits, o.key, o.name, `lt-o-${o.key}`))),
      h('fieldset', {}, h('legend', { text: 'You carry' }), snap.ammo.map(a => tick(state.ammo, a.key, `a ${a.carry} (${a.name.toLowerCase()})`, `lt-a-${a.key}`)))),
    tierNote, bar, table,
    h('p', { class: 'note', text: 'Ammunition is only offered for bows you carry, in the hand or in the bag. The three outfits, the Elk-hide Boots and the quest weapons never roll: they come from the world (below).' }))

  // ---- where to find a piece ---------------------------------------------------------
  const find = { slot: 'all', q: '' }
  const list = h('ul', { class: 'pieces' })
  const count = h('p', { class: 'note', 'aria-live': 'polite' })
  const chips = SLOTS.map(([key, label]) => h('button', { type: 'button', class: 'chip', 'aria-pressed': 'false', onclick: () => { find.slot = key; drawFind() } }, label))
  function drawFind() {
    chips.forEach((c, i) => c.setAttribute('aria-pressed', String(SLOTS[i][0] === find.slot)))
    const q = find.q.trim().toLowerCase()
    const rows = snap.gear.filter(g => (find.slot === 'all' || g.kind === find.slot)
      && (!q || `${g.name} ${g.line ?? ''} ${g.slot}`.toLowerCase().includes(q)))
    count.textContent = rows.length ? `${rows.length} of ${snap.gear.length} pieces` : 'Nothing by that name. Try a shorter word.'
    list.replaceChildren(...rows.map(g => h('li', { class: 'piece' },
      h('div', { class: 'tile' }, img(g.icon, 40)),
      h('div', { class: 'what' },
        h('h3', {}, g.name, h('small', { text: g.slot })),
        g.line ? h('p', { text: g.line }) : null,
        g.numbers.length ? h('p', { class: 'dim', text: g.numbers.join(' · ') }) : null),
      h('div', { class: 'from' },
        g.tiers.some(c => c > 0)
          ? h('div', { class: 'tiers', title: 'The chance in one chest at tiers 1 to 4' }, g.tiers.map((c, i) => h('span', { class: c > 0 ? 'num' : 'num off' }, h('small', { text: `T${i + 1}` }), pct(c))))
          : null,
        g.sold.length ? h('p', { class: 'coin' }, g.sold.map(s => `${s.by.replace(/^The /, 'the ')} ${s.price}`).join(' · ')) : null,
        g.world ? h('p', { class: 'world', text: g.world }) : null,
        !g.tiers.some(c => c > 0) && !g.sold.length && !g.world ? h('p', { class: 'dim', text: 'Not found in the world.' }) : null))))
  }
  const finder = h('section', { id: 'find' },
    h('h2', { text: 'Where to find a piece' }),
    h('p', { class: 'lede', text: 'Every piece of gear, with its chance in one chest at each tier (for a hero who can use everything and carries every bow), who sells it and for how much, or where in the world it waits.' }),
    h('div', { class: 'controls' },
      h('div', { class: 'chips', role: 'group', 'aria-label': 'Slot' }, chips),
      h('label', { class: 'search', for: 'lt-q' }, h('span', { text: 'Find' }),
        h('input', { type: 'search', id: 'lt-q', placeholder: 'a name, or what it does', oninput: e => { find.q = e.target.value; drawFind() } }))),
    count, list)

  // ---- what enemies leave -----------------------------------------------------------
  const enemies = h('section', { id: 'enemies' },
    h('h2', { text: 'What enemies leave' }),
    h('p', { class: 'lede', text: `Out in the Wilds the settled and the tribal carry coin. A purse falls when its owner does; the Miser's Ring makes it half again as heavy.` }),
    h('div', { class: 'scroll' }, h('table', {},
      h('thead', {}, h('tr', {}, h('th', { text: 'Who' }), h('th', { class: 'num', text: 'Coins' }), h('th', { class: 'num', text: 'How often' }))),
      h('tbody', {}, snap.purses.map(p => h('tr', {}, h('td', { text: p.name }), h('td', { class: 'num', text: p.least === p.most ? `${p.least}` : `${p.least} to ${p.most}` }),
        h('td', { class: 'num', text: p.odds >= 1 ? 'always' : pct(p.odds) })))))),
    snap.coinNotes.length ? h('ul', { class: 'facts' }, snap.coinNotes.map(n => h('li', { text: n }))) : null,
    h('h3', { class: 'sub', text: 'Meat' }),
    h('p', { class: 'note', text: 'An animal may leave one piece of raw Meat (heals 1; cooked on a campfire, 4).' }),
    h('div', { class: 'scroll' }, h('table', {},
      h('thead', {}, h('tr', {}, h('th', { text: 'Animal' }), h('th', { class: 'num', text: 'Leaves meat' }), h('th', { text: '' }))),
      h('tbody', {}, snap.meat.map(m => h('tr', {}, h('td', { text: m.name }), h('td', { class: 'num', text: m.odds >= 1 ? 'always' : pct(m.odds) }),
        h('td', { class: 'dim', text: m.note ?? '' })))))),
    h('h3', { class: 'sub', text: 'Bosses, tales and places' }),
    h('ul', { class: 'facts' }, snap.leavings.map(l => h('li', {}, h('b', { text: l.who }), ' ', l.what))))

  // ---- shops -------------------------------------------------------------------------
  const shops = h('section', { id: 'shops' },
    h('h2', { text: 'Shops' }),
    h('p', { class: 'lede', text: `A vendor asks ${snap.markup} times what a thing is worth. Selling out of the bag, a smith pays its worth in full and everyone else ${Math.round(snap.pays * 100)} %.` }),
    h('div', { class: 'cards' }, snap.shops.map(s => h('div', { class: 'card' },
      h('h3', {}, s.title, h('small', { text: s.where.join(' · ') })),
      s.goods.length ? h('ul', { class: 'goods' }, s.goods.map(g => h('li', {}, img(g.icon, 24), h('span', { class: 'name', text: g.label }), h('span', { class: 'num coin', text: g.price })))) : null,
      s.fare.length ? h('ul', { class: 'goods' }, s.fare.map(f => h('li', {}, h('span', { class: 'name', text: f.label }),
        h('span', { class: 'num coin', text: f.price ?? `${f.each} a head` })))) : null,
      h('p', { class: 'dim', text: `Buys gear at ${Math.round(s.pays * 100)} % of its worth.` })))))

  // ---- barter and talents ------------------------------------------------------------
  const barter = snap.wares.length ? h('section', { id: 'barter' },
    h('h2', { text: 'The seal folk’s mat' }),
    h('p', { class: 'lede', text: 'The seal folk want no coin. Their trader lays out three of these at a camp, and takes payment in kind while the tribe is at peace with you.' }),
    h('div', { class: 'scroll' }, h('table', {},
      h('thead', {}, h('tr', {}, h('th', { text: 'On the mat' }), h('th', { text: 'The price' }))),
      h('tbody', {}, snap.wares.map(w => h('tr', {}, h('td', { text: w.label }), h('td', { text: `${w.price.count} ${STACK_NAMES[w.price.item] ?? w.price.item}` })))))))
    : null
  const talents = snap.talents.length ? h('section', { id: 'talents' },
    h('h2', { text: 'Talents' }),
    h('p', { class: 'lede', text: 'Not gear: once learned, a talent stays with the hero whatever he wears.' }),
    h('ul', { class: 'facts' }, snap.talents.map(t => h('li', {}, h('b', { text: t.name }), ' ', t.does, ' ', h('span', { class: 'world', text: t.from })))))
    : null

  root.replaceChildren(
    h('nav', { 'aria-label': 'On this page' }, [['chest', 'A chest'], ['find', 'Find a piece'], ['enemies', 'Enemies'], ['shops', 'Shops'],
      barter ? ['barter', 'Barter'] : null, talents ? ['talents', 'Talents'] : null].filter(Boolean).map(([id, label]) => h('a', { href: `#${id}`, text: label }))),
    chest, finder, enemies, shops, barter, talents)
  draw()
  drawFind()
}
