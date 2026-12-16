// node scripts/scan-c1.mjs 0.7 0.8 0.9 1
import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'

const source = readFileSync(new URL('../src/game/engine.ts', import.meta.url), 'utf8')
const scale = /^const HP_SCALE = [\d.]+$/m
if (!scale.test(source)) throw new Error('HP_SCALE declaration missing')
const percent = (part, total) => +(100 * part / total).toFixed(3)

// Separate feasibility check: enumerate every distinct rounded HP vector.
// Positive doubles sorted by their bit patterns have the same order as k.
// Find the first representable k at each HP transition, including rounding ties.
function transitions() {
  const bits = new BigUint64Array(1)
  const value = new Float64Array(bits.buffer)
  const starts = new Set([Number.MIN_VALUE])
  for (const [, base] of source.matchAll(/scaledHp\((\d+)\)/g)) {
    for (let hp = 2; hp <= Number(base); hp++) {
      value[0] = 1
      let lo = 0n, hi = bits[0]
      while (hi - lo > 1n) {
        bits[0] = (hi + lo) / 2n
        if (Math.round(value[0] * Number(base)) >= hp) hi = bits[0]
        else lo = bits[0]
      }
      bits[0] = hi
      starts.add(value[0])
    }
  }
  return [...starts].sort((a,b) => a-b)
}

async function variant(k) {
  if (!(k > 0 && k <= 1)) throw new RangeError('k')
  // Load each variant in memory, leaving the working tree untouched.
  const js = stripTypeScriptTypes(source.replace(scale, 'const HP_SCALE = ' + k))
  return import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'))
}

// node scripts/scan-c1.mjs --feasibility [zero-based shard index] [shard count]
// A failed necessary condition rules out a whole interval without a full batch.
if (process.argv[2] === '--feasibility') {
  const index = Number(process.argv[3] ?? 0), shards = Number(process.argv[4] ?? 1)
  const keys = transitions().filter((_, i) => i % shards === index)
  let passed30 = 0, longest = 0
  for (const k of keys) {
    const E = await variant(k)
    const games = []
    let count = 0
    for (let seed = 1; seed <= 100; seed++) {
      const s = E.createMatch({ seed, playerClass: null, difficulty: 'officer' })
      games.push(s)
      const seen = new Set()
      while (!s.result && s.tick < 1200) {
        E.step(s, null)
        for (const p of s.ships) {
          if (p.alive && s.tick * E.DT < p.probeUntil &&
              (p.team === 'green' ? p.x > 670 : p.x < 930)) seen.add(p.id)
        }
      }
      count += seen.size
      if (count > 96) break
    }
    if (count > 96) continue
    passed30++
    const times = []
    for (let seed = 1; seed <= 200; seed++) {
      const s = games[seed-1] ?? E.createMatch({ seed, playerClass: null, difficulty: 'officer' })
      while (!s.result && s.tick < 14400) E.step(s, null)
      times.push(s.result?.reason === 'timeout' ? 240 : s.tick / 60)
    }
    times.sort((a,b) => a-b)
    const median = (times[99]+times[100])/2
    longest = Math.max(longest, median)
    if (median >= 55 && median <= 70) console.log({ k, count, median })
  }
  console.log({ index, intervals: keys.length, passed30, longest })
} else for (const k of process.argv.slice(2).map(Number)) {
  const E = await variant(k)
  const lengths = [], motion = {}, red = {}
  let timeouts = 0, shallow = 0, deep = 0, early = 0
  for (const difficulty of ['recruit', 'officer', 'veteran']) {
    let frames = 0, low = 0, hold = 0, stopped = 0, wins = 0
    const officer = difficulty === 'officer'
    const rates = red[difficulty] = {}
    for (let seed = 1; seed <= (difficulty === 'recruit' ? 200 : 1000); seed++) {
      const s = E.createMatch({ seed, difficulty, playerClass: null })
      const over30 = new Set(), over100 = new Set()
      let crossed = false
      while (!s.result && s.tick < 14400) {
        E.step(s, null)
        if (seed > 200) continue
        const now = s.tick * E.DT
        for (const p of s.ships) {
          if (!p.alive) continue
          if (officer && seed <= 100 && s.tick < 1500) {
            const over = p.team === 'green' ? p.x - 640 : 960 - p.x
            if (over > 30) crossed = true
            if (now < p.probeUntil && over > 30) over30.add(p.id)
            if (now < p.probeUntil && over > 100) over100.add(p.id)
          }
          const spec = E.SHIP_SPECS[p.cls]
          if (p.team !== 'red' || !spec.gun) continue
          frames++
          if (Math.abs(p.speed) <= 0.15 * spec.maxSpeed) low++
          if (now < p.holdUntil) hold++
          if (p.gear === 1) stopped++
        }
      }
      if (!s.result) throw new Error('Unfinished match')
      wins += s.result.winner === 'draw' ? 0.5 : Number(s.result.winner === 'red')
      if ([40, 100, 200, 1000].includes(seed)) rates[seed] = percent(wins, seed)
      if (officer && seed <= 200) {
        const timeout = s.result.reason === 'timeout'
        if (timeout) timeouts++
        lengths.push(timeout ? 240 : s.tick / 60)
        shallow += over30.size
        deep += over100.size
        if (crossed) early++
      }
    }
    motion[difficulty] = [low, hold, stopped].map(n => percent(n, frames))
  }
  lengths.sort((a,b) => a-b)
  console.log(JSON.stringify({ k, median: (lengths[99]+lengths[100])/2, timeouts,
    motion, shallow, deep, early, green100: 100-red.officer[100], red }))
}
