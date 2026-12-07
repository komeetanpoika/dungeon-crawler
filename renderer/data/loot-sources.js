// What the loot page (renderer/loot.html, loot/data.js) cannot read off a
// table: where the world keeps the things no chest rolls, what the game's
// creatures are called (their defs carry only a key), and what falls where
// for reasons that live in code. Written by hand, in a player's words, each
// with the code it was checked against (2026-11-29). Plain data.
//
// When one of these rules changes, change its line here: nothing else tells
// the page. test/loot-page.test.js fails when a piece of gear, a talent or a
// purse-carrier has no line.

// Where a loot tier is found. The Wilds: a piece's toughness from its
// distance from home in pieces of 80 tiles (wilds/layout.js tierAt), which
// is its loot tier (lootDepthFor). Dungeon Rush: data/levels.js LOOT_TIERS.
// A cave under a piece is the piece's toughness deep or one more
// (caveDepthFor), which rolls at the piece's tier or the one below.
export const TIER_PLACES = {
  1: { name: 'Near home', where: 'The Wilds within 3 pieces (240 tiles) of the first village.', rush: 'Dungeon Rush floors 1 and 2.' },
  2: { name: 'The middle country', where: 'The Wilds 3 to 6 pieces out.', rush: 'Dungeon Rush floor 3.' },
  3: { name: 'The far country', where: 'The Wilds 6 to 9 pieces out.', rush: 'Dungeon Rush floor 4.' },
  4: { name: 'The edge', where: 'The Wilds 9 pieces out and beyond.', rush: 'Dungeon Rush floor 5.' },
}

// Gear no chest rolls and no shelf holds (and a few a shelf does hold, whose
// better source is the world), by `kind:key`.
export const WORLD_SOURCES = {
  // systems/garb.js MAP_CLEAR_GARB / BOSS_DROP_GARB / RUSH_START_GARB; game.js boss death
  'garb:ranger': "The boss of the first cave you clear in the Wilds drops it: the Archer's garb. Dungeon Rush starts in it.",
  // wilds/features.js the ring's trigger; systems/rites.js; game.js the trance
  'garb:robe': "Eat a Mushroom within reach of the mushroom ring east of the first village, above ground: a minute later the trance carries you there and the seven give it: the Mage's garb. Dungeon Rush starts in it.",
  // BOSS_DROP_GARB.cyclops; data/levels.js: the cyclops is the depth-3 cave's boss
  'garb:plate': "The cyclops drops it: the boss of a depth-3 cave, found under the middle and far country. Holding it teaches Heavy steel: the Warrior can take up heavy blades, heavy shields and plate. Dungeon Rush starts in it.",
  // systems/quests/clearings.js giveBoots; wilds/tale-run.js once a world
  'boots:elk': "The elder's thanks for the Elk of Hiisi's hide: the first village's tale. Once in a world. Dungeon Rush starts in them.",
  // BOSS_DROP_WORN.cyclops
  'armor:plate': 'Also falls beside the tabard when the cyclops first falls.',
  'head:helm': 'Also falls beside the tabard when the cyclops first falls.',
  // wilds/features.js the first village's chest; data/tales.js the huts; interior/versions.js hideouts
  'weapon:hatchet': "In the first village's chest. Also lies in the ferryman's and the hermit's huts.",
  // systems/episodes/fold.js; systems/quests/pass.js
  'weapon:pick': "The fold village's elder gives one for the Lamb's Fleece; the mountain hermit leaves his by his hut while the Kivihiisi lives.",
  // systems/quests/river.js
  'ranged:tervajousi': 'The tar pit tale: burn six lumber to tar, mend the bridge with it, and the bow waits at the lumber camp. Once in a world.',
  // systems/quests/pass.js
  'weapon:ukonvasara': "Falls where the Kivihiisi dies: mine its capstone, then the six stones of its ring. Once in a world.",
  // wilds/tale-lalli.js
  'weapon:flute': "The piper's price in Lalli's village: a Boar Sausage (Kerttu makes one of two raw Meat) and the Pint of Beer from Lalli's house.",
  'weapon:lalli_axe': "Play the flute to lead Lalli's eight mice off the pier. He climbs down and leaves the axe at the foot of his tree. Once in a world.",
}

