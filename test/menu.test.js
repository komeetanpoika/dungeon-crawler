import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { navActionFor, showTitle, showClassPicker, showTextEntry, showMessage, setSubtitle, showTrade } from '../renderer/ui/menu.js'

describe('navActionFor', () => {
  it('maps arrows and stick keys to menu movement', () => {
    assert.equal(navActionFor('ArrowDown'), 'down')
    assert.equal(navActionFor('s'), 'down')
    assert.equal(navActionFor('ArrowUp'), 'up')
    assert.equal(navActionFor('w'), 'up')
  })
  it('maps Enter and Space (the red button) to confirm', () => {
    assert.equal(navActionFor('Enter'), 'confirm')
    assert.equal(navActionFor(' '), 'confirm')
  })
  it('leaves other keys to the cheat buffer', () => {
    assert.equal(navActionFor('m'), null)
    assert.equal(navActionFor('Escape'), null)
  })
})

import { showEpisodeSelect, showDestinations, hide } from '../renderer/ui/menu.js'
import { showOnline, showFriends, showLeaveConfirm, showPvpResults } from '../renderer/ui/menu.js'

// Minimal DOM stub: enough for renderScreen (createElement, overlay lookup).
function stubDom() {
  const makeEl = (tag) => {
    const el = {
      tag, children: [], className: '', textContent: '', style: {}, innerHTML: '',
      listeners: {},
      appendChild(c) { el.children.push(c); return c },
      addEventListener(ev, fn) { el.listeners[ev] = fn },
      classList: { toggle() {} },
    }
    return el
  }
  const overlay = makeEl('div')
  globalThis.document = {
    getElementById: id => (id === 'menu-overlay' ? overlay : null),
    createElement: makeEl,
  }
  globalThis.window = { addEventListener() {}, removeEventListener() {} }
  return overlay
}

function buttonsOf(overlay) {
  const panel = overlay.children[0]
  return panel.children.filter(c => c.tag === 'button')
}

describe('showEpisodeSelect', () => {
  it('renders one button per episode plus Back, tinting resolved ones', () => {
    const overlay = stubDom()
    try {
      const picks = []
      showEpisodeSelect(
        [{ depth: 8, title: 'Ferry', resolved: true }, { depth: 9, title: 'Fold', resolved: false }],
        { onPick: d => picks.push(d), onBack: () => picks.push('back') },
      )
      const btns = buttonsOf(overlay)
      assert.deepEqual(btns.map(b => b.textContent), ['Ferry', 'Fold', 'Back'])
      assert.equal(btns[0].className, 'menu-btn done')
      assert.equal(btns[1].className, 'menu-btn')
      btns[1].listeners.click()
      btns[2].listeners.click()
      assert.deepEqual(picks, [9, 'back'])
      hide()
    } finally {
      delete globalThis.document
      delete globalThis.window
    }
  })
})

describe('showMessage', () => {
  it('defaults the button label to OK', () => {
    const overlay = stubDom()
    try {
      let ok = false
      showMessage({ title: 'Connecting…', onOk: () => { ok = true } })
      const btns = buttonsOf(overlay)
      assert.deepEqual(btns.map(b => b.textContent), ['OK'])
      btns[0].listeners.click()
      assert.equal(ok, true)
      hide()
    } finally {
      delete globalThis.document
      delete globalThis.window
    }
  })

  it('accepts a custom button label (e.g. "Leave" on the next-match wait message)', () => {
    const overlay = stubDom()
    try {
      showMessage({ title: 'Next match starting…', onOk: () => {}, okLabel: 'Leave' })
      const btns = buttonsOf(overlay)
      assert.deepEqual(btns.map(b => b.textContent), ['Leave'])
      hide()
    } finally {
      delete globalThis.document
      delete globalThis.window
    }
  })
})

