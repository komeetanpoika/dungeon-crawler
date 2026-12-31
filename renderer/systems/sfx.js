// Sound-cue queue — the audio twin of feedback.js. Gameplay pushes plain
// records here; render/audio.js drains and plays them once per frame.
// Systems never import Web Audio, so everything stays node-testable.

export const CUE_NAMES = [
  // combat
  'melee-swing', 'melee-hit', 'ranged-shot', 'projectile-hit',
  'magic-cast', 'fire-burst', 'shockwave', 'wall-slam',
  'player-hurt', 'player-death', 'enemy-death', 'boss-death', 'shield-block', 'armor-clank', 'ram',
  // the dragon boss (systems/dragonboss.js): a blade off its scales, its roar, its jaws
  'glance', 'dragon-roar', 'dragon-bite',
  // world & items
  'pickup', 'key-pickup', 'heal', 'equip', 'drop',
  // coin changing hands, and the taproom (systems/coin.js, systems/tavern.js)
  'coin', 'gulp', 'munch', 'cheer', 'hic',
  'gate-open', 'door-locked', 'descend', 'emerge', 'door-open',
  'stance-switch', 'talent-learned', 'rite',
  // UI (positionless)
  'ui-open', 'ui-close', 'ui-move',
  // npcs
  'npc-chicken', 'npc-deer', 'npc-mouse', 'npc-hurt', 'npc-death', 'npc-wrath',
  // lumber & campfire
  'chop', 'tree-fall', 'campfire-light', 'campfire-out', 'sizzle', 'grey-fire',
  // spells
  'thunder', 'crackle',
  // PvP
  'whirl',
  // leap episodes
  'leap', 'echo', 'bell', 'drag', 'sink', 'erupt', 'wraith-touch', 'wraith-burn',
  // the piper's flute (systems/tune.js)
  'flute-0', 'flute-1', 'flute-2', 'flute-3',
  // Päivölä's mirrors and seed (systems/sunroom-run.js)
  'mirror-turn', 'sun-bloom',
  // Kalevanlinna's stocks: the crowd's jeer at a key press, a turnip landing (wilds/city/law.js)
  'jeer', 'splat',
  // the town's ambience (wilds/city/ambience.js)
  'city-murmur', 'hammer', 'gull', 'wings', 'tavern', 'crier-bell', 'boots', 'bark',
  // the coach setting off, rolling and arriving (game.js, wilds/coach-ride.js)
  'coach-go', 'coach-hoof', 'coach-arrive',
  // a sandstorm's gusts (wilds/storm.js)
  'storm-wind',
  // a drink at a well or an oasis's water in the desert (wilds/heat.js)
  'drink',
  // the desert's creatures: a sting and its poison, the sand worm under the
  // sand and coming up, the antlion's sand thrown and landing, a jackal's yip
  'sting', 'poison', 'burrow', 'worm-erupt', 'sand-toss', 'sand-land', 'yip',
  // the mountain trolls (systems/monsters/mohkale.js, louhija.js, rumpali.js,
  // vuorenkuningas.js): the war drum's beat, a blow on the stone slab, stones
  // landing, the King's boulder set rolling, his stomp and his bellow
  'drum', 'clank', 'rockfall', 'boulder', 'stomp', 'troll-bellow',
  // the marsh coven (para.js, noita.js, kuppari.js, kyy.js, syojatar.js): a
  // para's spindle legs and its raspberry, a hex cast and taking hold,
  // knitting needles, the cupping horn, a viper's hiss, Syöjätär's spit
  'para-skitter', 'raspberry', 'hex-cast', 'hex-hit', 'knit', 'cup', 'hiss', 'spit',
  // a blue fire flaring up: the place to wake now, or its camp is beaten (pocket/life.js)
  'fire-flare',
  // the ogre's hammer at his smelter, and the drum in the Mountain King's hall, both heard from afar (pocket/life-mountain.js)
  'ogre-hammer', 'king-drum',
  // the drowned church's bell in the pike's marsh (pocket/kaleva-pike.js)
  'marsh-bell',
  // the strand: a step through its shallows (systems/wade.js), a wave coming ashore and the whirl off its pier (pocket/kaleva-shore.js)
  'wade', 'surf', 'whirl-murmur',
  // what is heard over it from far off (pocket/life-strand.js): the walrus's gong in the wind, the drowned captain's bell
  'gong-hum', 'ship-bell',
  // the seal folk (norppalaulaja.js, norppavahti.js, mursu.js, kumistin.js):
  // the singer's song, a seal's bark, a harpoon thrown, the court's gong, the
  // walrus's snort before a move and his belly coming down
  'seal-song', 'seal-bark', 'harpoon', 'gong', 'flop', 'walrus-snort',
  // the shore crab (rantarapu.js): its claws clicking as they stand up, closing, and its shell as it dies
  'crab-click', 'crab-snap', 'crab-crack',
  // what the kinds of dungeon do (systems/dungeon-mechanics.js): a band of
  // spike plates standing up, a mimic's bite, a tomb's lid, bones kicked
  // apart and bones getting up, loose roof cracking (it lands as `rockfall`),
  // a glow crystal breaking
  'spikes', 'mimic', 'tomb-open', 'bones-scatter', 'bones-rise', 'rock-crack', 'crystal-break',
]

export function makeSfx(muted = false) {
  return { cues: [], muted }
}

export function sfx(state, name, pos) {
  if (!state?.sfx) return
  state.sfx.cues.push({ name, px: pos?.px, py: pos?.py })
}

export function drainSfx(state) {
  if (!state?.sfx) return []
  const cues = state.sfx.cues
  state.sfx.cues = []
  return cues
}
