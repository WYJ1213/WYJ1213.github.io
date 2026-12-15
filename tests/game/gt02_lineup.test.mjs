// GT2 (G2, G3) lineups: plan 2.2 generateLineup / createMatch. ASCII-only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { E, greens, reds } from './helpers/scenario.mjs';
import { chiSquareCritical } from './helpers/geom.mjs';

const ALL = ['DD', 'CA', 'BB', 'CV', 'SS'];
const PLAYER_CLASSES = ['DD', 'CA', 'BB'];
const pts = (c) => E.SHIP_SPECS[c].points;

function lineupProblems(lineup, team, playerClass) {
  const p = [];
  if (!Array.isArray(lineup)) return ['not an array'];
  if (lineup.length !== 4) p.push(`length ${lineup.length}`);
  for (const c of lineup) if (!ALL.includes(c)) p.push(`unknown class ${c}`);
  const sum = lineup.reduce((a, c) => a + (ALL.includes(c) ? pts(c) : NaN), 0);
  if (sum !== 12) p.push(`points ${sum}`);
  if (lineup.filter((c) => c === 'CV').length > 1) p.push('more than one CV');
  if (lineup.filter((c) => c === 'SS').length > 1) p.push('more than one SS');
  if (team === 'green' && playerClass !== null && lineup[0] !== playerClass) p.push(`first ${lineup[0]} != player ${playerClass}`);
  return p;
}

// All valid multisets (sorted keys) of the free part: for a player lineup the 3 non-player ships,
// otherwise all 4 ships. Points come from SHIP_SPECS (not hard-coded).
function validKeys(playerClass) {
  const free = playerClass === null ? 4 : 3;
  const keys = [];
  const rec = (start, acc) => {
    if (acc.length === free) {
      const full = playerClass === null ? acc : [playerClass, ...acc];
      if (lineupProblems(full, 'green', playerClass).length === 0) keys.push([...acc].sort().join(','));
      return;
    }
    for (let i = start; i < ALL.length; i++) rec(i, [...acc, ALL[i]]);
  };
  rec(0, []);
  return [...new Set(keys)];
}

test('GT2 createMatch: 1000 seeds x {DD, CA, BB, watch}: 4 v 4, 12 points each, CV<=1, SS<=1, ship 0 is the player class', () => {
  const problems = [];
  for (let seed = 1; seed <= 1000; seed++) {
    for (const playerClass of [...PLAYER_CLASSES, null]) {
      const st = E.createMatch({ seed, playerClass, difficulty: 'officer' });
      const g = greens(st);
      const r = reds(st);
      const tag = `seed ${seed} ${playerClass}`;
      if (g.length !== 4 || r.length !== 4) problems.push(`${tag}: team sizes ${g.length}/${r.length}`);
      if (JSON.stringify(g.map((s) => s.id)) !== '[0,1,2,3]') problems.push(`${tag}: green ids ${g.map((s) => s.id)}`);
      if (JSON.stringify(r.map((s) => s.id)) !== '[4,5,6,7]') problems.push(`${tag}: red ids ${r.map((s) => s.id)}`);
      for (const p of lineupProblems(g.map((s) => s.cls), 'green', playerClass)) problems.push(`${tag} green: ${p}`);
      for (const p of lineupProblems(r.map((s) => s.cls), 'red', null)) problems.push(`${tag} red: ${p}`);
      if (playerClass !== null) {
        const p0 = st.ships.find((s) => s.id === 0);
        if (!p0 || p0.isPlayer !== true) problems.push(`${tag}: ship 0 is not isPlayer`);
        if (!PLAYER_CLASSES.includes(p0.cls)) problems.push(`${tag}: player ship class ${p0.cls}`);
        const others = st.ships.filter((s) => s.id !== 0 && s.isPlayer);
        if (others.length) problems.push(`${tag}: other ships marked isPlayer`);
      } else {
        // B0 (R4): a watch match has no player ship.
        const marked = st.ships.filter((s) => s.isPlayer !== false);
        if (marked.length) problems.push(`${tag}: watch match with isPlayer on ships ${marked.map((s) => s.id)}`);
      }
      if (problems.length > 20) break;
    }
  }
  assert.deepEqual(problems.slice(0, 20), []);
});

test('GT2 generateLineup: 1000 seeds x (green DD/CA/BB/null, red): constraints hold and same rng seed -> same lineup', () => {
  const problems = [];
  for (let seed = 1; seed <= 1000; seed++) {
    for (const [team, pc] of [['green', 'DD'], ['green', 'CA'], ['green', 'BB'], ['green', null], ['red', null]]) {
      const l1 = E.generateLineup(E.createRng(seed), team, pc);
      const l2 = E.generateLineup(E.createRng(seed), team, pc);
      for (const p of lineupProblems(l1, team, pc)) problems.push(`seed ${seed} ${team} ${pc}: ${p}`);
      if (JSON.stringify(l1) !== JSON.stringify(l2)) problems.push(`seed ${seed} ${team} ${pc}: not deterministic`);
    }
    if (problems.length > 20) break;
  }
  assert.deepEqual(problems.slice(0, 20), []);
});

