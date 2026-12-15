// GT8 (G8) score and records: plan D7, D8, 2.2 scoreFor/applyResult/parseRecords/ladderDifficulty. ASCII-only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { E, inp, eventsOf, ship, isolate, setIslands, pin, refill, hitEvents, safeTargetMatch } from './helpers/scenario.mjs';
import { mulberry32Ref } from './helpers/geom.mjs';

const INITIAL = { version: 1, streak: 0, bestStreak: 0, bestScore: 0, bestScoreClass: null, bestScoreDate: null };

function setStats(st, sinks, damage) {
  st.stats.playerSinks = sinks.slice();
  st.stats.playerDamage = damage;
}

test('GT8 scoreFor (D7): sink points + damage; x1.5 floored only when green wins', () => {
  const cases = [
    [[], 0],
    [['DD'], 0],
    [[], 37],
    [['DD', 'BB'], 123],
    [['CA', 'SS', 'CV', 'BB', 'DD'], 101],
  ];
  for (const [sinks, dmg] of cases) {
    const base = sinks.reduce((a, c) => a + E.SINK_POINTS[c], 0) + dmg;
    for (const result of [null, { winner: 'green', reason: 'elimination' }, { winner: 'red', reason: 'timeout' }, { winner: 'draw', reason: 'timeout' }]) {
      const st = E.createMatch({ seed: 3, playerClass: 'DD', difficulty: 'officer' });
      setStats(st, sinks, dmg);
      st.result = result;
      const want = result && result.winner === 'green' ? Math.floor(base * 1.5) : base;
      assert.equal(E.scoreFor(st), want, `sinks ${sinks} damage ${dmg} result ${JSON.stringify(result)}`);
    }
  }
});

test('GT8 scoreFor matches stats at the end of real matches with random player input (stats.playerSinks agree with sunk events from ship 0)', () => {
  for (const [seed, cls] of [[5, 'DD'], [6, 'CA'], [7, 'BB']]) {
    const st = E.createMatch({ seed, playerClass: cls, difficulty: 'recruit' });
    const r = mulberry32Ref(seed + 1000);
    const sunkByMe = [];
    let rudder = 0;
    for (let f = 0; f < 14400 && !st.result; f++) {
      if (f % 30 === 0) rudder = [-1, 0, 1][Math.floor(r.next() * 3)];
      const enemy = st.ships.find((s) => s.team === 'red' && s.alive);
      E.step(st, inp({ rudder, gear: f === 0 ? 1 : 0, fireForward: true, fireAt: enemy && r.next() < 0.3 ? { x: enemy.x, y: enemy.y } : null, special: r.next() < 0.05 }));
      for (const e of eventsOf(st, 'sunk')) if (e.sourceId === 0) sunkByMe.push(st.ships.find((s) => s.id === e.targetId).cls);
    }
    assert.notEqual(st.result, null);
    assert.deepEqual([...st.stats.playerSinks].sort(), sunkByMe.sort(), `seed ${seed}: playerSinks vs sunk events`);
    const dmg = st.stats.playerDamage;
    const base = st.stats.playerSinks.reduce((a, c) => a + E.SINK_POINTS[c], 0);
    const mult = (x) => (st.result.winner === 'green' ? Math.floor(x * 1.5) : x);
    const allowed = new Set([mult(base + Math.floor(dmg)), mult(base + Math.round(dmg))]);
    assert.ok(allowed.has(E.scoreFor(st)), `seed ${seed}: scoreFor ${E.scoreFor(st)} not in ${[...allowed]}`);
    assert.ok(st.stats.shotsHit <= st.stats.shotsFired, 'shotsHit > shotsFired');
  }
});

const REC = { version: 1, streak: 2, bestStreak: 3, bestScore: 500, bestScoreClass: 'CA', bestScoreDate: '2026-12-01' };
const out = (result, score, counted = true, playerClass = 'BB', date = '2026-12-15') => ({ result, score, playerClass, date, counted });

test('GT8 applyResult (D8): win / loss / draw / watch, best score strictly greater, input not mutated', () => {
  const cases = [
    [out('win', 400), { ...REC, streak: 3 }],
    [out('win', 600), { ...REC, streak: 3, bestScore: 600, bestScoreClass: 'BB', bestScoreDate: '2026-12-15' }],
    [out('loss', 100), { ...REC, streak: 0 }],
    [out('loss', 700, true, 'DD'), { ...REC, streak: 0, bestScore: 700, bestScoreClass: 'DD', bestScoreDate: '2026-12-15' }],
    [out('draw', 100), { ...REC }],
    [out('draw', 501, true, 'CA', '2026-12-16'), { ...REC, bestScore: 501, bestScoreClass: 'CA', bestScoreDate: '2026-12-16' }],
    [out('win', 500), { ...REC, streak: 3 }],
    [out('win', 9999, false), { ...REC }],
    [out('loss', 9999, false), { ...REC }],
    [out('draw', 9999, false), { ...REC }],
  ];
  for (const [o, want] of cases) {
    const rec = { ...REC };
    const before = JSON.stringify(rec);
    const got = E.applyResult(rec, o);
    assert.deepEqual(got, want, JSON.stringify(o));
    assert.equal(JSON.stringify(rec), before, 'applyResult mutated its input');
  }
  // bestStreak grows with streak.
  const r2 = E.applyResult({ ...REC, streak: 3 }, out('win', 1));
  assert.equal(r2.streak, 4);
  assert.equal(r2.bestStreak, 4);
  const r3 = E.applyResult({ ...INITIAL }, out('win', 0));
  assert.deepEqual(r3, { ...INITIAL, streak: 1, bestStreak: 1 });
});

