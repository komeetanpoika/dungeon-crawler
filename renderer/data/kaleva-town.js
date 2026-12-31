// The words of the city's people on the Kalevanlinna map (pocket/kaleva-town.js): what is theirs beside the town's own
// (wilds/city/lines.js, crier.js), which know the Wilds. Data, and who of them says which.
import { hashStr } from '../interior/rng.js'

// The signs by the city's gates, by their first line: here the roads lead to this map's three regions.
export const GATE_SIGNS = {
  'North gate.': ['North gate.', 'North: the copper mountain.'],
  'West gate.': ['West gate.', 'The church is just inside.', 'West: the pike\'s marsh.'],
  'East gate.': ['East gate.', 'The crafts quarter and the mill are inside.', 'East: the road is closed.'],
  'Harbour gate.': ['Harbour gate.', 'Mind the nets.', 'South: the strand.'],
}

// The coach by the inn does not run here: its coachman says so to whoever steps on its stop.
export const COACH_LINE = 'The road east is closed. No coach leaves today.'

// Where the three pieces of the Sampo are, by the landmarks on the signposts (pocket/kaleva-chain.js CHAINS), in place of
// the Wilds' words for it (wilds/city/sampo.js): `where` in what Seppo still wants, `pieces` the lines of his tale that
// name the places, `note` what the party is told as he ends. (As long as can be read while a bubble is up: 105 letters.)
export const TALE = {
  name: 'kaleva',
  where: { sea: 'the sea by the long pier, south', mountain: 'the copper bowl, north', marsh: 'the pond by the stone faces, west' },
  pieces: [
    'One piece went into the sea by the long pier, south. One into the copper bowl, north.',
    'One into the marsh, west: the pond past the stone faces. The signposts name the way.',
  ],
  note: ['Three pieces are lost: one by the long pier, south,', 'one in the copper bowl, north,', 'one in the pond past the stone faces, west.'],
}

// Whose death ends a region (data/kaleva-life.js, a place's `end`).
const GUARDIANS = { mountain: 'mountain/bowl/pohjanvahti-1', marsh: 'marsh/pond/hauki-1', strand: 'strand/pier/ikuturso-1' }

// What the townsfolk tell of the three regions by day, each of them one thing. `open`: the way there and its landmarks,
// by the names on the signposts (pocket/kaleva-chain.js CHAINS), while the region's guardian lives. `won`: afterwards.
export const LOCAL = {
  mountain: {
    open: [
      'Out by the North gate, then through the gap in the rocks. The split boulder is in the first pass.',
      'By the leaning stone three small stones stand in a row. They point the way on. Someone was thorough.',
      'Past the slag heaps there is a copper bowl in the ground. It is dark in it at noon. I did not stay.',
      'A hermit lives up on the mountain. He has a fire, and opinions.',
    ],
    won: [
      'The big one in the copper bowl is dead, they say. The carters already talk of going north.',
      'So the mountain is safe now? Apart from the wolves. And the trolls. And the bears.',
    ],
  },
  marsh: {
    open: [
      'Out by the West gate, and straight on until your boots are wet. Look for the bitten birch.',
      'In the marsh you follow the water. Past the boat by the peat stacks it goes round and round.',
      'There is a drowned church in the marsh. Its bell still rings. Nobody admits to ringing it.',
      'Past the stone faces comes the pond. I would not swim. Something in it is longer than my boat.',
    ],
    won: [
      'The great pike is dead. My cousin says he nearly had it himself. He did not.',
      'Somebody caught the great pike, and now all the harbour has a story about it.',
    ],
  },
  strand: {
    open: [
      'Out by the harbour and south to the strand. Start at the boats. The seal folk trade fairly.',
      'From the whale you can wade straight across the bay. The drowned captain does too, so I go round.',
      'From the wreck you go on to the beacon tower. It has not been lit since my mother was young.',
      'The long pier used to be ours. Now something sits at the end of it, and it is not fishing.',
    ],
    won: [
      'The long pier is free again, they say. Somebody else can walk on it first.',
      'Iku-Turso is dead, and the harbour slept a whole night. First time this year.',
    ],
  },
}

// The crier's news of what was done on the map, by whose death it was.
export const NEWS = {
  [GUARDIANS.mountain]: 'Hear ye! The watchman of the copper bowl is dead! By a stranger\'s hand! It was a very big watchman.',
  [GUARDIANS.marsh]: 'Hear ye! The great pike of the marsh is dead! The herring have been told.',
  [GUARDIANS.strand]: 'Hear ye! Iku-Turso lies dead by the long pier! The harbour may sleep again.',
  'mountain/hall/vuorenkuningas-1': 'Hear ye! The Mountain King is dead! The trolls cannot agree on another.',
  'marsh/sabbath/syojatar-1': 'Hear ye! The witches\' sabbath in the marsh is over! Count your cats.',
  'strand/captain/ghost-1': 'Hear ye! The drowned captain has gone down for good! His chests are not accounted for.',
}
export const newsOf = gone => Object.keys(NEWS).filter(name => name in gone).map(name => NEWS[name])

// One in three of the grown who are neither of the watch nor known by name (wilds/city/folk.js) has such a word, always
// about the same region; `gone`: who of the list is dead. Null: he has none.
const REGIONS = Object.keys(LOCAL)
export function localLine({ id, age, job }, gone) {
  if (age === 'child' || job === 'watch' || id.startsWith('named:')) return null
  const n = hashStr(`${id}|word`) % (3 * REGIONS.length), region = REGIONS[n]
  if (!region) return null
  const lines = LOCAL[region][GUARDIANS[region] in gone ? 'won' : 'open']
  return lines[hashStr(`${id}|which`) % lines.length]
}
// what of `gone` their words depend on
export const wonOf = gone => REGIONS.filter(r => GUARDIANS[r] in gone).join()