describe('showDestinations', () => {
  it('renders one button per destination plus Stay', () => {
    const overlay = stubDom()
    try {
      const picks = []
      showDestinations(
        [{ depth: 7, title: 'Clearings' }, { depth: 11, title: 'River' }],
        { onPick: d => picks.push(d), onCancel: () => picks.push('stay') },
      )
      const btns = buttonsOf(overlay)
      assert.deepEqual(btns.map(b => b.textContent), ['Clearings', 'River', 'Stay'])
      btns[0].listeners.click()
      btns[2].listeners.click()
      assert.deepEqual(picks, [7, 'stay'])
      hide()
    } finally {
      delete globalThis.document
      delete globalThis.window
    }
  })
})

// A DOM stub that actually captures the window keydown listener menu.js
// installs (stubDom's window is a pure no-op, fine for click-driven tests
// but useless here), so these tests can fire synthetic key events and read
// back e.defaultPrevented.
function stubDomWithKeys() {
  const makeEl = (tag) => {
    const el = {
      tag, children: [], className: '', textContent: '', style: {}, innerHTML: '',
      listeners: {}, value: '', maxLength: 0, autocomplete: '',
      appendChild(c) { el.children.push(c); c.parent = el; return c },
      after(n) { const sib = el.parent.children; sib.splice(sib.indexOf(el) + 1, 0, n); n.parent = el.parent },
      addEventListener(ev, fn) { el.listeners[ev] = fn },
      classList: { toggle() {} },
      focus() {},
    }
    return el
  }
  const overlay = makeEl('div')
  let keydownHandler = null
  globalThis.document = {
    getElementById: id => (id === 'menu-overlay' ? overlay : null),
    createElement: makeEl,
  }
  globalThis.window = {
    addEventListener: (ev, fn) => { if (ev === 'keydown') keydownHandler = fn },
    removeEventListener: (ev) => { if (ev === 'keydown') keydownHandler = null },
    saveAPI: undefined,
  }
  const press = (key, opts = {}) => {
    const e = { key, repeat: false, target: null, defaultPrevented: false, preventDefault() { e.defaultPrevented = true }, ...opts }
    keydownHandler?.(e)
    return e
  }
  return { overlay, press }
}

describe('menu key handler: held keys, Escape, and cheat/nav interplay', () => {
  it('a repeated (held) confirm key is ignored — a panel that opens under a still-held Space cannot be pressed by it', () => {
    const { press } = stubDomWithKeys()
    try {
      let picked = null
      showClassPicker({ onPick: cls => { picked = cls } })
      const e = press(' ', { repeat: true })
      assert.equal(picked, null)
      assert.equal(e.defaultPrevented, true)
    } finally {
      delete globalThis.document
      delete globalThis.window
    }
  })

  it('a repeated (held) down-nav key is ignored', () => {
    const { press } = stubDomWithKeys()
    try {
      let picked = null
      showClassPicker({ onPick: cls => { picked = cls } })
      press('s', { repeat: true })
      // Selection must still be index 0 (Warrior) — confirm it directly.
      press(' ')
      assert.equal(picked, 'warrior')
    } finally {
      delete globalThis.document
      delete globalThis.window
    }
  })

  it('Escape on a class-picker screen calls onBack', () => {
    const { press } = stubDomWithKeys()
    try {
      let back = false
      showClassPicker({ onPick: () => {}, onBack: () => { back = true } })
      press('Escape')
      assert.equal(back, true)
    } finally {
      delete globalThis.document
      delete globalThis.window
    }
  })

  it('Escape on a text-entry screen calls onBack', () => {
    const { press } = stubDomWithKeys()
    try {
      let back = false
      showTextEntry({ title: 'Host a room', onSubmit: () => {}, onBack: () => { back = true } })
      press('Escape')
      assert.equal(back, true)
    } finally {
      delete globalThis.document
      delete globalThis.window
    }
  })

  it('typing "host" (lowercase, letter by letter) fires onNet even though "s" is also the down-nav key, and prevents default on the firing key', () => {
    const { press } = stubDomWithKeys()
    try {
      let netFired = null
      showTitle({ deepestReached: 0, runsCompleted: 0, treasureStolen: false },
        { onCheat: () => {}, onNet: k => { netFired = k } })
      press('h'); press('o'); press('s')
      assert.equal(netFired, null)
      const e = press('t')
      assert.equal(netFired, 'host')
      assert.equal(e.defaultPrevented, true)
    } finally {
      delete globalThis.document
      delete globalThis.window
    }
  })
})

