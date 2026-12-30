// The cheat `plot` on the Kalevanlinna map: the Sampo's story (wilds/city/sampo.js) one scene on. What comes before the
// scene counts as done, what it takes is in the bag, and the party stands before the door behind which it is played.
// (game.js plotCheat sets the clock to the morning, when everybody is at work.) DOM-free.
import { cityFor } from '../wilds/city/build.js'
import { SAMPO_FLAGS, PIECES, JAW, SAMPO } from '../wilds/city/sampo.js'
import { addItem, makeItem } from '../systems/inventory.js'
import { nearestWalkable } from './common.js'
import { CITY_AT } from './kaleva.js'

// `flag` ends the scene; `from` is the first flag it sets, where that is another; `by` a door's kind or a spot of the
// city's; `takes` what must be in the bag.
const SCENES = [
  { flag: 'heard', by: 'castle', title: 'The Count, in the great hall.' },
  { flag: 'mark', by: 'castle', title: 'The dim lid in the great hall.' },
  { flag: 'smith', by: 'smithy-anvil', title: 'Seppo, at his anvil.' },
  { flag: 'three', from: 'sea', by: 'smithy-anvil', takes: Object.values(PIECES).map(p => p.item), title: 'Seppo, and all three pieces.' },
  { flag: 'crack', from: 'jaw', by: 'church', takes: [JAW], title: 'Väinö at the organ, and the pike\'s jaw.' },
  { flag: 'words', by: 'church', title: 'The crack in the crypt.' },
  { flag: 'whole', by: 'smithy-anvil', title: 'Seppo, and the words.' },
  { flag: 'stolen', from: 'set', by: 'castle', takes: [SAMPO], title: 'The Sampo, to go under its lid.' },
  { flag: 'eagle', by: 'castle', title: 'Up to the battlements.' },
  { flag: 'fountain', from: 'castle', by: 'fountain', takes: [SAMPO], title: 'The fountain, or the Count\'s lid.' },
]
const PROPS = [...new Set(SCENES.flatMap(s => s.takes ?? []))]

// The next scene that has not been played and to which the cheat has not led yet, or null: the story is over.
export function nextScene({ sampo: { flags }, led = -1 }) {
  if (flags.castle || flags.fountain) return null
  return SCENES.find((s, i) => i > led && !flags[s.flag]) ?? null
}

// All that comes before the scene is done. (Not the smith's gift, which then lies beside the party as he gives it; nor
// the Wilds' word of who has fallen: here the map's own list says that.) Returns where the party is to stand, or null: the
// bag has no room for what the scene takes, and nothing is changed.
export function setScene(state, pocket, scene) {
  const { town, outside } = pocket, { player } = state, { flags } = town.sampo, takes = scene.takes ?? []
  const own = player.inventory.filter(i => !PROPS.includes(i.kind))
  if (own.length + takes.length > player.maxInventory) return null
  for (const f of SAMPO_FLAGS.slice(0, SAMPO_FLAGS.indexOf(scene.from ?? scene.flag))) if (f !== 'gift' && !f.startsWith('won_')) flags[f] = true
  town.led = SCENES.indexOf(scene)
  player.inventory = own
  for (const kind of takes) addItem(player, makeItem(kind))
  const door = outside.doors.find(d => d.kind === scene.by && !d.closed), spot = cityFor(town.seed).spots[scene.by]
  const { x, y } = door ? { x: door.x, y: door.y + 1 } : { x: spot.x + CITY_AT.x, y: spot.y + CITY_AT.y }
  return nearestWalkable(outside.map, x, y, 3) ?? { x, y }
}
