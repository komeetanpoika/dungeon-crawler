import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { RECIPES, falloffGain, panFor, playCues, NEAR_PX, FAR_PX, PAN_MAX } from '../renderer/render/audio.js'
import { CUE_NAMES } from '../renderer/systems/sfx.js'
import { HOOF_EVERY } from '../renderer/wilds/coach-ride.js'
import { STORM } from '../renderer/wilds/storm.js'
import { HEAT } from '../renderer/wilds/heat.js'

describe('recipe registry', () => {
  it('every cue name has a recipe', () => {
    for (const name of CUE_NAMES)
      assert.ok(RECIPES[name], `no recipe for cue "${name}"`)
  })

  it('every recipe key is a known cue name', () => {
    for (const name of Object.keys(RECIPES))
      assert.ok(CUE_NAMES.includes(name), `orphaned recipe "${name}"`)
  })

  it('every recipe is well-formed', () => {
    const basic = (name, r) => {
      assert.ok(['blip', 'burst', 'swoosh', 'rumble'].includes(r.kind), `${name}: bad kind`)
      assert.ok(r.dur > 0, `${name}: dur must be positive`)
      assert.ok(r.vol > 0 && r.vol <= 1, `${name}: vol out of range`)
    }
    for (const [name, r] of Object.entries(RECIPES)) {
      if (r.kind !== 'seq') { basic(name, r); continue }
      // a train of the basic sounds, each starting `at` seconds in, all within dur
      assert.ok(r.dur > 0 && r.vol > 0 && r.vol <= 1, `${name}: dur or vol out of range`)
      assert.ok(Array.isArray(r.parts) && r.parts.length > 0, `${name}: no parts`)
      r.parts.forEach((p, i) => {
        basic(`${name}[${i}]`, p)
        assert.ok(p.at >= 0 && p.at + p.dur <= r.dur + 1e-9, `${name}[${i}]: outside the cue's ${r.dur} s`)
      })
    }
  })

  // the coach (game.js, wilds/coach-ride.js): a whip and hooves setting off,
  // a clip-clop while it rolls, hooves slowing and a creak on arriving;
  // quieter than a blow, and the clip-clop quieter still and over before the next
  it('the coach has a cue to set off, one to roll by and one to arrive, quieter than a blow', () => {
    const loudest = r => (r.kind === 'seq' ? r.vol * Math.max(...r.parts.map(p => p.vol)) : r.vol)
    assert.ok(loudest(RECIPES['coach-hoof']) < loudest(RECIPES['coach-go']), 'the clip-clop is as loud as setting off')
    assert.ok(RECIPES['coach-hoof'].dur < HOOF_EVERY, 'one clip-clop runs into the next')
    for (const name of ['coach-go', 'coach-hoof', 'coach-arrive']) {
      assert.ok(CUE_NAMES.includes(name), `${name} missing from CUE_NAMES`)
      assert.ok(RECIPES[name], `no recipe for cue "${name}"`)
      assert.ok(loudest(RECIPES[name]) < loudest(RECIPES['melee-hit']) / 2, `${name} is as loud as a blow`)
    }
  })

  // a blue fire of the Kalevanlinna map flaring up (pocket/life.js): it says that something good has
  // happened, so it is as loud as a thing picked up and far from a blow
  it('a fire that flares up is heard, softer than a blow', () => {
    const loudest = r => (r.kind === 'seq' ? r.vol * Math.max(...r.parts.map(p => p.vol)) : r.vol)
    assert.ok(CUE_NAMES.includes('fire-flare'))
    assert.ok(loudest(RECIPES['fire-flare']) >= loudest(RECIPES['pickup']) * 0.8 && loudest(RECIPES['fire-flare']) < loudest(RECIPES['melee-hit']) * 0.8)
    assert.ok(RECIPES['fire-flare'].dur <= 1.5)
  })

  // a sandstorm's wind (wilds/storm.js): a gust every STORM.windEvery seconds,
  // over before the next, quieter than a blow
  it('the storm has a wind, a gust shorter than the gap between gusts and quieter than a blow', () => {
    const loudest = r => (r.kind === 'seq' ? r.vol * Math.max(...r.parts.map(p => p.vol)) : r.vol)
    assert.ok(CUE_NAMES.includes('storm-wind'))
    assert.ok(RECIPES['storm-wind'].dur <= STORM.windEvery)
    assert.ok(loudest(RECIPES['storm-wind']) < loudest(RECIPES['melee-hit']) / 2)
  })

  // a drink in the desert (wilds/heat.js): once each time the hero comes to
  // the water, after HEAT.drinkAfter s beside it; a short sound, quieter than a blow
  it('a drink has a sound, short and quieter than a blow', () => {
    const loudest = r => (r.kind === 'seq' ? r.vol * Math.max(...r.parts.map(p => p.vol)) : r.vol)
    assert.ok(CUE_NAMES.includes('drink'))
    assert.ok(RECIPES.drink.dur <= HEAT.drinkAfter)
    assert.ok(loudest(RECIPES.drink) < loudest(RECIPES['melee-hit']) / 2)
  })

  // the drowned church's bell in the pike's marsh (pocket/kaleva-pike.js)
  it('the marsh\'s bell is low and long: one note near 165 Hz, two more over it that die sooner', () => {
    assert.ok(CUE_NAMES.includes('marsh-bell'))
    const bell = RECIPES['marsh-bell'], notes = bell.parts.filter(p => p.kind === 'blip')
    assert.equal(bell.dur, 3.5)
    assert.equal(notes.length, 3)
    const [low, ...over] = notes
    assert.ok(Math.abs(low.f0 - 165) < 5 && low.dur === bell.dur)
    for (const p of over) assert.ok(p.f0 > 2 * low.f0 && p.dur < low.dur && p.vol < low.vol, `${p.f0} Hz`)
  })

  // the strand's sea as it draws back (pocket/kaleva-ebb.js), and the whirl off its pier (pocket/kaleva-shore.js)
  it('the ebb hisses four seconds and draws away, a gull cries over it twice; the whirl is low', () => {
    assert.ok(CUE_NAMES.includes('sea-ebbs') && CUE_NAMES.includes('whirl-murmur'))
    const { dur, parts } = RECIPES['sea-ebbs'], [hiss] = parts.filter(p => p.kind === 'swoosh').sort((a, b) => b.dur - a.dur)
    assert.ok(dur >= 4 && hiss.at === 0 && hiss.dur === 4 && hiss.f1 < hiss.f0 / 2)
    const cries = parts.filter(p => p.kind === 'blip')
    assert.deepEqual(cries.map(p => p.at), [0.8, 2.2])
    for (const p of cries) assert.ok(p.f0 === RECIPES.gull.f0 && p.f1 === RECIPES.gull.f1)
    for (const p of RECIPES['whirl-murmur'].parts) assert.ok((p.freq ?? Math.max(p.f0, p.f1)) <= 700)
  })
})