// A DOM stub with a body (for the menu-typing class), setAttribute on
// elements, a captured keydown listener, and an optional web saveAPI.
function stubDomFull({ isWeb = false } = {}) {
  const bodyClasses = new Set()
  const makeEl = (tag) => {
    const el = {
      tag, children: [], className: '', textContent: '', style: {}, innerHTML: '', listeners: {}, attrs: {},
      value: '', maxLength: 0, autocomplete: '',
      appendChild(c) { el.children.push(c); return c },
      addEventListener(ev, fn) { el.listeners[ev] = fn },
      setAttribute(k, v) { el.attrs[k] = String(v) },
      classList: { toggle() {} },
      focus() {},
    }
    return el
  }
  const overlay = makeEl('div')
  let keydownHandler = null
  globalThis.document = {
    getElementById: id => (id === 'menu-overlay' ? overlay : null),
    createElement: makeEl,
    body: { classList: { toggle: (c, on) => (on ? bodyClasses.add(c) : bodyClasses.delete(c)), remove: c => bodyClasses.delete(c) } },
  }
  globalThis.window = {
    addEventListener: (ev, fn) => { if (ev === 'keydown') keydownHandler = fn },
    removeEventListener: (ev) => { if (ev === 'keydown') keydownHandler = null },
    saveAPI: isWeb ? { isWeb: true } : undefined,
  }
  const press = (key, opts = {}) => {
    const e = { key, repeat: false, target: null, defaultPrevented: false, preventDefault() { e.defaultPrevented = true }, ...opts }
    keydownHandler?.(e)
    return e
  }
  const cleanup = () => { hide(); delete globalThis.document; delete globalThis.window }
  return { overlay, press, bodyClasses, cleanup }
}
const labelsOf = overlay => buttonsOf(overlay).map(b => b.textContent)
const titleOf = overlay => overlay.children[0].children[0].textContent
const inputOf = overlay => overlay.children[0].children.find(c => c.tag === 'input')
const META = { deepestReached: 0, runsCompleted: 0, treasureStolen: false }

