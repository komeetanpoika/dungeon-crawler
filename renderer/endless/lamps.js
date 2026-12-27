// The two lamps of a door of the endless wood (woods.js), and of the thicket that
// leads into it (mouth.js): out of doors by night they are what one finds it by.
// Light sources as systems/weather.js lightSources has them.
const LAMP = { r: 3.5, strength: 1, grey: false }, HANGS = { x: 20, y: 10 }   // tiles; and px in its cell (as the town's: wilds/city/fx.js)
const CELL = 32

export function doorLamps({ cave, caveEntrances }) {
  const { land } = cave ?? {}
  // (a door that is a piece of the world outside has none: crossing.js)
  const doors = land ? land.doors.filter(d => !d.form.home).map(d => ({ x: d.X - land.ox, y: d.Y - land.oy }))
    : cave ? [] : caveEntrances?.filter(e => e.endless === 'woods') ?? []
  return doors.flatMap(({ x, y }) => [-1, 1].map(side => ({ px: (x + side) * CELL + HANGS.x, py: y * CELL + HANGS.y, ...LAMP })))
}
