// Which scenery look the game draws (data/scenery.js LOOKS). The default is
// `today`, the game as it was; another look is chosen with ?look=<name> in
// the address (Electron: `--look <name>`), and setLook switches while the
// game runs (the playtest's F6). Nothing is remembered between runs.
import { LOOKS, DEFAULT_LOOK } from '../data/scenery.js'

let chosen = null
let asked   // the address's ?look=, read once

export const lookNames = () => Object.keys(LOOKS)

function fromAddress() {
  if (asked !== undefined) return asked
  asked = null
  try {
    const name = new URLSearchParams(globalThis.location?.search ?? '').get('look')
    if (name && Object.hasOwn(LOOKS, name)) asked = name
  } catch { /* no address: node */ }
  return asked
}

// was a look asked for at all? (the playtest's switch key works only then)
export const lookAsked = () => fromAddress() !== null

export const activeLook = () => chosen ?? fromAddress() ?? DEFAULT_LOOK

// Are the scenery's own tiles wanted at all? Not while the default look
// draws none and no other look was asked for: the game then fetches nothing
// it did not fetch before.
export const wantsPictures = () => lookAsked() || Object.keys(LOOKS[DEFAULT_LOOK].recipes).length > 0

export function setLook(name) {
  chosen = Object.hasOwn(LOOKS, name) ? name : null
  return activeLook()
}

// the look after the active one, round and round
export function nextLook() {
  const names = lookNames()
  return setLook(names[(names.indexOf(activeLook()) + 1) % names.length])
}