describe('the Online menu', () => {
  // The title is Adventure, Dungeon Rush and PvP arena. Adventure is the Kalevanlinna map (game.js); the Wilds, the old
  // map-by-map Adventure and Timewarp left it (they answer to cheats).
  it('the web title is Adventure, Dungeon Rush, PvP arena', () => {
    const d = stubDomFull({ isWeb: true })
    try {
      const got = []
      showTitle(META, { onAdventure: () => got.push('adventure'), onRush: () => got.push('rush'), onPvpArena: () => got.push('pvp') })
      assert.deepEqual(labelsOf(d.overlay), ['Adventure', 'Dungeon Rush', 'PvP arena'])
      for (const b of buttonsOf(d.overlay)) b.listeners.click()
      assert.deepEqual(got, ['adventure', 'rush', 'pvp'])
    } finally { d.cleanup() }
  })
  it('the desktop title adds the editor and Quit, and has no Timewarp or Wilds entry', () => {
    const d = stubDomFull({ isWeb: false })
    try {
      showTitle(META, {})
      assert.deepEqual(labelsOf(d.overlay), ['Adventure', 'Dungeon Rush', 'PvP arena', 'Open Editor', 'Quit'])
    } finally { d.cleanup() }
  })
  it('the title is drawn as a picture, but keeps its heading and buttons for the keys, and has no runs-and-depth line', () => {
    const d = stubDomFull({ isWeb: false })
    try {
      showTitle({ deepestReached: 4, runsCompleted: 12, treasureStolen: true }, { onSettings: () => {} })
      const panel = d.overlay.children[0]
      assert.equal(panel.className, 'menu-panel scene')
      assert.equal(titleOf(d.overlay), 'DUNGEON CRAWLER')
      assert.deepEqual(labelsOf(d.overlay), ['Adventure', 'Dungeon Rush', 'PvP arena', 'Settings', 'Open Editor', 'Quit'])
      assert.ok(!panel.children.some(c => /Deepest|Runs|Treasure/.test(c.textContent)), 'the old Adventure stats line is still under the title')
    } finally { d.cleanup() }
  })
  it('Online: Quick match, Play with friends, Back — and Escape goes back', () => {
    const d = stubDomFull({ isWeb: true })
    try {
      const got = []
      showOnline({ onQuick: () => got.push('quick'), onFriends: () => got.push('friends'), onBack: () => got.push('back') })
      assert.equal(titleOf(d.overlay), 'Online')
      assert.deepEqual(labelsOf(d.overlay), ['Quick match', 'Play with friends', 'Back'])
      buttonsOf(d.overlay).forEach(b => b.listeners.click())
      d.press('Escape')
      assert.deepEqual(got, ['quick', 'friends', 'back', 'back'])
    } finally { d.cleanup() }
  })
  it('Play with friends: Host a room, Join with code, Back — and Escape goes back', () => {
    const d = stubDomFull({ isWeb: true })
    try {
      const got = []
      showFriends({ onHost: () => got.push('host'), onJoin: () => got.push('join'), onBack: () => got.push('back') })
      assert.equal(titleOf(d.overlay), 'Play with friends')
      assert.deepEqual(labelsOf(d.overlay), ['Host a room', 'Join with code', 'Back'])
      buttonsOf(d.overlay).forEach(b => b.listeners.click())
      d.press('Escape')
      assert.deepEqual(got, ['host', 'join', 'back', 'back'])
    } finally { d.cleanup() }
  })
})

describe('the leave confirm', () => {
  it('asks "Leave the match?" with Stay then Leave, each calling its handler', () => {
    const d = stubDomFull()
    try {
      const got = []
      showLeaveConfirm({ onStay: () => got.push('stay'), onLeave: () => got.push('leave') })
      assert.equal(titleOf(d.overlay), 'Leave the match?')
      assert.deepEqual(labelsOf(d.overlay), ['Stay', 'Leave'])
      buttonsOf(d.overlay).forEach(b => b.listeners.click())
      assert.deepEqual(got, ['stay', 'leave'])
    } finally { d.cleanup() }
  })
  it('Space (the red touch button) confirms the selected Stay, never Leave', () => {
    const d = stubDomFull()
    try {
      const got = []
      showLeaveConfirm({ onStay: () => got.push('stay'), onLeave: () => got.push('leave') })
      d.press(' ')
      assert.deepEqual(got, ['stay'])
    } finally { d.cleanup() }
  })
  it('Escape on it calls neither handler: game.js owns Escape in a match', () => {
    const d = stubDomFull()
    try {
      const got = []
      showLeaveConfirm({ onStay: () => got.push('stay'), onLeave: () => got.push('leave') })
      d.press('Escape')
      assert.deepEqual(got, [])
    } finally { d.cleanup() }
  })
})

