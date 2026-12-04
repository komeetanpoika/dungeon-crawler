// The dragon boss's tuning: every number of the fight in one place.
// systems/dragonboss.js runs the fight from these and the renderers draw the
// warnings (the cone, the lane, the rings) from the same numbers, so a warning
// on the floor is the size of what it warns of. Distances are px at the 32 px
// tile, times are seconds, angles radians.
const T = 32

export const DRAGON = {
  // (Measured over twelve seeded fights in a lair-sized room: a scripted hero
  // who dodges everything and wastes no opening kills it in about 37 s, taking
  // under one damage; one who never dodges does it no harm at all.)
  // (60 alone; 80 since the party of three can all hurt it: a guess, to be played)
  hp: 80,
  // The share of its life at which the second and the third phase begin.
  phaseAt: [0.65, 0.3],

  // Per phase: how fast the body turns and walks, the pause between attacks
  // (a random time between the two), how long the hero may stand against the
  // body before the wings throw him off, and a multiplier on every wind-up.
  phases: {
    1: { turn: 0.9, speed: 52, cooldown: [1.3, 1.9], crowd: 1.2, wind: 1 },
    2: { turn: 1.1, speed: 62, cooldown: [1.0, 1.5], crowd: 1.0, wind: 0.9 },
    3: { turn: 1.3, speed: 72, cooldown: [0.7, 1.1], crowd: 0.8, wind: 0.8 },
  },

  wakeRange: 12 * T,       // the hero this near wakes it
  engageRange: 16 * T,     // further off than this it only follows: no attack is begun
  keepDist: 5.4 * T,       // it walks until the hero is this near its centre: the head's reach
  headYaw: 1.0,            // how far the head turns off the body's line
  frontArc: 1.3,           // the hero within this of the facing is in front (bite, breath, charge)
  rearArc: 1.5,            // beyond this he is behind or beside the haunch: the tail's

  // What a blade does, by how the dragon is holding itself (guardOf in
  // systems/dragon-rig.js). 0 is a glance off the scales.
  //   up    on guard: scales turn every blow, the head's too
  //   fire  breathing: the neck is stretched out bare behind the flames
  //   open  spent after an attack the hero got out of the way of: head and neck are soft
  //   down  stunned at a wall or winded from a landing: all of it is soft
  //   roar  mid-roar: nothing bites
  //   busy  mid-attack on another member of the party: its neck is bare to
  //         whoever it is not attacking (merged into the row above by the
  //         larger number; systems/dragonboss.js busyFor)
  // So alone, damage is only ever done in the moments the hero earned by
  // dodging; in the party, also while it is busy with someone else.
  // (Measured with a scripted hero who stands at the mouth and swings without
  // ever moving: with head: 1 on guard he won in 21 s on two potions.)
  strike: {
    up:   { head: 0, neck: 0, core: 0, tail: 0 },
    fire: { head: 0, neck: 1, core: 0, tail: 0 },
    open: { head: 2, neck: 2, core: 0, tail: 0 },
    down: { head: 2, neck: 2, core: 1, tail: 1 },
    roar: { head: 0, neck: 0, core: 0, tail: 0 },
    busy: { head: 0, neck: 1, core: 0, tail: 0 },
  },
  // Seconds the neck stays bare to the others after an attack on its target
  // ends, so a shot already in the air when it ended still counts.
  busyGrace: 0.5,

  // An attack that connects leaves no opening: a bite or a charge that reached
  // the hero (even one his shield turned), or fire that burned him for
  // `denyAt` or more, ends in a short `recover` on guard.
  // (`knock` is what systems/knockback.js is asked for; at 60 frames a second
  // its slide runs about 1.37 times that, so 3 tiles asked is 4 thrown.)
  // (commit: the share of the wind-up, counted from its end, in which the head no longer follows the hero)
  // (vary: the wind-up is this many times `wind`, picked between the two
  // each bite; again: by phase, the chance a bite that missed snaps again
  // after a quicker `againWind`: the opening comes after the second)
  bite:   { reach: 2.2 * T, wind: 0.5, commit: 0.6, strike: 0.14, pad: 0.25 * T, damage: 3, knock: 1.6 * T, spent: 0.95, recover: 0.5,
            vary: [0.75, 1.25], again: { 1: 0.35, 2: 0.5, 3: 0.65 }, againWind: 0.3 },
  // The head swipe: up close it may sweep the head sideways instead of
  // biting (`chance`). The head cocks `cock` radians past the hero to the far
  // side, then swings back through him to `through` past him on the near
  // side; the head and the end of the neck strike whoever they pass (a short
  // arc round its target, not the whole front). A step aside does not clear
  // it: backing off does.
  swipe:  { chance: 0.4, wind: 0.5, swing: 0.28, cock: 0.9, through: 0.5, pad: 0.2 * T, damage: 3, knock: 2 * T, spent: 0.9, recover: 0.5 },
  breath: { wind: 0.8, cone: 1.2, sweep: 1.7, sweepArc: 0.85, dps: 3, track: 0.55, spent: 1.2,
            sweepChance: 0.6, scorchEvery: 0.15, denyAt: 2, recover: 0.6 },
  lash:   { reach: 7.2 * T, wind: 0.45, swing: 0.36, cock: 1.2, through: 2.4, damage: 3, knock: 2.2 * T, recover: 0.5 },
  buffet: { radius: 3.5 * T, crowdRadius: 3.3 * T, wind: 0.55, beat: 0.3, damage: 1, knock: 3 * T, recover: 0.45 },
  charge: { wind: 0.9, lock: 0.3, speed: 11 * T, max: 16 * T, minDist: 6.5 * T, chance: 0.55,
            width: 3 * T, damage: 4, knock: 2.2 * T, stun: 2.2, skid: 0.9 },
  roar:   { time: 1.3, shoveAt: 0.25, radius: 6 * T, knock: 2.6 * T },
  flight: { every: 18, takeoff: 0.9, gust: 4 * T, gustKnock: 1.8 * T, speed: 8.5 * T, past: 6 * T,
            hover: 1.7, hoverSpeed: 5 * T, lock: 0.6, dive: 0.3, burnEvery: 0.5 * T, burnRadius: 1.3 * T,
            slamRadius: 3.4 * T, slamDamage: 4, slamKnock: 3 * T, winded: 1.8 },
}