// Independent reference of D8.
function refApply(r, o) {
  if (!o.counted) return { ...r };
  const n = { ...r };
  if (o.result === 'win') n.streak = r.streak + 1;
  else if (o.result === 'loss') n.streak = 0;
  n.bestStreak = Math.max(r.bestStreak, n.streak);
  if (o.score > r.bestScore) {
    n.bestScore = o.score;
    n.bestScoreClass = o.playerClass;
    n.bestScoreDate = o.date;
  }
  return n;
}

test('GT8 applyResult: 200 random outcome sequences (seed 808) agree with an independent reference of D8', () => {
  const r = mulberry32Ref(808);
  for (let k = 0; k < 200; k++) {
    let a = { ...INITIAL };
    let b = { ...INITIAL };
    for (let i = 0; i < 25; i++) {
      const o = out(['win', 'loss', 'draw'][Math.floor(r.next() * 3)], Math.floor(r.next() * 2000), r.next() < 0.85, ['DD', 'CA', 'BB'][Math.floor(r.next() * 3)], `2026-12-${String(1 + Math.floor(r.next() * 28)).padStart(2, '0')}`);
      a = E.applyResult(a, o);
      b = refApply(b, o);
      assert.deepEqual(a, b, `sequence ${k} step ${i}: ${JSON.stringify(o)}`);
    }
  }
});

test('GT8 parseRecords: bad JSON, null, missing fields, version != 1 -> initial value; valid records round-trip', () => {
  const bad = [null, '', 'not json', '{', '[]', '42', 'null', '"x"', '{}',
    JSON.stringify({ ...REC, version: 2 }), JSON.stringify({ ...REC, version: 0 })];
  for (const k of Object.keys(REC)) {
    const m = { ...REC };
    delete m[k];
    bad.push(JSON.stringify(m));
  }
  for (const raw of bad) assert.deepEqual(E.parseRecords(raw), INITIAL, `parseRecords(${JSON.stringify(raw)})`);
  for (const ok of [REC, INITIAL, { version: 1, streak: 0, bestStreak: 7, bestScore: 1234, bestScoreClass: 'DD', bestScoreDate: '2026-01-31' }]) {
    assert.deepEqual(E.parseRecords(JSON.stringify(ok)), ok);
  }
});

test('GT8 ladderDifficulty: 0 recruit, 1 officer, 2/3/5/100 veteran', () => {
  assert.equal(E.ladderDifficulty(0), 'recruit');
  assert.equal(E.ladderDifficulty(1), 'officer');
  for (const n of [2, 3, 5, 100]) assert.equal(E.ladderDifficulty(n), 'veteran');
});

// B0 (R8): playerDamage counts the damage actually taken off (truncated at the target's remaining hp), not the
// nominal hit damage; the planner kept this A behaviour and D7 states it. The player DD (gun damage 6) fires at a
// still red ship 150 ahead whose hp is set to h < 6 (another red ship waits far away, so the match goes on): the
// killing hit adds h to playerDamage, and scoreFor is SINK_POINTS[cls] + h.
test('GT8 (B0 R8) overflow: a 6-damage hit on a ship with h < 6 hp adds h to playerDamage; scoreFor = sink points + h', () => {
  for (const h of [1, 4, 5]) {
    const { st, t } = safeTargetMatch('DD');
    // A second red ship parked far away keeps the match going after t sinks.
    const o = st.ships.find((x) => x.team === 'red' && x.id !== t.id);
    isolate(st, [0, t.id, o.id]);
    setIslands(st, []);
    const p = ship(st, 0);
    const P0 = { x: 400, y: 450 };
    const tp = { x: P0.x + 150, y: P0.y + 3 };
    assert.ok(h < E.SHIP_SPECS.DD.gun.damage);
    t.hp = h;
    let sunkAt = -1;
    for (let f = 0; f < 72 * 20 && sunkAt < 0; f++) {
      pin(p, P0.x, P0.y, 0);
      refill(p);
      pin(t, tp.x, tp.y);
      pin(o, 1560, 860);
      refill(o);
      E.step(st, inp({ fireAt: { x: tp.x, y: tp.y } }));
      const mine = hitEvents(st, (e) => e.sourceId === 0 && e.targetId === t.id);
      if (mine.length) sunkAt = f;
    }
    assert.ok(sunkAt >= 0, `h ${h}: the target was never hit`);
    assert.equal(t.alive, false, `h ${h}: one 6-damage hit did not sink a ship with ${h} hp`);
    assert.equal(st.stats.playerDamage, h, `h ${h}: playerDamage ${st.stats.playerDamage}, expected the truncated ${h}`);
    assert.deepEqual(st.stats.playerSinks, [t.cls]);
    assert.equal(st.result, null, 'precondition: the match goes on (the player team is alive)');
    assert.equal(E.scoreFor(st), E.SINK_POINTS[t.cls] + h, `h ${h}: scoreFor`);
  }
});