describe('text entry on a phone', () => {
  it('the code field asks for capitals with no autocomplete, and the touch layer is hidden while typing', () => {
    const d = stubDomFull({ isWeb: true })
    try {
      showTextEntry({ title: 'Join with code', subtitle: 'Room code', autocapitalize: 'characters', onSubmit: () => {} })
      const inp = inputOf(d.overlay)
      assert.equal(inp.attrs.autocapitalize, 'characters')
      assert.equal(inp.autocomplete, 'off')
      assert.equal(d.bodyClasses.has('menu-typing'), true)
      showMessage({ title: 'Finding a match…', onOk: () => {} })
      assert.equal(d.bodyClasses.has('menu-typing'), false)
      showTextEntry({ title: 'Quick match', subtitle: 'Your name', onSubmit: () => {} })
      assert.equal(d.bodyClasses.has('menu-typing'), true)
      hide()
      assert.equal(d.bodyClasses.has('menu-typing'), false)
    } finally { d.cleanup() }
  })
  it("the keyboard's Enter in the field submits its text", () => {
    const d = stubDomFull({ isWeb: true })
    try {
      let got = null
      showTextEntry({ title: 'Quick match', subtitle: 'Your name', value: 'Aino', onSubmit: v => { got = v } })
      const inp = inputOf(d.overlay)
      inp.value = 'Ilmari'
      d.press('Enter', { target: inp })
      assert.equal(got, 'Ilmari')
    } finally { d.cleanup() }
  })
})

describe('the touch pills while a menu is up (item 5)', () => {
  it('any menu screen sets body.menu-open, and hide() clears it — same pattern as menu-typing', () => {
    const d = stubDomFull({ isWeb: true })
    try {
      assert.equal(d.bodyClasses.has('menu-open'), false)
      showOnline({ onQuick: () => {}, onFriends: () => {}, onBack: () => {} })
      assert.equal(d.bodyClasses.has('menu-open'), true)
      // Switching straight to another screen (no hide() in between) keeps it set.
      showFriends({ onHost: () => {}, onJoin: () => {}, onBack: () => {} })
      assert.equal(d.bodyClasses.has('menu-open'), true)
      hide()
      assert.equal(d.bodyClasses.has('menu-open'), false)
    } finally { d.cleanup() }
  })
})

describe('online results', () => {
  it('the online table ends in Leave, and has no Next match', () => {
    const d = stubDomFull()
    try {
      let left = false
      showPvpResults([{ rank: 1, name: 'Bot Ukko', cls: 'mage', kills: 3, deaths: 1 }], { onQuit: () => { left = true }, quitLabel: 'Leave' })
      assert.deepEqual(labelsOf(d.overlay), ['Leave'])
      buttonsOf(d.overlay)[0].listeners.click()
      assert.equal(left, true)
    } finally { d.cleanup() }
  })
})

describe('setSubtitle', () => {
  const texts = overlay => overlay.children[0].children.map(c => `${c.tag}:${c.textContent}`)
  it('updates the subtitle in place: same buttons, same selection', () => {
    const { overlay, press } = stubDomWithKeys()
    try {
      let picked = null
      showClassPicker({ title: 'Down!', subtitle: 'Back in 3', lines: ['Class for your next life'], onPick: c => { picked = c } })
      const before = overlay.children[0].children.filter(c => c.tag === 'button')
      press('s')                                            // select Archer
      setSubtitle('Back in 2')
      assert.deepEqual(texts(overlay).slice(0, 3), ['h1:Down!', 'div:Back in 2', 'div:Class for your next life'])
      assert.deepEqual(overlay.children[0].children.filter(c => c.tag === 'button'), before)
      press('Enter')
      assert.equal(picked, 'archer')
    } finally {
      delete globalThis.document
      delete globalThis.window
    }
  })
  it('a screen without a subtitle gets one right under the title; after hide() it does nothing', () => {
    const { overlay } = stubDomWithKeys()
    try {
      showMessage({ title: 'Reconnecting…', lines: ['a line'] })
      setSubtitle('x')
      assert.deepEqual(texts(overlay).slice(0, 3), ['h1:Reconnecting…', 'div:x', 'div:a line'])
      setSubtitle('y')
      assert.equal(texts(overlay).filter(t => t === 'div:y').length, 1)
      hide()
      assert.doesNotThrow(() => setSubtitle('z'))
    } finally {
      delete globalThis.document
      delete globalThis.window
    }
  })
  it('hands back the line it wrote (the Kalevanlinna build watches it), and nothing with no screen up', () => {
    const { overlay } = stubDomWithKeys()
    try {
      showMessage({ title: 'Paused', lines: ['a line'] })
      const line = setSubtitle('Loading the world…')
      const panel = overlay.children[0]
      assert.ok(line === panel.children[1], 'the node right under the title')
      assert.equal(line.textContent, 'Loading the world…')
      assert.ok(setSubtitle('again') === line, 'the same node when it is set again')
      hide()
      assert.equal(setSubtitle('z'), null)
    } finally {
      delete globalThis.document
      delete globalThis.window
    }
  })
})

