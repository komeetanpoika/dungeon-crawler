// Champions: a mark any eligible monster can carry (systems/champion.js).
// Every champion number lives here.
export const CHAMPION = {
  hp: 4,                // times its kind's health
  damage: 2,            // times the damage it deals (read where the blow lands)
  scale: 1.4,           // times its drawn size
  leash: 10,            // tiles from home it will chase before it turns back
  leashBack: 3,         // tiles from home at which a returning champion wakes again
  wanderPatrol: 16,     // tiles: the wide patrol of a champion that roams
  campOdds: { 2: 0.35, 3: 0.5, 4: 0.65 },   // by danger tier, a camp's chance of a champion
  wanderOdds: 0.12,     // a piece's chance of a roaming champion
  wanderApart: 12,      // tiles a roaming champion keeps from the piece's main thing (mx, my)
  rushFrom: 3,          // Dungeon Rush depth from which a floor holds one (one champion a floor)
  purse: [10, 20],      // coins it drops, from and to
  glow: '#f5c542',      // the gold glow drawn under it
  bar: { tiles: 1.5, rim: '#8a6a1c' },   // its health bar: width in tiles, rim colour
  kinds: {},            // per-kind overrides of hp, damage and scale, by species or type
  eligible: {
    kinds: ['guard', 'pullopete', 'rappeluu', 'boarhound', 'podeboo', 'manticore', 'ogre', 'keisariskorpioni'],
    spiders: ['medium', 'strong'],   // the old spiders worth a mark
    species: ['wolf', 'bear', 'jackal'],   // hostile animals only
  },
}
