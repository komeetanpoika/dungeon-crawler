// While `run` runs, whatever is written to `file` (or beside it, under a name
// that begins with its) breaks off half way, as on a full disk.
import fs from 'node:fs'

export function breaksOff(file, run) {
  const write = fs.writeFileSync
  fs.writeFileSync = (to, data, ...more) => {
    if (!String(to).startsWith(file)) return write(to, data, ...more)
    write(to, data.slice(0, data.length >> 1), ...more)
    throw Object.assign(new Error('ENOSPC: no space left on device, write'), { code: 'ENOSPC' })
  }
  try { return run() } finally { fs.writeFileSync = write }
}
