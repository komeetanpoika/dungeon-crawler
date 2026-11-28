// A single-file copy of the loot page (renderer/loot.html), for putting it
// somewhere the game's own files are not: the snapshot the live page builds
// as it opens (renderer/loot/data.js buildSnapshot) is baked in as JSON, the
// tiles it shows as data URIs, the page's script and stylesheet inlined. It
// is the page as the game stood when this ran, and goes stale when the
// tables change: the live page does not.
//
//   node tools/loot-page/snapshot.mjs <out.html> [--fragment]
//
// --fragment leaves out the document's own <!doctype>, <html>, <head> and
// <body> (for a host that wraps the page itself).
import * as fs from 'node:fs'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildSnapshot } from '../../renderer/loot/data.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'renderer')
const argv = process.argv.slice(2)
const out = argv.find(a => !a.startsWith('--'))
if (!out) { console.error('usage: node tools/loot-page/snapshot.mjs <out.html> [--fragment]'); process.exit(1) }
const fragment = argv.includes('--fragment')

const snap = buildSnapshot()
const names = new Set()
for (const t of Object.values(snap.things)) if (t.icon) names.add(t.icon)
for (const g of snap.gear) if (g.icon) names.add(g.icon)
for (const s of snap.shops) for (const g of s.goods) if (g.icon) names.add(g.icon)
const icons = Object.fromEntries([...names].map(n => [n, 'data:image/png;base64,' + fs.readFileSync(path.join(ROOT, 'assets/tiles', `${n}.png`)).toString('base64')]))

const css = fs.readFileSync(path.join(ROOT, 'loot/page.css'), 'utf8')
// the page's script, as a classic script: its exports become plain declarations
const js = fs.readFileSync(path.join(ROOT, 'loot/page.js'), 'utf8').replace(/^export /gm, '')
const live = fs.readFileSync(path.join(ROOT, 'loot.html'), 'utf8')
const between = (a, b) => live.slice(live.indexOf(a), live.indexOf(b) + b.length)
const header = between('<header class="top">', '</header>').replace(/\s*<a class="back"[^>]*>.*?<\/a>/, '')
const footer = between('<footer>', '</footer>')
const json = v => JSON.stringify(v).replace(/</g, '\\u003c')

const body = `<title>Loot Tables</title>
<meta name="claude:viewport-fit-sides" content="cover">
<style>
${css}</style>
${header}
<main id="app"></main>
${footer}
<script>
${js}
mount(document.getElementById('app'), ${json(snap)}, { icon: (function (icons) { return function (name) { return icons[name] } })(${json(icons)}) })
</script>
`
fs.writeFileSync(out, fragment ? body : `<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="UTF-8">\n<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n</head>\n<body>\n${body}</body>\n</html>\n`)
console.log(`wrote ${out}: ${(fs.statSync(out).size / 1024).toFixed(0)} KB, ${snap.gear.length} pieces, ${Object.keys(snap.cases).length} cases, ${names.size} tiles`)
