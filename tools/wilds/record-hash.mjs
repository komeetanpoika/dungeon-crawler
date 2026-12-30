// One value, one hash, whatever order it was put together in: to tell whether
// two records (a Wilds piece, a stored map) are the same through and through.
//
// The value is written one way only: an object's keys in order and those that
// are undefined left out, a Map and a Set by their sorted entries, a typed
// array as an array, and an object met again as the place it was first met (so
// a record may hold itself, and one thing held twice is not two things alike).
// A function cannot be written down; it is refused, not passed over.
import { createHash } from 'node:crypto'

export function hashRecord(value) {
  const h = createHash('sha1')
  let text = ''
  write(value, s => { if ((text += s).length > 1 << 16) { h.update(text); text = '' } }, new Map())
  return h.update(text).digest('hex')
}

function write(v, out, seen) {
  switch (typeof v) {
    case 'string': return out(JSON.stringify(v))
    case 'number': case 'boolean': case 'undefined': return out(String(v))
    case 'object': break
    default: throw new TypeError(`hashRecord: a ${typeof v} cannot be written down`)
  }
  if (v === null) return out('null')
  const place = seen.get(v)
  if (place !== undefined) return out(`@${place}`)
  seen.set(v, seen.size)
  if (Array.isArray(v) || ArrayBuffer.isView(v)) {
    out('[')
    for (let i = 0; i < v.length; i++) { write(v[i], out, seen); out(',') }
    return out(']')
  }
  if (v instanceof Map || v instanceof Set) {
    out(v instanceof Map ? 'map{' : 'set{')
    for (const [key, held] of sorted(v)) {
      write(key, out, seen)
      if (v instanceof Map) { out(':'); write(held, out, seen) }
      out(',')
    }
    return out('}')
  }
  out('{')
  for (const key of Object.keys(v).sort()) {
    if (v[key] === undefined) continue
    out(`${JSON.stringify(key)}:`)
    write(v[key], out, seen)
    out(',')
  }
  out('}')
}

// a Map's or a Set's entries by how their keys are written
function sorted(v) {
  const textOf = key => { let s = ''; write(key, t => { s += t }, new Map()); return s }
  return [...v.entries()].map(e => [textOf(e[0]), e]).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([, e]) => e)
}