// As much of an AudioContext as playing a cue asks for; `loud`: how loud each sound was begun.
function fakeAudio() {
  const loud = [], param = set => ({ setValueAtTime: set ?? (() => {}), exponentialRampToValueAtTime() {} })
  const node = () => ({ gain: param(v => loud.push(v)), frequency: param(), Q: {}, pan: {}, connect() {}, start() {}, stop() {} })
  const ctx = { state: 'running', currentTime: 10, createGain: node, createStereoPanner: node, createOscillator: node, createBufferSource: node, createBiquadFilter: node }
  return { loud, audio: { ctx, master: node(), noiseBuf: {}, lastPlayed: {}, voices: [], warned: {}, muted: false, volume: 1, disabled: false } }
}

describe('how far a cue is heard', () => {
  it('a bell carries past where any other sound is lost', t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const player = { px: 0, py: 0 }, heard = (name, px) => { const { audio, loud } = fakeAudio(); playCues(audio, [{ name, px, py: 0 }], player); return loud }
    assert.equal(heard('bell', FAR_PX + 1).length, 0)
    assert.ok(heard('bell', FAR_PX - 32).length > 0)
    const { far, vol, parts } = RECIPES['marsh-bell'], at = 18 * 32
    assert.ok(at > FAR_PX && at < far)
    const loud = heard('marsh-bell', at)
    assert.equal(loud.length, parts.length)
    assert.ok(Math.abs(Math.max(...loud) - vol * (far - at) / (far - NEAR_PX)) < 1e-9, `${loud}`)
    assert.equal(heard('marsh-bell', far + 1).length, 0)
  })
})

describe('spatial math', () => {
  it('full volume inside the near radius', () => {
    assert.equal(falloffGain(0), 1)
    assert.equal(falloffGain(NEAR_PX), 1)
  })

  it('silent at and beyond the far radius', () => {
    assert.equal(falloffGain(FAR_PX), 0)
    assert.equal(falloffGain(FAR_PX * 2), 0)
  })

  it('linear falloff between near and far', () => {
    const mid = (NEAR_PX + FAR_PX) / 2
    assert.ok(Math.abs(falloffGain(mid) - 0.5) < 1e-9)
  })

  it('pan is centered at zero offset and clamps to ±PAN_MAX', () => {
    assert.equal(panFor(0), 0)
    assert.equal(panFor(10000), PAN_MAX)
    assert.equal(panFor(-10000), -PAN_MAX)
  })
})
