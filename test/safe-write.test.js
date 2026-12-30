// safe-write.cjs: a save written so that, whatever happens in the middle of it, the old one or the new one is there, whole.
import { describe, it, beforeEach, afterEach, mock } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'

const { writeSafely, readSaved } = createRequire(import.meta.url)('../safe-write.cjs')
let dir, file
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'safe-write-')); file = path.join(dir, 'kaleva.json') })
afterEach(() => { mock.restoreAll(); fs.rmSync(dir, { recursive: true }) })

describe('writeSafely', () => {
  it('writes the text over the old one, and leaves nothing beside it', () => {
    writeSafely(file, 'a longer one, the first'); writeSafely(file, 'näkki')
    assert.equal(fs.readFileSync(file, 'utf8'), 'näkki')
    assert.deepEqual(fs.readdirSync(dir), ['kaleva.json'])
  })

  // /dev/full is a disk with no room left: what is written to it fails half-way
  it('leaves the old one whole when the new one cannot be finished, and says so', { skip: !fs.existsSync('/dev/full') }, () => {
    fs.writeFileSync(file, 'the old one')
    fs.symlinkSync('/dev/full', `${file}.tmp`)
    assert.throws(() => writeSafely(file, 'the new one'), { code: 'ENOSPC' })
    assert.equal(fs.readFileSync(file, 'utf8'), 'the old one')
    assert.deepEqual(fs.readdirSync(dir), ['kaleva.json'])
  })

  it('writes over what a crash left half written', () => {
    fs.writeFileSync(`${file}.tmp`, 'half of a very much longer one')
    writeSafely(file, 'whole')
    assert.equal(fs.readFileSync(file, 'utf8'), 'whole')
    assert.deepEqual(fs.readdirSync(dir), ['kaleva.json'])
  })

  // (without this the name may point at an empty file after a power cut)
  it('has it on the disk before it takes the old one\'s name', () => {
    const calls = []
    for (const name of ['fsyncSync', 'renameSync']) { const real = fs[name]; mock.method(fs, name, (...a) => { calls.push(name); return real(...a) }) }
    writeSafely(file, 'whole')
    assert.deepEqual(calls, ['fsyncSync', 'renameSync'])
  })
})

describe('readSaved', () => {
  it('gives the text, and null where there is none yet', () => {
    assert.equal(readSaved(file), null)
    writeSafely(file, 'näkki')
    assert.equal(readSaved(file), 'näkki')
  })

  // (taken for none, a save that is only shut for the moment would be written over by a new game)
  it('says so when there may be one and it cannot be had', { skip: process.getuid?.() === 0 }, () => {
    writeSafely(file, 'a good one')
    fs.chmodSync(dir, 0)
    try { assert.throws(() => readSaved(file), { code: 'EACCES' }) } finally { fs.chmodSync(dir, 0o700) }
    assert.equal(readSaved(file), 'a good one')
  })
})