// Gear that is in the tables and not in the world: a cheat's sword
// (systems/cheats.js parseWeaponCheat). The page leaves it out.
export const NOT_IN_WORLD = ['weapon:maunonmiekka']

// What a creature is called. A monster def's `name` is its key (data/monsters/),
// so the names a player would use are kept here.
export const CREATURE_NAMES = {
  guard: 'Bandit guard',
  pullopete: 'Pullo-Pete, the bandits’ leader',
  mohkale: 'Möhkäle, a troll fighter',
  louhija: 'Louhija, the trolls’ quarrier',
  rumpali: 'Rumpali, the trolls’ drummer',
  vuorenkuningas: 'Vuorenkuningas, the Mountain King',
  noita: 'Noita, a witch of the marsh',
  kuppari: 'Kuppari, the coven’s cupping-woman',
  syojatar: 'Syöjätär, mother of snakes',
  kuoppaleuka: 'Kuoppaleuka, the antlion',
  mursu: 'Mursu, the walrus',
}

// What falls besides coin. `who`: the creature or the place; `what`: the rule.
// (systems/drops.js deathDrop for defs with behavior.drops 'chest'; game.js
// boss death; systems/monsters/mursu.js; game.js SUN_LOOT_DEPTH; wilds/tale-run.js;
// wilds/city/sampo-end.js; systems/monsters/para.js; systems/dungeon-mechanics.js
// tombs and mimics.) Meat is not here: the
// page reads its odds from data/npcs.js.
export const LEAVINGS = [
  { who: 'The antlion, the Mountain King and Syöjätär', what: 'each leave one chest’s roll where they die, at the tier of the land they stood on.' },
  { who: 'The walrus', what: 'is fought at the gong, to a yield. The first win gives a talent, the second lays one chest’s roll at his feet.' },
  { who: 'Any cave’s boss', what: 'drops the cave’s key. The first one you fell in the Wilds also drops the Ranger’s Coat; the cyclops drops the Knight’s Tabard with a Plate Cuirass and an Iron Helm, the first time.' },
  { who: 'A crypt’s tombs', what: '(dungeon depths 2 and 4, and caves as deep): walk onto one to open it. About three in five hold one chest’s roll at the depth’s tier; the rest hold the dead.' },
  { who: 'A keep’s false chest', what: '(depths 1 and 3): a chest that bites and gets up. Kill it and it drops what the chest held.' },
  { who: 'The para', what: '(the coven’s yarn-ball thief) carries off one thing from your bag: food, a potion or wood. It gives it back when it dies.' },
  { who: 'The glassmaker’s sunroom', what: '(Päivölä, in the first village and about one village in four): turn the mirrors until the light reaches the seed. One chest, rolled at tier 3 wherever the house stands.' },
  { who: 'A tale you were already paid for in another village', what: 'pays what the village can instead of its once-in-a-world reward: two things, each one chest’s roll at that village’s tier.' },
  { who: 'The Sampo’s ending', what: 'in Kalevanlinna pays three chest rolls at tier 3 (two if it ends at the fountain).' },
]

// Who teaches each talent (systems/talents.js TALENTS has the name and what it
// does): data/tales.js rewards, and the three tribes' bosses' hooks.
export const TALENT_FROM = {
  lake_breath: 'The ferryman’s bell tale. Once in a world.',
  tapio_peace: 'The fold tale. Once in a world.',
  sinituli: 'The flame-thief tale. Once in a world.',
  kivinahka: 'Kill the Mountain King in the trolls’ hall.',
  kaarmeenkieli: 'Kill Syöjätär at the coven’s sabbath.',
  mursun_sydan: 'Beat the walrus in a bout at the seal folk’s gong.',
  heavy_steel: 'The cyclops drops the Knight’s Tabard, the boss of a depth-3 cave; holding it teaches Heavy steel. Dungeon Rush starts in it.',
}

// Where coin comes from and does not (data/coin.js; systems/loot.js: no chest holds coin).
export const COIN_NOTES = [
  'No chest holds coin, and the seal folk take none. Coin comes from purses and from selling gear.',
  'Purses fall in the Wilds only (its caves and houses too). Dungeon Rush has no coin.',
]

// Where the wild animals that leave meat are, in a word each (wilds/features.js, wilds/desert-cast.js).
export const ANIMAL_NOTES = {
  sheep: 'village livestock: killing one angers the village',
  goat: 'village livestock: killing one angers the village',
}
