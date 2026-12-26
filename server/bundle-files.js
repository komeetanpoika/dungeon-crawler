// The web bundle's files as the server takes them (tools/web-server.mjs): the
// page tools/web-bundle.mjs rewrote, the bundle it names, and that bundle's
// .gz. Used whole or not at all: a page whose bundle is missing would load
// nothing, so it is refused and the server serves the files build instead.
import * as fs from 'node:fs'
import * as path from 'node:path'

// { files: { name: Buffer }, name } from a map of everything built; throws when
// the page or the bundle it names is missing. A stray older bundle is left out.
export function checkedBundle(built) {
  if (!built['index.html']) throw new Error('no index.html')
  const name = String(built['index.html']).match(/<script type="module" src="(bundle-[0-9A-Za-z]+\.js)"/)?.[1]
  if (!name) throw new Error('index.html names no bundle')
  if (!built[name]) throw new Error(`index.html names ${name}, which is missing`)
  const files = { 'index.html': built['index.html'], [name]: built[name] }
  if (built[`${name}.gz`]) files[`${name}.gz`] = built[`${name}.gz`]
  // the Wilds' piece worker, a file of its own that the bundle asks for by name
  for (const f of Object.keys(built)) if (/^worker-[0-9A-Za-z]+\.js(\.gz)?$/.test(f)) files[f] = built[f]
  return { files, name }
}

// The same from a folder tools/web-bundle.mjs wrote (BUNDLE_DIR in the Docker image).
export const readBundleDir = dir =>
  checkedBundle(Object.fromEntries(fs.readdirSync(dir).map(name => [name, fs.readFileSync(path.join(dir, name))])))
