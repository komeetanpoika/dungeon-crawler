// game.js needs a page and cannot be imported by a test. This takes functions out of its text by name, with whatever
// of its imports, constants and other functions they use, and hands them back ready to be called: a test then runs
// the game's own code and no copy of it.
//
// `world` holds what the test has to give: `state`, `runMode` and the like, read and written anew at every call, and
// stand-ins for functions that need a page. `cuts` are stretches of a long function made into one of their own:
// { name: [parameters, the text it begins with, the text that comes after it] }.
import { readFileSync } from 'node:fs'

const GAME = new URL('../../renderer/game.js', import.meta.url), SRC = readFileSync(GAME, 'utf8')

const IMPORTS = new Map()   // name → [module, the name it has there]
for (const [, list, from] of SRC.matchAll(/^import \{([^}]*)\} from '([^']+)'/gm)) {
  for (const part of list.split(',')) { const [there, here] = part.trim().split(/\s+as\s+/); if (there) IMPORTS.set(here ?? there, [from, there]) }
}
// a function, constant or variable of its own: from the line that begins it to the one that closes it
function own(name) {
  const at = SRC.match(new RegExp(`^(?:(?:async )?function ${name}\\(|(?:const|let) ${name}\\s*=)`, 'm'))?.index ?? -1
  if (at < 0) return null
  const line = SRC.slice(at, SRC.indexOf('\n', at)), open = line.replace(/\/\/.*$/, '').trimEnd().at(-1), close = { '{': '}', '[': ']', '(': ')' }[open]
  if (close) return SRC.slice(at, SRC.indexOf('\n', SRC.indexOf(`\n${close}`, at) + 1))
  // (or, one that runs on over some lines, to where all its brackets are closed)
  let end = at + line.length
  for (const left = () => [...bare(SRC.slice(at, end))].reduce((n, c) => n + ('([{'.includes(c) ? 1 : ')]}'.includes(c) ? -1 : 0), 0); left() > 0;) end = SRC.indexOf('\n', end + 1)
  return SRC.slice(at, end)
}
const bare = text => text.replace(/\/\/.*$/gm, '').replace(/'(?:[^'\\\n]|\\.)*'/g, "''").replaceAll('...', ' ')
const wordsOf = text => new Set([...bare(text).matchAll(/(?<![.\w$])([A-Za-z_$][\w$]*)/g)].map(m => m[1]))

export async function gameParts(names, world, cuts = {}) {
  const parts = new Map(), imported = {}, todo = [...names]
  for (const [name, [params, from, to]] of Object.entries(cuts)) {
    const a = SRC.indexOf(from), b = SRC.indexOf(to, a)
    if (a < 0 || b < 0 || SRC.indexOf(from, a + 1) >= 0) throw new Error(`game.js: the stretch for ${name} is not where it was`)
    parts.set(name, `function ${name}(${params}) {\n${SRC.slice(a, b)}\n}`)
    todo.push(...wordsOf(parts.get(name)))
  }
  for (const name of todo) {   // (it grows as it goes)
    if (name in world || name in imported || parts.has(name)) continue
    if (IMPORTS.has(name)) {
      const [from, there] = IMPORTS.get(name)
      imported[name] = (await import(new URL(from, GAME)))[there]
    } else {
      const text = own(name)
      if (text) { parts.set(name, text); todo.push(...wordsOf(text)) }
      else if (names.includes(name)) throw new Error(`game.js has no ${name}`)
    }
  }
  // (in the order they stand in there, for a constant that needs another. What `new Function` makes is not strict, so
  // `with` may stand in it: `state` is looked up in `world` each time)
  const wanted = [...names, ...Object.keys(cuts)], texts = [...parts.values()].sort((a, b) => SRC.indexOf(a) - SRC.indexOf(b))
  return new Function('imported', 'world', `with (imported) with (world) {\n${texts.join('\n')}\nreturn { ${wanted.join(', ')} }\n}`)(imported, world)
}
