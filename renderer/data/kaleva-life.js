// Who lives on the Kalevanlinna map, and what lies there: every creature, fire and chest on its own tile, the same
// on every visit. Data only: renderer/pocket/life-list.js reads it, renderer/pocket/life.js puts it on the map, and
// test/kaleva-life-list.test.js holds it against the land (nobody hidden, no camp that sees the safe path).
// Tiles are the region's own, [x, y].
//
// A region: `places` in the order one comes by them (the cheat `next` goes by it), `way` the few on the safe path
// itself, each alone, and `beasts` the animals. A place:
//   id, title   its name in the save, and in words
//   kind        way: a resting fire on the path; rest: one off it; friend; camp; seat: a people's great one; find: a
//               thing with nobody beside it but animals; walk: a great one with two places; end: the region's guardian
//   at          its middle; `stand`: before it, where nobody sees who comes, the place on the screen
//   who         its people: [id, x, y, { great, hp, scars, trades }]. An id is the kind and a number (`ghost-1`); it is
//               how the save knows who is dead, so a number is never given again. `great`: a champion; `hp`: a health of
//               its own; `scars`: its wounds last; `trades`: whose goods a friend has (data/coin.js), if not his kind's
//   roam        how many steps from their posts they go when nothing disturbs them
//   ground      how many steps round the first one's post they ever go, where it is not the 14 of all others (life.js)
//   lies        what lies there to be found: [id, x, y, what it holds], a potion of 4 or one piece of what the id says
//               where nothing more is said
//   fire        `blue`: a resting place from the start. The others turn blue when the camp's people are dead, or
//               those of the place that `of` names. `afar`: it is seen from beyond the hero's sight, as a landmark of
//               the desert is. `wakes` is what is said to who wakes there
//   bed         where the one that `of` names lies at night
//   chest       what it `holds`: a named thing ({ ring: 'miser' }) or a roll at a `rung`. `bites`: it is a mimic
// And on the strand:
//   ebb         how many times the sea has drawn back before the place and all of it are there (none said: from the
//               first); one on the path says it for himself
//   tribe       they are of one (data/tribes.js), at peace until one of them is struck
//   wares       what the tribe's trader has laid out: [id, x, y], the ware of that id (data/tribes.js WARES)
//   rise        who stands up once what lies there is taken: [id, x, y], where they stand when they have lost him
//   chests      three of them; `deals`: what they hold, and which holds what each new game settles
//   round       the way the first one goes round by the clock, his people behind him: [x, y, steps], and how many steps
//               off the way from there to the next their ground reaches
//   ring        the walrus's: [x, y, how wide it is, in tiles from its middle]
//   lairs       where in the water the guardian rises
// and `shore`: what an ebb leaves lying on the wet sand, again each morning: [id, x, y, ebb].
// A thief on the path has a witch (`of`) and a tile at her fire (`den`): what it takes from the party it takes there,
// and while she lives there is a thief again each morning.
// Where a game begins (outside, by the city's well): `wakes`, said to who wakes there; and what `lies` there, for the
// warrior begins with empty hands.
export const START = { wakes: 'You wake by the city, where you began.', lies: [{ x: 191, y: 157, holds: { weapon: 'hatchet' } }] }

