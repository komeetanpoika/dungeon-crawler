// The hero's input as one plain record, so the hero's code can run from a
// record instead of reading the keyboard. Pure: no DOM, no game state.
// `keyboardInput` builds the record from the key map and the one-shot pulses
// (the off-hand press, the swap, struggle taps), which it reads once.

export function neutralInput() {
  return {
    move: { x: 0, y: 0 },
    facing: null,
    attack: false,
    off: false,
    offPress: 0,
    sprint: false,
    interact: false,
    swap: false,
    struggle: 0,
  }
}

// Pure read of the key map; the pulses stay false/0 here.
export function inputFromKeys(keys, sprinting = false) {
  const up = keys.ArrowUp || keys.w ? 1 : 0
  const down = keys.ArrowDown || keys.s ? 1 : 0
  const left = keys.ArrowLeft || keys.a ? 1 : 0
  const right = keys.ArrowRight || keys.d ? 1 : 0
  // The old loop's last write won: south, then north, then east, then west.
  let facing = null
  if (down) facing = 'south'
  else if (up) facing = 'north'
  else if (right) facing = 'east'
  else if (left) facing = 'west'
  const i = neutralInput()
  i.move = { x: right - left, y: down - up }
  i.facing = facing
  i.attack = !!keys[' ']
  i.off = !!(keys.q || keys.Q)
  i.interact = !!(keys.f || keys.F)
  i.sprint = !!(keys.sprint || sprinting)
  return i
}

// `off` and `struggle` count their presses (two inside one long frame are
// two); `swap` is one Shift press however often Shift went down.
export function makePulses() {
  return { off: 0, swap: false, struggle: 0 }
}

export function clearPulses(p) {
  p.off = 0
  p.swap = false
  p.struggle = 0
}

export function keyboardInput(keys, pulses, sprinting) {
  const i = inputFromKeys(keys, sprinting)
  i.offPress = pulses.off
  i.swap = pulses.swap
  i.struggle = pulses.struggle
  clearPulses(pulses)
  return i
}

// Called in the frame the fight code asked for the release, so Space is let
// go at the moment it always was.
export function keyboardRelease(keys, hero) {
  if (!hero.needRelease) return
  keys[' '] = false
  hero.needRelease = false
}

// A helper's release (systems/party-step.js, before its fight): a record
// that does not hold the attack lets go of what the fight code asked to be
// let go, so the next press winds up again. PvP's rule (pvp/hero.js). The
// brain (systems/party-brain.js) holds nothing while asked, or the ask would
// never end.
export function brainRelease(hero, input) {
  if (!input.attack) hero.needRelease = false
}
