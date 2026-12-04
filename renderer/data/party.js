// The party of three: the Warrior, the Archer and the Mage as three bodies,
// one driven by the player, the others following (systems/party.js). Plain
// data. Distances are in tiles unless a line says otherwise.
export const PARTY = {
  order: ['melee', 'ranged', 'magic'],                        // the members by class key, in the order the switch key walks them
  names: { melee: 'Warrior', ranged: 'Archer', magic: 'Mage' }, // what each class key is called on screen
  slotBack: 1.5,     // how far behind the driven member's facing a follower's slot is
  slotSide: 1,       // with two followers, how far to the driven member's left and right their slots are
  slotReach: 3,      // path steps: a slot tile farther than this from the driven member by path is not taken (never one across a wall)
  startFollow: 1,    // a standing follower sets off once its slot is farther than this
  stopFollow: 0.35,  // a walking follower stops once its slot is nearer than this
  slotField: 6,      // path steps: a follower this near its slot by path walks down the slot's own field, not the driven member's
  sprintPast: 5,     // a follower farther than this from the driven member sprints
  seatPast: 16,      // a follower farther than this from the driven member is set down beside them
  seatLost: 3,       // seconds a follower may go stuck or without a path before it is set down
  stuckSpeed: 10,    // px per second: a walking follower slower than this counts as stuck (a rate, so the frame rate does not matter)
  deadZone: 4,       // px: no push on an axis while the steering target is this near on it
  glide: 0.2,        // seconds the camera takes to glide onto the member the player switches to
  fieldReach: 20,    // path steps: how far from the driven member the followers' flow field reaches
  cheatArrows: 20,   // arrows the `party` cheat puts in an empty quiver
  joinArrows: 10,    // arrows a joining Archer brings into an empty quiver
  join: {            // the toast when a class joins: title and lines (placeholders)
    ranged: { title: 'The ranger joins you', lines: ['"Free at last. My bow is yours."', 'Shift hands control on.'] },
    magic: { title: 'A wizard joins you', lines: ['"I saw what you saw. I walk with you."', 'Shift hands control on.'] },
  },
  // the toast, once, on the load where an old save's coat or robe brought members in (v10's joinedNews; placeholders; {who}: "The Archer and the Mage")
  joinNews: { title: 'Your companions are with you', one: '{who} walks with you now.', many: '{who} walk with you now.', after: 'Shift hands control on.' },
  captiveNear: 2,    // tiles (Chebyshev) from the boss: the nearest a captive is bound
  captiveFar: 4,     // tiles (Chebyshev) from the boss: the farthest a captive is bound
  captiveBound: 'Not while the beast still lives.',  // what the driven member thinks at a captive whose keeper still lives
  captiveCue: 'Someone is bound here — free them.',  // a line of the boss-falls toast (or the banner) when the cave holds a captive (placeholder)
  captiveWaiting: 'Someone is still bound here.',    // the banner on entering a cleared cave whose captive is still bound (placeholder)
  puff: { dur: 0.25, radius: 10, color: '#e5e7eb' },  // the puff where a follower is set down: seconds, px it grows to, colour
  aimSight: 9,       // tiles: an enemy picks among the members this near and in its line of sight
  aimDrop: 14,       // tiles: an enemy drops a target farther than this
  aimLost: 3,        // seconds a target may be out of an enemy's sight before it is dropped
  aimEvery: 0.25,    // seconds between an enemy's looks for whom to go for
  wakeAfter: 2,      // seconds out of a fight before the fainted wake
  fightReach: 12,    // tiles: a foe that noticed the party this near a conscious member keeps it in a fight
  blowMemory: 3,     // seconds a blow dealt or taken keeps the party in a fight
  // the helpers' brain (systems/party-brain.js)
  leash: 8,          // tiles: a foe farther than this from the driven member is not taken on, and a helper farther than this comes back
  leashBack: 1,      // tiles: a helper out of a fight takes one on only this far inside the leash (it and the foe), and walks to fight only where a path stays this far inside it
  swingReach: 1.1,   // tiles: a Warrior this near a foe swings
  keepMin: 4,        // tiles: the nearest an Archer (and a bolt Mage) stands to a foe
  keepMax: 6,        // tiles: the farthest an Archer (and a bolt Mage) stands from a foe
  blastSafe: 3,      // tiles: a Mage casts no fireball at a foe this near
  wardNear: 2,       // tiles: a Mage raises the Ward when a foe is this near
  align: 8,          // px: how far off a foe's row or column still counts as lined up
  reserve: 0.25,     // share of the stamina tank a helper keeps back
  repath: 0.25,      // seconds between a helper's path searches
  shieldRange: 2,    // tiles: a winding-up foe this near and in front makes a helper raise its shield
  // against the dragon boss (systems/party-dragon.js)
  dodgeReact: 0.2,   // seconds a dragon's wind-up has run before a helper steps out of it
  dodgeMargin: 0.6,  // tiles past an attack's reach a helper still counts itself in it
  dragonKeep: 0.75,  // tiles an Archer or a Mage keeps beyond the dragon's wings and its bite
  struggleEvery: 0.15, // seconds between a held helper's struggles
  freeShot: { damage: 1, cooldown: 1.2, speed: 200, color: '#a8a29e', shape: 'stone' },  // the helpers' shot that needs no ammo: damage, seconds between shots, px per second, colour, shape
  helperPace: 0.5,   // how fast a helper's attack timers count down, against real time: half, so the driven member lands more of every fight
  // monster types that go only for the driven member: the tales', the Sampo's and the tribes' story creatures (the desert's are ordinary foes)
  storyTypes: ['kivihiisi', 'hirvi', 'nakki', 'maahinen', 'sammunut', 'mursu', 'kumistin', 'louhi', 'hauki', 'ikuturso', 'pohjanvahti', 'para', 'norppakauppias', 'norppalaulaja', 'norppavahti'],
}
