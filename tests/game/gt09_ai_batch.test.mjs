// GT9 (G7) AI batch, plan v6 section 6: watch matches + 3 replays in ONE node:worker_threads Worker.
// Plan v6 adds red veteran vs green officer and red officer vs green officer over seeds 1-1000 each, in the
// same Worker batch and under the same 300 s gate (games already played for seeds 1-100 / 1-40 are reused).
// The main thread times the whole batch with performance.now(); over 300 s (or no answer within 300 s,
// then worker.terminate()) fails and reports games done, current seed, difficulty and frame.
// C plan v3.1 (C1.2, C1.3, C1.4, C1.10, section 4): recruit now runs seeds 1-200 (was 1-40) and veteran 1-1000
// as before, officer 1-1000; every game is played ONCE and feeds every statistic at the same time (counters
// only, no per-frame history): C1.2 match length (officer 1-200), C1.3 low-speed share of red gun ships (each
// difficulty, seeds 1-200), C1.4 probe-line checks (officer 1-100), C1.10 win rates. The replay check compares
// the whole final ship state (new fields included). ASCII-only.
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { performance } from 'node:perf_hooks';

const LIMIT_MS = 300_000;
const MAX_FRAMES = 14400;
const PLAN = [
  ['officer', 1, 100],
  ['recruit', 1, 40],
  ['veteran', 1, 40],
  ['officer', 101, 1000],
  ['veteran', 41, 1000],
  ['recruit', 41, 200],
];
// C1.4 probe lines + 30 (acceptance margin) and, since plan v3.6, + 100 (deep crossing).
const PROBE_LIMIT = { green: 670, red: 930 };
const PROBE_DEEP = { green: 740, red: 860 };
const TOTAL = PLAN.reduce((a, [, from, to]) => a + to - from + 1, 0) + 3;
// "Pick any 3 seeds and replay": fixed choice, one per difficulty.
const REPLAYS = [['officer', 7], ['recruit', 23], ['veteran', 31]];

