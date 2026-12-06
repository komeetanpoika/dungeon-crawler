// The Build tab's two files, as main.cjs hands them to the editor.
//
// renderer/data/painter-maps.json holds the user's own painted maps and may
// carry work that is not committed. renderer/data/scenery-cases.json holds
// handover cases (tools/scenery-lab/handover.mjs): small ready maps the
// editor is opened on with `--editor --case <name>`. In such a session the
// painter's file is neither read nor written, whatever the page asks: the
// refusal is here, in the main process, so no slip in the page can mix a
// case into the user's map or write over it.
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
const writeJson = (file, data) => fs.writeFileSync(file, JSON.stringify(data, null, 2))

function makeMapFiles({ painterFile, casesFile, caseName = null }) {
  const refuse = () => { throw new Error(`A case session (--case ${caseName}) does not touch painter-maps.json`) }
  return {
    loadPainterMaps: () => (caseName ? refuse() : readJson(painterFile)),
    savePainterMaps: data => (caseName ? refuse() : writeJson(painterFile, data)),
    loadCases: () => readJson(casesFile),
    saveCases: data => writeJson(casesFile, data),
  }
}

module.exports = { caseNameFrom, makeMapFiles, caseAsked }