test('GT2 generateLineup: every valid multiset occurs and the choice is uniform (chi-square p<1e-4, rng seed 20261215, 4000 draws per case)', () => {
  for (const [team, pc] of [['green', 'DD'], ['green', 'CA'], ['green', 'BB'], ['green', null], ['red', null]]) {
    const keys = validKeys(pc);
    assert.ok(keys.length >= 2, `${team} ${pc}: fewer than 2 valid multisets with the current SHIP_SPECS points`);
    const counts = Object.fromEntries(keys.map((k) => [k, 0]));
    const rng = E.createRng(20261215);
    const N = 4000;
    for (let i = 0; i < N; i++) {
      const l = E.generateLineup(rng, team, pc);
      const key = (pc === null ? l : l.slice(1)).slice().sort().join(',');
      assert.ok(key in counts, `${team} ${pc}: invalid lineup ${l}`);
      counts[key]++;
    }
    const e = N / keys.length;
    const chi = keys.reduce((a, k) => a + (counts[k] - e) ** 2 / e, 0);
    const crit = chiSquareCritical(keys.length - 1);
    for (const k of keys) assert.ok(counts[k] > 0, `${team} ${pc}: multiset ${k} never chosen (${JSON.stringify(counts)})`);
    assert.ok(chi < crit, `${team} ${pc}: chi-square ${chi.toFixed(2)} >= ${crit.toFixed(2)} (df ${keys.length - 1}); counts ${JSON.stringify(counts)}`);
  }
});

test('GT2 generateLineup: order of non-player ships is shuffled (several orders seen for a multiset with distinct classes)', () => {
  for (const [team, pc] of [['green', 'DD'], ['green', 'BB'], ['red', null]]) {
    const rng = E.createRng(77);
    const orders = new Map();
    const seen = new Map();
    for (let i = 0; i < 3000; i++) {
      const l = E.generateLineup(rng, team, pc);
      const free = pc === null ? l : l.slice(1);
      const key = free.slice().sort().join(',');
      if (new Set(free).size < 2) continue;
      if (!orders.has(key)) orders.set(key, new Set());
      orders.get(key).add(free.join(','));
      seen.set(key, (seen.get(key) || 0) + 1);
    }
    const checked = [...orders].filter(([key]) => seen.get(key) >= 30);
    assert.ok(checked.length > 0, `${team} ${pc}: no multiset with distinct classes drawn 30+ times`);
    for (const [key, set] of checked) assert.ok(set.size >= 2, `${team} ${pc}: multiset ${key} (${seen.get(key)} draws) always in the same order ${[...set]}`);
  }
});

// ---------------- plan v7: chosen teammates (new behaviour) ----------------
// Independent enumeration of every valid set of 3 teammates for a player class: multisets over
// DD, CA, BB, CV, SS (in that order), total points with the player exactly TEAM_BUDGET, CV <= 1, SS <= 1.
const ORDER = ['DD', 'CA', 'BB', 'CV', 'SS'];
function expectedTeammates(playerClass) {
  const out = [];
  for (let i = 0; i < ORDER.length; i++) for (let j = i; j < ORDER.length; j++) for (let k = j; k < ORDER.length; k++) {
    const t = [ORDER[i], ORDER[j], ORDER[k]];
    const total = pts(playerClass) + t.reduce((a, c) => a + pts(c), 0);
    if (total !== E.TEAM_BUDGET) continue;
    if ([playerClass, ...t].filter((c) => c === 'CV').length > 1) continue;
    if ([playerClass, ...t].filter((c) => c === 'SS').length > 1) continue;
    out.push(t);
  }
  return out;
}
function permutations(a) {
  if (a.length <= 1) return [a.slice()];
  const out = [];
  a.forEach((x, i) => {
    for (const rest of permutations([...a.slice(0, i), ...a.slice(i + 1)])) out.push([x, ...rest]);
  });
  return [...new Map(out.map((p) => [p.join(','), p])).values()];
}

test('GT2 (v7) validTeammates(DD/CA/BB) equals an independent enumeration; each combo sorted DD,CA,BB,CV,SS; no duplicates', () => {
  for (const pc of PLAYER_CLASSES) {
    const got = E.validTeammates(pc);
    assert.ok(Array.isArray(got), `${pc}: not an array`);
    for (const t of got) {
      assert.ok(Array.isArray(t) && t.length === 3, `${pc}: combo ${JSON.stringify(t)} is not 3 ships`);
      const idx = t.map((c) => ORDER.indexOf(c));
      assert.ok(idx.every((x) => x >= 0), `${pc}: unknown class in ${JSON.stringify(t)}`);
      assert.ok(idx[0] <= idx[1] && idx[1] <= idx[2], `${pc}: combo ${JSON.stringify(t)} not in DD,CA,BB,CV,SS order`);
    }
    const keys = got.map((t) => t.join(','));
    assert.equal(new Set(keys).size, keys.length, `${pc}: duplicate combos`);
    const want = expectedTeammates(pc).map((t) => t.join(','));
    assert.ok(want.length >= 2, `${pc}: precondition, at least 2 valid combos`);
    assert.deepEqual([...keys].sort(), [...want].sort(), `${pc}: validTeammates set`);
  }
});