describe('class picker hints (2a)', () => {
  it("each class button carries its signature move's hint", () => {
    const overlay = stubDom()
    try {
      showClassPicker({ onPick: () => {} })
      const hints = buttonsOf(overlay).map(b => [b.textContent, b.children[0]?.className, b.children[0]?.textContent])
      assert.deepEqual(hints, [
        ['Warrior', 'menu-hint', 'Hold attack + stick: combos'],
        ['Archer', 'menu-hint', 'Hold Q: double shot'],
        ['Mage', 'menu-hint', 'Storm Wand · Q: blink'],
      ])
    } finally {
      delete globalThis.document
      delete globalThis.window
    }
  })
})

import { showPause, showSound, showControls, showSettings, showChoice, volumeLabel } from '../renderer/ui/menu.js'

// the stub keeps every screen ever shown: the last panel is the one on show
const latest = overlay => overlay.children.at(-1).children.filter(c => c.tag === 'button')

describe('the settings screens', () => {
  it('the pause menu offers Sound, and Controls only where there are keys', () => {
    const overlay = stubDom()
    try {
      const f = () => {}
      showPause({ onResume: f, onSound: f, onControls: f, onRestart: f, onQuitToTitle: f })
      assert.deepEqual(latest(overlay).map(b => b.textContent), ['Resume', 'Sound', 'Controls', 'Restart', 'Quit to Title'])
      showPause({ onResume: f, onSound: f, onControls: null, onRestart: f, onQuitToTitle: f })
      assert.deepEqual(latest(overlay).map(b => b.textContent), ['Resume', 'Sound', 'Restart', 'Quit to Title'])
      showSettings({ onSound: f, onControls: null, onBack: f })
      assert.deepEqual(latest(overlay).map(b => b.textContent), ['Sound', 'Back'])
    } finally { hide(); delete globalThis.document; delete globalThis.window }
  })

  it('has Start over in the place of Restart when told to', () => {
    const overlay = stubDom()
    try {
      const f = () => {}
      showPause({ onResume: f, onSound: f, onControls: f, onRestart: f, onQuitToTitle: f, restartLabel: 'Start over' })
      assert.deepEqual(latest(overlay).map(b => b.textContent), ['Resume', 'Sound', 'Controls', 'Start over', 'Quit to Title'])
    } finally { hide(); delete globalThis.document; delete globalThis.window }
  })

  it('a choice begins on its first answer, or on the one it is told to', () => {
    const { press } = stubDomWithKeys()
    try {
      const got = [], buttons = ['yes', 'no'].map(label => ({ label, onSelect: () => got.push(label) }))
      showChoice({ title: 'Sure?', buttons }); press('Enter')
      showChoice({ title: 'Sure?', buttons, selected: 1 }); press('Enter')
      assert.deepEqual(got, ['yes', 'no'])
    } finally { hide(); delete globalThis.document; delete globalThis.window }
  })

  it('left and right turn the volume, a tap steps it up and round', () => {
    assert.equal(navActionFor('ArrowLeft'), 'left')
    assert.equal(navActionFor('d'), 'right')
    assert.equal(volumeLabel(0.3), 'Volume  ███░░░░░░░  3')
    const overlay = stubDom()
    let handler = null
    globalThis.window.addEventListener = (ev, fn) => { if (ev === 'keydown') handler = fn }
    try {
      const got = []
      const show = v => showSound({ volume: v, muted: false }, { onVolume: by => got.push(by), onMute: () => got.push('mute'), onBack: () => got.push('back') })
      show(0.5)
      const press = key => handler({ key, preventDefault() {}, repeat: false })
      press('ArrowLeft'); press('ArrowRight'); press('Enter')
      press('ArrowDown'); press('Enter'); press('ArrowLeft')
      assert.deepEqual(got, [-1, 1, 1, 'mute', 'mute'])
      assert.deepEqual(latest(overlay).map(b => b.textContent), ['Volume  █████░░░░░  5', 'Sound: on', 'Back'])
      got.length = 0
      show(1); press('Enter')
      assert.deepEqual(got, [-10])
    } finally { hide(); delete globalThis.document; delete globalThis.window }
  })

  it('Controls lists every action with its keys and marks the one waiting', () => {
    const overlay = stubDom()
    try {
      const picks = []
      showControls({ rows: [{ label: 'Attack', keys: 'Space' }, { label: 'Bag', keys: 'I' }], waiting: 1, selected: 1 },
        { onPick: i => picks.push(i), onReset: () => picks.push('reset'), onBack: () => picks.push('back') })
      const btns = latest(overlay)
      assert.deepEqual(btns.map(b => b.textContent), ['Attack:  Space', 'Bag:  …', 'Reset to defaults', 'Back'])
      btns[0].listeners.click(); btns[2].listeners.click()
      assert.deepEqual(picks, [0, 'reset'])
    } finally { hide(); delete globalThis.document; delete globalThis.window }
  })
})