export const LIFE = {
  mountain: {
    places: [
      { id: 'fire', kind: 'way', title: 'The first fire', at: [232, 447], stand: [234, 446], who: [], fire: [229, 448], blue: true, wakes: 'You wake by the first fire.' },
      { id: 'stone', kind: 'way', title: 'The leaning stone', at: [242, 299], stand: [247, 302], who: [], fire: [246, 299], blue: true, wakes: 'You wake by the fire at the leaning stone.' },
      { id: 'graves', kind: 'camp', title: 'The old graves', at: [160, 223], stand: [173, 223], roam: 4, chest: [160, 220], holds: { rung: 2 },
        who: [['ghost-1', 157, 223], ['ghost-2', 163, 224]] },
      { id: 'mine', kind: 'camp', title: 'The mine', at: [325, 302], stand: [312, 297], roam: 5, chest: [326, 300], holds: { ring: 'miser' },
        who: [['spider-1', 325, 303, { great: true }], ['bat-1', 321, 303], ['bat-2', 328, 305], ['bat-3', 322, 306], ['bat-4', 328, 306]] },
      { id: 'keep', kind: 'camp', title: 'The old keep', at: [160, 381], stand: [173, 374], roam: 5, chest: [161, 377], holds: { shield: 'tower' }, fire: [158, 383], wakes: 'You wake by the fire in the old keep.',
        who: [['guard-1', 160, 380, { great: true }], ['guard-2', 154, 382], ['guard-3', 165, 383], ['guard-4', 157, 387], ['guard-5', 161, 384]] },
      { id: 'outpost', kind: 'camp', title: 'The trolls\' outpost', at: [312, 363], stand: [301, 372], roam: 5, chest: [313, 359], holds: { rung: 2 }, fire: [312, 365], wakes: 'You wake by the fire at the trolls\' outpost.',
        who: [['mohkale-1', 308, 365], ['mohkale-2', 316, 365], ['louhija-1', 312, 362]] },
      { id: 'hermit', kind: 'friend', title: 'The hermit', at: [160, 321], stand: [163, 323], who: [['hermit-1', 160, 322]], fire: [161, 325], blue: true, wakes: 'You wake by the hermit\'s fire.' },
      { id: 'wolves', kind: 'camp', title: 'The wolves\' camp', at: [90, 307], stand: [105, 304], roam: 5, chest: [91, 303], holds: { head: 'wolf' },
        who: [['wolf-1', 90, 306, { great: true }], ['wolf-2', 86, 309], ['wolf-3', 94, 308], ['wolf-4', 91, 311]] },
      { id: 'smelter', kind: 'walk', title: 'The smelter', at: [90, 217], stand: [103, 217], chest: [88, 219], holds: { boots: 'ember' }, who: [['ogre-1', 92, 220, { great: true }]] },
      { id: 'ogre', kind: 'find', title: 'The ogre\'s camp', at: [84, 155], stand: [97, 159], chest: [85, 153], holds: { boots: 'clogs' }, fire: [82, 157], bed: [85, 158], of: 'mountain/smelter/ogre-1', wakes: 'You wake by the ogre\'s fire.', who: [] },
      { id: 'warband', kind: 'camp', title: 'The warband', at: [318, 217], stand: [333, 210], roam: 6, chest: [320, 212], holds: { armor: 'trophy' }, fire: [317, 216], wakes: 'You wake by the warband\'s fire.',
        who: [['rumpali-1', 318, 214], ['mohkale-1', 313, 216], ['mohkale-2', 321, 216], ['louhija-1', 319, 220]] },
      { id: 'quarry', kind: 'camp', title: 'The quarry', at: [160, 157], stand: [170, 164], roam: 5, chest: [158, 152], holds: { weapon: 'maul' }, fire: [161, 158], wakes: 'You wake by the fire in the quarry.',
        who: [['louhija-1', 156, 157], ['louhija-2', 164, 156], ['mohkale-1', 159, 160]] },
      { id: 'hall', kind: 'seat', title: 'The Mountain King', at: [407, 318], stand: [393, 310], roam: 8, chest: [410, 318], holds: { head: 'horned' }, fire: [404, 327], wakes: 'You wake by the fire in the King\'s hall.',
        who: [['vuorenkuningas-1', 407, 319], ['rumpali-1', 405, 321], ['mohkale-1', 412, 322], ['mohkale-2', 407, 323]] },
      { id: 'shrine', kind: 'rest', title: 'The shrine', at: [410, 363], stand: [413, 367], who: [], fire: [413, 363], blue: true, wakes: 'You wake by the fire at the shrine.' },
      { id: 'barrow', kind: 'camp', title: 'The barrow', at: [84, 389], stand: [75, 381], roam: 5, chest: [85, 386], holds: { weapon: 'scythe' },
        who: [['ghost-1', 84, 388, { great: true, hp: 18 }], ['ghost-2', 79, 391], ['ghost-3', 89, 391], ['ghost-4', 84, 392]] },
      { id: 'statue', kind: 'find', title: 'The lone statue', at: [412, 239], stand: [414, 245], chest: [412, 242], holds: { rung: 3 }, bites: true, who: [] },
      { id: 'church', kind: 'camp', title: 'The giants\' church', at: [330, 153], stand: [324, 161], roam: 6, chest: [333, 151], holds: { head: 'fool' }, who: [['klovni-1', 329, 153]] },
      { id: 'den', kind: 'camp', title: 'The den', at: [408, 159], stand: [404, 151], roam: 6, chest: [408, 156], holds: { armor: 'bearskin' },
        who: [['bear-1', 408, 160, { great: true }], ['wolf-1', 404, 162], ['wolf-2', 412, 162]] },
      { id: 'stones', kind: 'camp', title: 'The standing stones', at: [222, 151], stand: [237, 146], roam: 5, chest: [222, 148], holds: { armor: 'runecloak' },
        who: [['wizard-1', 222, 153], ['ghost-1', 218, 155], ['ghost-2', 226, 156]] },
      { id: 'bowl', kind: 'end', title: 'Louhi\'s lock', at: [224, 234], stand: [224, 241], who: [['pohjanvahti-1', 224, 233]] },
    ],
    way: [['bat-1', 243, 425], ['wolf-1', 266, 338], ['bat-2', 220, 252]],
    beasts: [['deer-1', 248, 366], ['deer-2', 261, 380], ['deer-3', 230, 313], ['boar-1', 226, 402], ['boar-2', 253, 401], ['mouse-1', 243, 440], ['mouse-2', 213, 262]],
  },

  marsh: {
    places: [
      { id: 'birch', kind: 'way', title: 'The bitten birch', at: [344, 248], stand: [346, 247], who: [], fire: [350, 244], blue: true, wakes: 'You wake by the fire at the bitten birch.' },
      { id: 'still', kind: 'camp', title: 'The still in the reeds', at: [315, 299], stand: [321, 291], roam: 4, chest: [316, 302], holds: { boots: 'bog' }, fire: [315, 297], wakes: 'You wake by the fire at the still.',
        who: [['pullopete-1', 313, 298], ['guard-1', 311, 300], ['guard-2', 318, 301]] },
      { id: 'vipers', kind: 'camp', title: 'The vipers\' point', at: [294, 197], stand: [307, 188], roam: 3, chest: [294, 201], holds: { weapon: 'fang' }, who: [['kyy-1', 294, 197], ['kyy-2', 292, 194], ['kyy-3', 295, 200]] },
      { id: 'thieves', kind: 'camp', title: 'The thieves\' den', at: [247, 150], stand: [234, 148], roam: 3, chest: [252, 151], holds: { head: 'mask' }, fire: [247, 148], wakes: 'You wake by the fire in the thieves\' den.',
        who: [['noita-1', 247, 150], ['para-1', 245, 152], ['para-2', 249, 150]] },
      { id: 'stacks', kind: 'find', title: 'Behind the peat stacks', at: [213, 112], stand: [213, 114], who: [], lies: [['potion-1', 210, 112]] },
      { id: 'pines', kind: 'camp', title: 'The spiders\' pines', at: [217, 174], stand: [205, 176], roam: 3, chest: [219, 173], holds: { wand: 'bramblewand' },
        who: [['spider-1', 216, 174], ['spider-2', 214, 175], ['bat-1', 218, 172], ['bat-2', 217, 176]] },
      { id: 'shrine', kind: 'rest', title: 'The sunken shrine', at: [125, 180], stand: [127, 187], who: [], fire: [125, 184], blue: true, wakes: 'You wake by the fire at the sunken shrine.' },
      { id: 'wallow', kind: 'find', title: 'The boars\' wallow', at: [163, 225], stand: [163, 232], chest: [160, 229], holds: { rung: 2 }, who: [['boar-1', 163, 225], ['boar-2', 165, 228], ['boar-3', 162, 222], ['boar-4', 160, 226]] },
      { id: 'chest', kind: 'find', title: 'The church\'s chest', at: [106, 251], stand: [112, 251], chest: [106, 251], holds: { rung: 3 }, bites: true, who: [] },
      { id: 'graves', kind: 'camp', title: 'The graves over the water', at: [182, 259], stand: [190, 257], roam: 2, chest: [183, 257], holds: { weapon: 'leechblade' }, fire: [177, 264], afar: true, wakes: 'You wake by the fire among the graves.',
        who: [['ghost-1', 182, 260, { great: true, hp: 16 }], ['ghost-2', 179, 262], ['ghost-3', 184, 262]] },
      { id: 'hut', kind: 'friend', title: 'The hunter\'s hut', at: [168, 302], stand: [170, 299], roam: 1, who: [['villager-1', 169, 304, { trades: 'marsh_hunter' }]], fire: [166, 302], blue: true, wakes: 'You wake by the hunter\'s fire.' },
      { id: 'faces', kind: 'find', title: 'Past the stone faces', at: [256, 305], stand: [253, 305], who: [], lies: [['mushroom-1', 257, 306], ['mushroom-2', 255, 308], ['herring-1', 258, 302]] },
      { id: 'statue', kind: 'camp', title: 'The cupper\'s statue', at: [275, 265], stand: [268, 274], roam: 1, chest: [274, 266], holds: { ring: 'moon' }, who: [['kuppari-1', 274, 265], ['kyy-1', 273, 267], ['kyy-2', 273, 265]] },
      { id: 'coven', kind: 'camp', title: 'The coven', at: [204, 229], stand: [218, 221], roam: 4, chest: [201, 229], holds: { wand: 'sleepwand' }, fire: [204, 230], wakes: 'You wake by the witches\' fire.',
        who: [['noita-1', 204, 228], ['kuppari-1', 202, 231], ['para-1', 206, 226], ['para-2', 207, 231], ['kyy-1', 206, 223], ['kyy-2', 205, 234]] },
      { id: 'sabbath', kind: 'seat', title: 'Syöjätär\'s sabbath', at: [250, 203], stand: [260, 218], roam: 6, chest: [252, 200], holds: { head: 'circlet' }, fire: [250, 205], wakes: 'You wake by Syöjätär\'s fire.',
        who: [['syojatar-1', 250, 202], ['kuppari-1', 246, 204], ['noita-1', 254, 204]] },
      { id: 'pond', kind: 'end', title: 'The pike\'s pond', at: [223, 238], stand: [232, 238], who: [['hauki-1', 220, 238, { scars: true, hp: 5 }]] },
    ],
    way: [['kyy-1', 382, 248], ['para-1', 280, 153, { of: 'marsh/thieves/noita-1', den: [245, 148] }], ['kyy-2', 175, 184], ['para-2', 139, 254, { of: 'marsh/coven/noita-1', den: [206, 229] }]],
    beasts: [['boar-1', 331, 240], ['boar-2', 284, 168], ['boar-3', 205, 150], ['boar-4', 150, 214], ['boar-5', 238, 284], ['mouse-1', 366, 251], ['mouse-2', 188, 287]],
  },

  strand: {
    places: [
      { id: 'boats', kind: 'friend', title: 'The seal folk\'s landing', at: [262, 173], stand: [267, 168], tribe: 'norpat', fire: [262, 174], blue: true, wakes: 'You wake by the seal folk\'s fire.',
        wares: [['potion-1', 259, 175], ['herring-1', 260, 175], ['arrows-1', 261, 175]], who: [['norppakauppias-1', 260, 173], ['norppalaulaja-1', 263, 171], ['norppavahti-1', 266, 174]] },
      { id: 'whale', kind: 'camp', ebb: 1, title: 'The whale', at: [357, 205], stand: [343, 206], ground: 9, chest: [356, 207], holds: { ring: 'breath' },
        who: [['rantarapu-1', 361, 207], ['rantarapu-2', 358, 203], ['rantarapu-3', 360, 205], ['rantarapu-4', 360, 210]] },
      { id: 'court', kind: 'seat', ebb: 2, title: 'The walrus\'s court', at: [409, 282], stand: [396, 280], tribe: 'norpat', ring: [409, 282, 5],
        who: [['mursu-1', 409, 275], ['kumistin-1', 414, 277], ['norppavahti-1', 403, 280], ['norppavahti-2', 415, 281], ['norppalaulaja-1', 402, 284]] },
      { id: 'wreckers', kind: 'camp', ebb: 2, title: 'The wreckers', at: [300, 331], stand: [315, 322], roam: 4, ground: 11, chest: [303, 329], holds: { ranged: 'repeater' }, fire: [300, 331], wakes: 'You wake by the wreckers\' fire.',
        who: [['guard-1', 296, 331], ['guard-2', 304, 331], ['guard-3', 299, 333], ['guard-4', 299, 329]] },
      { id: 'tower', kind: 'way', ebb: 3, title: 'The beacon tower', at: [122, 230], stand: [124, 239], who: [], fire: [125, 234], blue: true, wakes: 'You wake by the fire under the beacon tower.' },
      { id: 'gate', kind: 'find', ebb: 4, title: 'The white gate', at: [112, 312], stand: [113, 317], who: [], lies: [['rimeblade-1', 112, 313, { weapon: 'rimeblade' }]], rise: [['ghost-1', 112, 308], ['ghost-2', 117, 316], ['ghost-3', 108, 316]] },
      { id: 'oldcrab', kind: 'camp', ebb: 4, title: 'The old crab', at: [65, 297], stand: [80, 295], chest: [62, 296], holds: { ring: 'glass' },
        who: [['rantarapu-1', 65, 297, { great: true }], ['rantarapu-2', 62, 299], ['rantarapu-3', 64, 293]] },
      { id: 'spit', kind: 'find', ebb: 4, title: 'The salt spit', at: [162, 365], stand: [167, 365], who: [], lies: [['herring-1', 161, 365], ['potion-1', 163, 365], ['herring-2', 162, 366]] },
      { id: 'captain', kind: 'walk', ebb: 5, title: 'The drowned captain', at: [312, 269], stand: [297, 277], chests: [[309, 266], [312, 265], [315, 266]], deals: [{ shield: 'mirror' }, { rung: 4 }, { rung: 3, bites: true }],
        round: [
          [312, 268, 14], [304, 275, 14], [306, 283, 14], [302, 287, 14], [305, 284, 14], [296, 283, 14], [286, 283, 14], [281, 274, 14], [273, 265, 14],
          [267, 256, 10], [274, 264, 10], [280, 273, 10], [288, 281, 10], [292, 276, 10], [290, 268, 10], [284, 259, 10], [277, 255, 14], [285, 249, 14], [294, 241, 14], [302, 236, 14],
          [308, 239, 5], [301, 235, 5], [297, 227, 5], [296, 218, 5], [296, 209, 5], [296, 218, 5], [296, 226, 5], [296, 235, 5], [298, 243, 5], [306, 252, 5], [309, 260, 5],
        ], who: [['ghost-1', 312, 268, { great: true, hp: 24 }], ['ghost-2', 307, 271], ['ghost-3', 318, 270], ['ghost-4', 314, 272]] },
      { id: 'runnel', kind: 'find', ebb: 5, title: 'The dry runnel', at: [203, 216], stand: [203, 224], chest: [203, 214], holds: { rung: 3 }, who: [['rantarapu-1', 200, 218], ['rantarapu-2', 207, 215]] },
      { id: 'pier', kind: 'end', ebb: 4, title: 'The long pier', at: [207, 352], stand: [200, 352], lairs: [[208, 352], [206, 350], [206, 354], [202, 350], [202, 354]], who: [['ikuturso-1', 208, 352]] },
    ],
    way: [['rantarapu-1', 291, 177, { ebb: 1 }], ['rantarapu-2', 336, 294, { ebb: 2 }], ['rantarapu-3', 246, 289, { ebb: 3 }], ['rantarapu-4', 147, 251, { ebb: 3 }], ['rantarapu-5', 137, 317, { ebb: 4 }]],
    beasts: [],
    shore: [['herring-1', 278, 163, 1], ['herring-2', 311, 197, 1], ['herring-3', 332, 205, 1], ['herring-4', 360, 231, 2], ['herring-5', 352, 283, 2], ['herring-6', 324, 301, 2], ['herring-7', 279, 306, 3], ['herring-8', 216, 280, 3],
      ['herring-9', 141, 252, 3], ['herring-10', 103, 274, 4], ['herring-11', 157, 324, 4], ['herring-12', 184, 337, 4], ['herring-13', 222, 274, 5], ['herring-14', 231, 239, 5], ['herring-15', 244, 212, 5]],
  },
}

// The named things of the three regions. Each lies in one place and nowhere else on this map, so no roll here gives
// one of them; nor the Wand of Trading Places, which would carry the party over the marsh's water.
export const NAMED = new Set([
  'ring:miser', 'shield:tower', 'head:wolf', 'boots:ember', 'boots:clogs', 'armor:trophy', 'weapon:maul', 'head:horned', 'weapon:scythe', 'head:fool', 'armor:bearskin', 'armor:runecloak',   // the mountain
  'boots:bog', 'weapon:fang', 'head:mask', 'wand:bramblewand', 'weapon:leechblade', 'ring:moon', 'wand:sleepwand', 'head:circlet',   // the marsh
  'ring:breath', 'ranged:repeater', 'weapon:rimeblade', 'ring:glass', 'shield:mirror',   // the strand
  'wand:swapwand',
])
