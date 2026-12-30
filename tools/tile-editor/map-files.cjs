// The Build tab's files, as main.cjs hands them to the editor.
//
// renderer/data/painter-maps.json holds the user's own painted maps and may
// carry work that is not committed. renderer/data/scenery-cases.json holds
// handover cases (tools/scenery-lab/handover.mjs): small ready maps the
// editor is opened on with `--editor --case <name>`. In such a session the
// painter's file is neither read nor written, whatever the page asks: the
// refusal is here, in the main process, so no slip in the page can mix a
// case into the user's map or write over it.
//   A case whose name begins `strip-` is a region's entrance being painted
// (tools/pocket/strip.mjs). It is kept in a file of its own,
// renderer/data/strip-cases.generated.json, which the repository ignores: in
// its session the handover cases are neither read nor written either.
const fs = require('fs')

// `--editor --case <name>`: the case's name, or null without it (or with a
// name that could not be a case's).
function caseNameFrom(argv) {
  if (!argv.includes('--editor')) return null
  const name = argv[argv.indexOf('--case') + 1]
  if (!argv.includes('--case') || typeof name !== 'string' || !/^[a-z0-9_-]+$/.test(name)) return null
  return name
}

// Was a case asked for at all? (`--case` with a name that could not be one
// must stop the editor, not open the painter's own maps: main.cjs)
const caseAsked = argv => argv.includes('--editor') && argv.includes('--case')

const readJson = file => { try { return JSON.parse(fs.readFileSync(file, 'utf8')) } catch { return {} } }
// Written beside the file and then put in its place, so that a save which breaks
// off (a full disk, the editor stopped in the middle) leaves what was there: a
// file cut short reads as an empty one above, and the next stroke would be saved
// over it. (The name it has meanwhile is kept out of the repository.)
function writeWhole(file, text) {
  const beside = `${file}.generated.part`
  try { fs.writeFileSync(beside, text); fs.renameSync(beside, file) } catch (e) { fs.rmSync(beside, { force: true }); throw e }
}
const writeJson = (file, data) => writeWhole(file, JSON.stringify(data, null, 2))

function makeMapFiles({ painterFile, casesFile, stripsFile, caseName = null }) {
  const cases = caseName?.startsWith('strip-') ? stripsFile : casesFile
  const refuse = () => { throw new Error(`A case session (--case ${caseName}) does not touch painter-maps.json`) }
  return {
    loadPainterMaps: () => (caseName ? refuse() : readJson(painterFile)),
    savePainterMaps: data => (caseName ? refuse() : writeJson(painterFile, data)),
    loadCases: () => readJson(cases),
    saveCases: data => writeJson(cases, data),
  }
}

module.exports = { caseNameFrom, makeMapFiles, caseAsked, writeWhole }
