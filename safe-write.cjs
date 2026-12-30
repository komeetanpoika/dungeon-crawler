// A save written so that the old one or the new one is there, whole, whatever happens in the middle of it: the text goes
// into a file of its own, is on the disk before anything else, and takes the old one's name in one step. Throws if it
// cannot be written (a full disk), and the old one stays.
const fs = require('node:fs')

function writeSafely(file, text) {
  const beside = `${file}.tmp`
  try {
    const fd = fs.openSync(beside, 'w')
    try { fs.writeFileSync(fd, text); fs.fsyncSync(fd) } finally { fs.closeSync(fd) }
    fs.renameSync(beside, file)
  } catch (e) {
    fs.rmSync(beside, { force: true })
    throw e
  }
}

// The text of one, null where there is none yet. Throws if there is one and it cannot be had (another program has it
// open): taken for none, it would be written over by a new game.
function readSaved(file) {
  try {
    return fs.readFileSync(file, 'utf8')
  } catch (e) {
    if (e.code === 'ENOENT') return null
    throw e
  }
}

module.exports = { writeSafely, readSaved }
