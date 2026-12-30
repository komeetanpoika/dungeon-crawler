// What a registry monster leaves where it dies. A def with
// behavior.drops 'chest' (the antlion: what its earlier visitors carried)
// leaves one chest's roll, at the loot depth it was built with
// (game.js buildEntities stamps `lootDepth`), once; one marked `noRoll`
// (pocket/life.js) leaves none. Pure: the roll is passed in.
export function deathDrop(e, def, rollLoot) {
  if (!e || e.dropped || e.noRoll || !(e.hp <= 0) || def?.behavior?.drops !== 'chest') return null
  e.dropped = true
  return { kind: 'floating_pickup', contents: rollLoot(e.lootDepth ?? 1), x: e.x, y: e.y }
}

// What it carried (`e.loot`, a floating item's contents: the bundle a para
// made off with) falls where it dies, once, whatever its def leaves besides.
export function carriedDrop(e) {
  if (!e || e.lootDropped || !(e.hp <= 0) || !e.loot) return null
  e.lootDropped = true
  return { kind: 'floating_pickup', contents: e.loot, x: e.x, y: e.y }
}

// Food off a beast (behavior.leaves, { type, odds }: the shore crab's herring), so often as its odds say; asked once
// for each that dies.
export function foodDrop(e, def, rng = Math.random) {
  const food = def?.behavior?.leaves
  if (!e || e.foodAsked || !(e.hp <= 0) || !food) return null
  e.foodAsked = true
  return rng() < food.odds ? { kind: 'floating_pickup', contents: { type: food.type, count: 1 }, x: e.x, y: e.y } : null
}