if (!isMainThread) {
  // ---------------- worker ----------------
  const progress = { done: 0, seed: null, difficulty: null, frame: 0 };
  const post = (m) => parentPort.postMessage(m);
  try {
    const E = await import(new URL('../../src/game/engine.ts', import.meta.url).href);
    const { distToBoundary } = await import(new URL('./helpers/geom.mjs', import.meta.url).href);

    const playOne = (difficulty, seed) => {
      progress.seed = seed;
      progress.difficulty = difficulty;
      progress.frame = 0;
      const st = E.createMatch({ seed, playerClass: null, difficulty });
      const isl = st.islands.map((i) => {
        const cx = i.points.reduce((a, p) => a + p.x, 0) / i.points.length;
        const cy = i.points.reduce((a, p) => a + p.y, 0) / i.points.length;
        const R = Math.max(...i.points.map((p) => Math.hypot(p.x - cx, p.y - cy)));
        return { pts: i.points, cx, cy, R };
      });
      // isStuck (plan 2.2): per ship, ring buffer of positions over the current run of blocked frames.
      const runs = new Map();
      const stuck = [];
      // C1.3 counters (red, alive, gun ships; one ship-frame per step) and C1.4 per-ship flags.
      const slow = { frames: 0, low: 0, hold: 0, gear1: 0 };
      const probeOk = st.ships.every((s) => typeof s.probeUntil === 'number' && Number.isFinite(s.probeUntil));
      const probeBad = new Set();
      const probeDeep = new Set();
      let crossed25 = false;
      let f = 0;
      while (st.result === null && f < MAX_FRAMES) {
        E.step(st, null);
        f++;
        progress.frame = f;
        if (f % 2000 === 0) post({ type: 'progress', ...progress });
        const now = st.tick * E.DT;
        for (const s of st.ships) {
          if (!s.alive) continue;
          const over = s.team === 'green' ? s.x > PROBE_LIMIT.green : s.x < PROBE_LIMIT.red;
          if (over && now < s.probeUntil) probeBad.add(s.id);
          const deep = s.team === 'green' ? s.x > PROBE_DEEP.green : s.x < PROBE_DEEP.red;
          if (deep && now < s.probeUntil) probeDeep.add(s.id);
          if (over && st.tick < 1500) crossed25 = true;
          if (s.team !== 'red' || !E.SHIP_SPECS[s.cls].gun) continue;
          slow.frames++;
          if (Math.abs(s.speed) <= 0.15 * E.SHIP_SPECS[s.cls].maxSpeed) slow.low++;
          if (now < s.holdUntil) slow.hold++;
          if (s.gear === 1) slow.gear1++;
        }
        for (const s of st.ships) {
          let run = runs.get(s.id);
          if (!run) {
            run = { xs: new Float64Array(600), ys: new Float64Array(600), len: 0, flagged: false };
            runs.set(s.id, run);
          }
          let blocked = false;
          if (s.alive && E.GEARS[s.gear] !== 0) {
            const r = E.SHIP_SPECS[s.cls].radius;
            for (const i of isl) {
              if (Math.hypot(s.x - i.cx, s.y - i.cy) - i.R - r >= 30) continue;
              if (distToBoundary(s, i.pts) - r < 30) {
                blocked = true;
                break;
              }
            }
          }
          if (!blocked) {
            run.len = 0;
            continue;
          }
          const k = run.len % 600;
          run.xs[k] = s.x;
          run.ys[k] = s.y;
          run.len++;
          if (run.len >= 600 && !run.flagged) {
            const first = run.len % 600; // oldest entry of the last 600
            if (Math.hypot(s.x - run.xs[first], s.y - run.ys[first]) < 30) {
              run.flagged = true;
              stuck.push({ ship: s.id, cls: s.cls, tick: st.tick, x: +s.x.toFixed(1), y: +s.y.toFixed(1) });
            }
          }
        }
      }
      return {
        difficulty,
        seed,
        frames: f,
        result: st.result ? { winner: st.result.winner, reason: st.result.reason } : null,
        stuck,
        slow,
        probeOk,
        probeBad: [...probeBad],
        probeDeep: [...probeDeep],
        aiShips: st.ships.filter((s) => !s.isPlayer).length,
        crossed25,
        // C1.0 rule 2: the whole final state of every ship, new fields included.
        fingerprint: JSON.stringify({ tick: st.tick, timeLeft: st.timeLeft, rng: st.rng, result: st.result, ships: st.ships }),
      };
    };

    const games = [];
    for (const [difficulty, from, to] of PLAN) {
      for (let seed = from; seed <= to; seed++) {
        games.push(playOne(difficulty, seed));
        progress.done++;
        post({ type: 'progress', ...progress });
      }
    }
    const replays = REPLAYS.map(([difficulty, seed]) => {
      const again = playOne(difficulty, seed);
      progress.done++;
      const first = games.find((g) => g.difficulty === difficulty && g.seed === seed);
      return { difficulty, seed, same: first.fingerprint === again.fingerprint, first: first.result, again: again.result };
    });
    for (const g of games) delete g.fingerprint;
    post({ type: 'done', games, replays });
  } catch (err) {
    post({ type: 'error', message: String(err && err.stack ? err.stack : err), progress });
  }
} else {
  // ---------------- main thread ----------------
  const { test } = await import('node:test');
  const assert = (await import('node:assert/strict')).default;

  const batch = new Promise((resolve) => {
    const t0 = performance.now();
    let last = null;
    let settled = false;
    const finish = (v) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ ...v, elapsedMs: performance.now() - t0, lastProgress: last });
    };
    const worker = new Worker(new URL(import.meta.url));
    const timer = setTimeout(() => {
      worker.terminate();
      finish({ failure: `worker did not finish within ${LIMIT_MS / 1000} s (terminated)` });
    }, LIMIT_MS);
    worker.on('message', (m) => {
      if (m.type === 'progress') last = m;
      else if (m.type === 'done') {
        finish({ games: m.games, replays: m.replays });
        worker.terminate();
      } else if (m.type === 'error') {
        last = { ...m.progress };
        finish({ failure: `worker error: ${m.message}` });
        worker.terminate();
      }
    });
    worker.on('error', (e) => finish({ failure: `worker crashed: ${e && e.stack ? e.stack : e}` }));
    worker.on('exit', (code) => finish({ failure: `worker exited with code ${code} before reporting` }));
  });

  const describeProgress = (b) => {
    const p = b.lastProgress;
    return p ? `games done ${p.done}/${TOTAL}, current seed ${p.seed}, difficulty ${p.difficulty}, frame ${p.frame}` : 'no progress reported';
  };
  const ok = async () => {
    const b = await batch;
    if (b.failure) throw new Error(`${b.failure}; elapsed ${(b.elapsedMs / 1000).toFixed(1)} s; ${describeProgress(b)}`);
    if (b.elapsedMs > LIMIT_MS) throw new Error(`batch took ${(b.elapsedMs / 1000).toFixed(1)} s > 300 s; ${describeProgress(b)}`);
    return b;
  };
  // The 180 games the plan's per-game checks are written for (officer 1-100, recruit 1-40, veteran 1-40);
  // the v6 extra games (officer 101-1000, veteran 41-1000) only feed the v6 win-rate comparison.
  const core = (g) => g.seed <= (g.difficulty === 'officer' ? 100 : 40);
  const rate = (games, team) => games.reduce((a, g) => a + (!g.result ? 0 : g.result.winner === team ? 1 : g.result.winner === 'draw' ? 0.5 : 0), 0) / games.length;

  test('GT9 batch: all watch matches (v6: 2040; C1: 2200) + 3 replays finish in one Worker within 300 s (main-thread performance.now)', async () => {
    const b = await ok();
    assert.equal(b.games.length, TOTAL - 3);
    console.log(`GT9 batch elapsed ${(b.elapsedMs / 1000).toFixed(1)} s`);
  });

  test('GT9 every one of the 180 matches has a result within 14400 frames', async () => {
    const b = await ok();
    assert.equal(b.games.filter(core).length, 180);
    const extra = b.games.filter((g) => !core(g) && (!g.result || g.frames > MAX_FRAMES)).length;
    console.log(`GT9 v6 extra games without a result within ${MAX_FRAMES} frames: ${extra} (informational)`);
    const bad = b.games.filter(core).filter((g) => !g.result || g.frames > MAX_FRAMES).map((g) => `${g.difficulty} seed ${g.seed}: frames ${g.frames}, result ${JSON.stringify(g.result)}`);
    assert.deepEqual(bad, []);
  });

  test('GT9 no ship gets stuck on an island in the 180 matches (plan 2.2 isStuck)', async () => {
    const b = await ok();
    const extra = b.games.filter((g) => !core(g) && g.stuck.length).length;
    console.log(`GT9 v6 extra games with a stuck ship: ${extra} (informational)`);
    const bad = b.games.filter(core).filter((g) => g.stuck.length).map((g) => `${g.difficulty} seed ${g.seed}: ${JSON.stringify(g.stuck)}`);
    assert.deepEqual(bad.slice(0, 20), []);
  });

  test('GT9 officer vs officer (seeds 1-100): green win rate in [40%, 60%], draws count half', async () => {
    const b = await ok();
    const g = b.games.filter((x) => x.difficulty === 'officer' && x.seed <= 100);
    assert.equal(g.length, 100);
    const r = rate(g, 'green');
    console.log(`GT9 officer vs officer green rate ${(r * 100).toFixed(1)}%`);
    assert.ok(r >= 0.4 && r <= 0.6, `green win rate ${(r * 100).toFixed(1)}%`);
  });

  test('GT9 red veteran win rate vs green officer >= red recruit win rate vs green officer (seeds 1-40 each; C1.10: also seeds 1-200 each, same games)', async () => {
    const b = await ok();
    for (const n of [40, 200]) {
      const vet = b.games.filter((x) => x.difficulty === 'veteran' && x.seed <= n);
      const rec = b.games.filter((x) => x.difficulty === 'recruit' && x.seed <= n);
      assert.equal(vet.length, n);
      assert.equal(rec.length, n);
      const rv = rate(vet, 'red');
      const rr = rate(rec, 'red');
      console.log(`GT9 seeds 1-${n}: red veteran ${(rv * 100).toFixed(1)}% vs red recruit ${(rr * 100).toFixed(1)}%`);
      assert.ok(rv >= rr, `seeds 1-${n}: red veteran ${(rv * 100).toFixed(1)}% < red recruit ${(rr * 100).toFixed(1)}%`);
    }
  });

  test('GT9 (C1.10) red recruit win rate vs green officer <= red officer win rate vs green officer (seeds 1-200 each, draws count half)', async () => {
    const b = await ok();
    const rec = b.games.filter((x) => x.difficulty === 'recruit' && x.seed <= 200);
    const off = b.games.filter((x) => x.difficulty === 'officer' && x.seed <= 200);
    assert.equal(rec.length, 200);
    assert.equal(off.length, 200);
    const rr = rate(rec, 'red');
    const ro = rate(off, 'red');
    console.log(`GT9 C1.10 red recruit ${(rr * 100).toFixed(1)}% vs red officer ${(ro * 100).toFixed(1)}% (seeds 1-200)`);
    assert.ok(rr <= ro, `red recruit ${(rr * 100).toFixed(1)}% > red officer ${(ro * 100).toFixed(1)}%`);
  });

  // C1.2: officer, seeds 1-200; length = frames / 60 s, a timeout counts 240 s; median = mean of the 100th and
  // 101st of the sorted 200; must be within [55, 70] s; at most 10 timeouts.
  test('GT9 (C1.2) officer watch matches, seeds 1-200: median length in [55, 70] s (timeout = 240 s, median = mean of sorted 100th and 101st), at most 10 timeouts', async () => {
    const b = await ok();
    const g = b.games.filter((x) => x.difficulty === 'officer' && x.seed <= 200);
    assert.equal(g.length, 200);
    const secs = g.map((x) => (x.result && x.result.reason === 'timeout' ? 240 : x.frames / 60)).sort((a, c) => a - c);
    const median = (secs[99] + secs[100]) / 2;
    const timeouts = g.filter((x) => x.result && x.result.reason === 'timeout').length;
    console.log(`GT9 C1.2 officer 1-200: median ${median.toFixed(2)} s, timeouts ${timeouts}, quartiles ${secs[49].toFixed(1)} / ${secs[149].toFixed(1)} s`);
    assert.ok(median >= 55 && median <= 70, `median match length ${median.toFixed(2)} s outside [55, 70]`);
    assert.ok(timeouts <= 10, `${timeouts} timeouts > 10`);
  });

  // C1.3: each difficulty, seeds 1-200; one pooled share over all games and all red gun ships:
  // low-speed ship-frames (|speed| <= 0.15 x maxSpeed) / red, alive, gun ship-frames.
  test('GT9 (C1.3) low-speed share of red gun ships (seeds 1-200 each): recruit >= 30%, officer in [10%, 28%], veteran >= 5% and below officer (hold and gear-1 shares logged)', async () => {
    const b = await ok();
    const share = {};
    const lines = [];
    for (const d of ['recruit', 'officer', 'veteran']) {
      const g = b.games.filter((x) => x.difficulty === d && x.seed <= 200);
      assert.equal(g.length, 200);
      const t = g.reduce((a, x) => ({ frames: a.frames + x.slow.frames, low: a.low + x.slow.low, hold: a.hold + x.slow.hold, gear1: a.gear1 + x.slow.gear1 }), { frames: 0, low: 0, hold: 0, gear1: 0 });
      share[d] = t.low / t.frames;
      lines.push(`${d}: low ${(share[d] * 100).toFixed(2)}%, holding ${((t.hold / t.frames) * 100).toFixed(2)}%, gear index 1 ${((t.gear1 / t.frames) * 100).toFixed(2)}% (${t.frames} ship-frames)`);
    }
    console.log(`GT9 C1.3 ${lines.join('; ')}`);
    assert.ok(share.recruit >= 0.3, `recruit low-speed share ${(share.recruit * 100).toFixed(2)}% < 30%`);
    assert.ok(share.officer >= 0.1 && share.officer <= 0.28, `officer low-speed share ${(share.officer * 100).toFixed(2)}% outside [10%, 28%]`);
    assert.ok(share.veteran >= 0.05, `veteran low-speed share ${(share.veteran * 100).toFixed(2)}% < 5%`);
    assert.ok(share.veteran < share.officer, `veteran low-speed share ${(share.veteran * 100).toFixed(2)}% not below officer ${(share.officer * 100).toFixed(2)}%`);
  });

  // C1.4: officer, seeds 1-100. (1) a "ship x game" counts when the ship's centre is beyond its line + 30
  // (green x > 670, red x < 930) on any frame with now < probeUntil (also after a collision push); plan v3.6: at
  // most 12% of all AI ship x game pairs (8 x 100) beyond + 30 and at most 3% beyond + 100 (green x > 740, red
  // x < 860), same counting (was: at most 3% beyond + 30). (2) games in which some ship is beyond line + 30
  // before frame 1500: >= 80% (unchanged).
  test('GT9 (C1.4) probe period, officer seeds 1-100: AI ship x game pairs beyond their line before probeUntil: + 30 at most 12%, + 100 at most 3% (v3.6); >= 80% of games have a ship beyond line + 30 before frame 1500', async () => {
    const b = await ok();
    const g = b.games.filter((x) => x.difficulty === 'officer' && x.seed <= 100);
    assert.equal(g.length, 100);
    const missing = g.filter((x) => !x.probeOk).length;
    assert.equal(missing, 0, `${missing} games have ships without a numeric Ship.probeUntil (C1.4)`);
    const pairs = g.reduce((a, x) => a + x.aiShips, 0);
    const bad = g.reduce((a, x) => a + x.probeBad.length, 0);
    const deep = g.reduce((a, x) => a + x.probeDeep.length, 0);
    const crossed = g.filter((x) => x.crossed25).length;
    console.log(`GT9 C1.4 officer 1-100: ${bad} of ${pairs} ship x game pairs beyond line + 30 before probeUntil (${((bad / pairs) * 100).toFixed(2)}%), ${deep} beyond line + 100 (${((deep / pairs) * 100).toFixed(2)}%); ${crossed}% of games cross before frame 1500`);
    assert.ok(bad <= 0.12 * pairs, `${bad} of ${pairs} AI ship x game pairs crossed their probe line + 30 before probeUntil (> 12%): ${g.filter((x) => x.probeBad.length).slice(0, 8).map((x) => `seed ${x.seed} ships ${x.probeBad}`).join('; ')}`);
    assert.ok(deep <= 0.03 * pairs, `${deep} of ${pairs} AI ship x game pairs crossed their probe line + 100 before probeUntil (> 3%): ${g.filter((x) => x.probeDeep.length).slice(0, 8).map((x) => `seed ${x.seed} ships ${x.probeDeep}`).join('; ')}`);
    assert.ok(crossed >= 80, `only ${crossed} of 100 games had a ship beyond its line + 30 before frame 1500`);
  });

  test('GT9 (v6) red veteran win rate vs green officer >= red officer win rate vs green officer (seeds 1-1000 each)', async () => {
    const b = await ok();
    const vet = b.games.filter((x) => x.difficulty === 'veteran');
    const off = b.games.filter((x) => x.difficulty === 'officer');
    assert.equal(vet.length, 1000);
    assert.equal(off.length, 1000);
    const rv = rate(vet, 'red');
    const ro = rate(off, 'red');
    console.log(`GT9 v6 red veteran ${(rv * 100).toFixed(1)}% vs red officer ${(ro * 100).toFixed(1)}% (1000 seeds each)`);
    assert.ok(rv >= ro, `red veteran ${(rv * 100).toFixed(1)}% < red officer ${(ro * 100).toFixed(1)}%`);
  });

  test('GT9 replaying 3 seeds (officer 7, recruit 23, veteran 31) gives identical results and final states', async () => {
    const b = await ok();
    assert.equal(b.replays.length, 3);
    for (const r of b.replays) assert.ok(r.same, `${r.difficulty} seed ${r.seed}: replay differs (${JSON.stringify(r.first)} vs ${JSON.stringify(r.again)})`);
  });
}
