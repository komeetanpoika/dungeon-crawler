// The two lamps of the thicket (mouth.js) and of a door of the endless wood: out of
// doors by night they are what one finds it by. Light sources as systems/weather.js
// lightSources has them.
const LAMP = { r: 3.5, strength: 1, grey: false }, HANGS = { x: 20, y: 10 }   // tiles; and px in its cell (as the town's: wilds/city/fx.js)
const CELL = 32
export const LAMP_POST = 'ow_prop_city_lamp_lit'
export const isLamp = cell => cell?.overlay === LAMP_POST

export function doorLamps({ cave, coves }) {
  const { land } = cave ?? {}
  // (a door that is a piece of the world outside has those that stand there: crossing.js; the wood's own has two: woods.js)
  const lamps = land ? land.doors.flatMap(({ X, Y, form }) => (form.home ? form.lamps ?? [] : [[-1, 0], [1, 0]]).map(([dx, dy]) => [X + dx - land.ox, Y + dy - land.oy]))
    : cave ? [] : (coves ?? []).flatMap(({ x, y, lamps = [] }) => lamps.map(([dx, dy]) => [x + dx, y + dy]))
  return lamps.map(([x, y]) => ({ px: x * CELL + HANGS.x, py: y * CELL + HANGS.y, ...LAMP }))
}