describe('showTrade: a vendor\'s menu', () => {
  const priceOf = btn => btn.children.find(c => c.className === 'menu-price')
  const open = (over = {}) => showTrade({ title: 'Seppo', said: 'Iron I buy.', purse: 30, rows: [
    { label: 'Sword', price: 24, className: '', onSelect: () => got.push('sword') },
    { label: 'Axe', price: 78, className: 'short', onSelect: () => got.push('axe') },
    { label: 'Sell from the bag', onSelect: () => got.push('sell') },
    { label: 'Leave', onSelect: () => got.push('leave') },
  ], ...over })
  let got = []

  it('shows what is said, the purse, and a price on every priced row', () => {
    const { overlay, cleanup } = stubDomFull()
    try {
      got = []
      open()
      const panel = overlay.children[0]
      assert.equal(titleOf(overlay), 'Seppo')
      assert.ok(panel.children.some(c => c.className === 'menu-subtitle' && c.textContent === 'Iron I buy.'))
      const purse = panel.children.find(c => c.className === 'menu-purse')
      assert.equal(purse.children[0].tag, 'img')
      assert.match(purse.children[0].src, /item_coin\.png$/)
      assert.equal(purse.children[1].textContent, '30')
      const btns = buttonsOf(overlay)
      assert.deepEqual(btns.map(b => b.textContent), ['Sword', 'Axe', 'Sell from the bag', 'Leave'])
      assert.equal(priceOf(btns[0]).children[1].textContent, '24')
      assert.equal(priceOf(btns[1]).children[1].textContent, '78')
      assert.equal(priceOf(btns[2]), undefined)
      assert.equal(btns[0].className, 'menu-btn')
      assert.equal(btns[1].className, 'menu-btn short')   // the purse is short of it
    } finally { cleanup() }
  })

  it('confirm buys the chosen row, the cursor starts where it is told, and Escape leaves', () => {
    const { press, cleanup } = stubDomFull()
    try {
      got = []
      open()
      press('Enter'); press('ArrowDown'); press('Enter')
      assert.deepEqual(got, ['sword', 'axe'])
      got = []
      open({ selected: 2 })
      press('Enter'); press('Escape')
      assert.deepEqual(got, ['sell', 'leave'])
    } finally { cleanup() }
  })

  it('a purse of nothing still shows', () => {
    const { overlay, cleanup } = stubDomFull()
    try {
      open({ purse: 0 })
      assert.equal(overlay.children[0].children.find(c => c.className === 'menu-purse').children[1].textContent, '0')
    } finally { cleanup() }
  })
})