test('GT2 (v7) createMatch with every valid teammates combo, in every order: green = [player, ...teammates] as given; red still valid; same opts -> deep-equal', () => {
  const problems = [];
  let cases = 0;
  for (const pc of PLAYER_CLASSES) {
    for (const combo of expectedTeammates(pc)) {
      for (const teammates of permutations(combo)) {
        for (const seed of [1, 2, 3, 77, 20261215]) {
          for (const difficulty of ['recruit', 'veteran']) {
            const opts = { seed, playerClass: pc, difficulty, teammates: teammates.slice() };
            const st = E.createMatch(opts);
            cases++;
            const tag = `${pc} ${teammates.join(',')} seed ${seed} ${difficulty}`;
            const g = greens(st).map((s) => s.cls);
            if (JSON.stringify(g) !== JSON.stringify([pc, ...teammates])) problems.push(`${tag}: green ${g}`);
            const p0 = st.ships.find((s) => s.id === 0);
            if (!p0 || p0.isPlayer !== true) problems.push(`${tag}: ship 0 is not the player`);
            if (st.ships.filter((s) => s.isPlayer).length !== 1) problems.push(`${tag}: isPlayer count`);
            const r = reds(st);
            if (JSON.stringify(r.map((s) => s.id)) !== '[4,5,6,7]') problems.push(`${tag}: red ids`);
            for (const p of lineupProblems(r.map((s) => s.cls), 'red', null)) problems.push(`${tag} red: ${p}`);
            try {
              assert.deepEqual(E.createMatch({ ...opts, teammates: teammates.slice() }), st);
            } catch {
              problems.push(`${tag}: same opts gave a different state`);
            }
            if (problems.length > 20) break;
          }
        }
      }
    }
  }
  assert.ok(cases > 0);
  assert.deepEqual(problems.slice(0, 20), []);
});

test('GT2 (v7) createMatch: red lineups with chosen teammates still cover several multisets (red stays random)', () => {
  const seen = new Set();
  for (let seed = 1; seed <= 300; seed++) {
    const st = E.createMatch({ seed, playerClass: 'BB', difficulty: 'officer', teammates: expectedTeammates('BB')[0] });
    seen.add(reds(st).map((s) => s.cls).sort().join(','));
  }
  assert.ok(seen.size >= Math.min(3, validKeys(null).length), `only ${seen.size} red multisets in 300 seeds`);
});

test('GT2 (v7) createMatch rejects invalid teammates with RangeError', () => {
  const bad = [
    ['wrong points (8)', 'DD', ['DD', 'DD', 'DD']],
    ['wrong points (14)', 'BB', ['BB', 'BB', 'DD']],
    ['two CV', 'DD', ['CV', 'CV', 'DD']],
    ['two SS', 'CA', ['SS', 'SS', 'CA']],
    ['length 2 (points would fit)', 'BB', ['BB', 'BB']],
    ['length 4 (points would fit)', 'CA', ['DD', 'DD', 'DD', 'CA']],
    ['length 0', 'DD', []],
    ['unknown class', 'DD', ['BB', 'BB', 'XX']],
    ['lower-case class', 'DD', ['BB', 'BB', 'dd']],
    ['watch mode with a valid-looking list', null, ['DD', 'CA', 'BB']],
    ['watch mode with 4 ships', null, ['DD', 'CA', 'BB', 'CA']],
  ];
  // Preconditions on the fixtures (points come from SHIP_SPECS).
  const sum = (pc, t) => pts(pc) + t.reduce((a, c) => a + (ORDER.includes(c) ? pts(c) : 0), 0);
  assert.notEqual(sum('DD', ['DD', 'DD', 'DD']), E.TEAM_BUDGET);
  assert.notEqual(sum('BB', ['BB', 'BB', 'DD']), E.TEAM_BUDGET);
  assert.equal(sum('DD', ['CV', 'CV', 'DD']), E.TEAM_BUDGET);
  assert.equal(sum('CA', ['SS', 'SS', 'CA']), E.TEAM_BUDGET);
  assert.equal(sum('BB', ['BB', 'BB']), E.TEAM_BUDGET);
  assert.equal(sum('CA', ['DD', 'DD', 'DD', 'CA']), E.TEAM_BUDGET);
  for (const [name, pc, teammates] of bad) {
    assert.throws(() => E.createMatch({ seed: 5, playerClass: pc, difficulty: 'officer', teammates }), RangeError, `${name}: expected RangeError`);
  }
});
