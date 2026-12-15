// T20 unit tests (plan v2-6 T20 row, D13): src/lib/chibiAction.ts is imported directly with Node's type stripping.
// The module is loaded inside each test, so a missing module fails each test with a clear message.
// Beyond the plan's examples: a seeded random sweep (mulberry32, seed recorded below) checks the D13 formula
// pickAction(null, r) = CHIBI_ACTIONS[floor(r * 11)], pickAction(prev, r) = without(prev)[floor(r * 10)].
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT, loadCopy } from './helpers/site.mjs';

const FILE = path.join(ROOT, 'src', 'lib', 'chibiAction.ts');
const ACTIONS = loadCopy().chibi.actions; // D13 order
const without = (prev) => ACTIONS.filter((a) => a !== prev);

let mod;
async function load() {
  if (!fs.existsSync(FILE)) throw new Error('src/lib/chibiAction.ts does not exist yet (plan v2-6 D13)');
  mod ??= await import(pathToFileURL(FILE).href);
  assert.equal(typeof mod.pickAction, 'function', 'pickAction is not exported');
  assert.ok(Array.isArray(mod.CHIBI_ACTIONS), 'CHIBI_ACTIONS is not an exported array');
  return mod;
}

test('T20 unit: CHIBI_ACTIONS is exactly the 11 D13 actions in order', async () => {
  const { CHIBI_ACTIONS } = await load();
  assert.deepEqual([...CHIBI_ACTIONS], ACTIONS);
});

test('T20 unit: pickAction(null, (i + 0.5) / 11) is CHIBI_ACTIONS[i] for i = 0..10; pickAction(null, 0) is the first, pickAction(null, 0.999999) the last', async () => {
  const { pickAction } = await load();
  for (let i = 0; i < 11; i++) assert.equal(pickAction(null, (i + 0.5) / 11), ACTIONS[i], `i=${i}`);
  assert.equal(pickAction(null, 0), ACTIONS[0]);
  assert.equal(pickAction(null, 0.999999), ACTIONS[10]);
});

test('T20 unit: for every prev, pickAction(prev, (j + 0.5) / 10) is the j-th action of the list without prev (j = 0..9) and never prev', async () => {
  const { pickAction } = await load();
  for (const prev of ACTIONS) {
    const rest = without(prev);
    for (let j = 0; j < 10; j++) {
      const got = pickAction(prev, (j + 0.5) / 10);
      assert.equal(got, rest[j], `prev=${prev} j=${j}`);
      assert.notEqual(got, prev);
    }
    assert.equal(pickAction(prev, 0), rest[0], `prev=${prev} r=0`);
    assert.equal(pickAction(prev, 0.999999), rest[9], `prev=${prev} r=0.999999`);
  }
});

// mulberry32; seed recorded so a failure reproduces.
const SEED = 20261215;
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test(`T20 unit property (seed ${SEED}): 5000 random r in [0, 1) and every prev follow the D13 formula; interval edges k/11 and k/10 and 1 - 2^-53 included`, async () => {
  const { pickAction } = await load();
  const r = rng(SEED);
  const rs = [...Array.from({ length: 5000 }, () => r()), ...Array.from({ length: 11 }, (_, k) => k / 11), ...Array.from({ length: 10 }, (_, k) => k / 10), 1 - 2 ** -53];
  const bad = [];
  for (const x of rs) {
    const a = pickAction(null, x);
    if (a !== ACTIONS[Math.floor(x * 11)]) bad.push(`pickAction(null, ${x}) = ${a}`);
    for (const prev of ACTIONS) {
      const b = pickAction(prev, x);
      if (b !== without(prev)[Math.floor(x * 10)] || b === prev) bad.push(`pickAction(${prev}, ${x}) = ${b}`);
    }
    if (bad.length > 20) break;
  }
  assert.deepEqual(bad, [], `seed ${SEED}\n${bad.join('\n')}`);
});

test(`T20 unit property (seed ${SEED + 1}): chained picks with random r never repeat the previous action, and every action is reachable from every prev`, async () => {
  const { pickAction } = await load();
  const r = rng(SEED + 1);
  let prev = null;
  for (let k = 0; k < 2000; k++) {
    const a = pickAction(prev, r());
    assert.ok(ACTIONS.includes(a), `not an action: ${a}`);
    assert.notEqual(a, prev, `repeat at step ${k}`);
    prev = a;
  }
  for (const p of ACTIONS) {
    const seen = new Set(Array.from({ length: 10 }, (_, j) => pickAction(p, (j + 0.5) / 10)));
    assert.deepEqual([...seen].sort(), without(p).sort(), `reachable from ${p}`);
  }
});

test('T20 unit: pickAction does not mutate CHIBI_ACTIONS and is deterministic in (prev, r)', async () => {
  const { pickAction, CHIBI_ACTIONS } = await load();
  const before = JSON.stringify(CHIBI_ACTIONS);
  for (const prev of [null, ...ACTIONS]) for (const x of [0, 0.25, 0.5, 0.75, 0.999]) assert.equal(pickAction(prev, x), pickAction(prev, x));
  assert.equal(JSON.stringify(CHIBI_ACTIONS), before);
});

test('T20 unit (D13): src/lib/chibiAction.ts imports nothing and uses no enum or namespace', () => {
  assert.ok(fs.existsSync(FILE), 'src/lib/chibiAction.ts does not exist yet (plan v2-6 D13)');
  const src = fs.readFileSync(FILE, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.ok(!/^\s*import\b/m.test(src) && !/\bimport\s*\(/.test(src) && !/\brequire\s*\(/.test(src), 'the module imports something');
  assert.ok(!/^\s*export\s+[^=]*\bfrom\s+['"]/m.test(src), 'the module re-exports from another module');
  assert.ok(!/\benum\s+\w+/.test(src) && !/\bnamespace\s+\w+/.test(src), 'enum or namespace used');
});

// (6) plan v2-6 D13 (user 2026-12-15 08:29, the captain does not do "fan"): pickAction(prev, r, exclude = []) picks
// from CHIBI_ACTIONS without prev and without exclude, at floor(r * candidate count). Captain buttons pass ["fan"].
const candidates = (prev, exclude) => ACTIONS.filter((a) => a !== prev && !exclude.includes(a));

test('T20 unit (6): for prev null and every prev other than fan, pickAction(prev, (j + 0.5) / n, ["fan"]) is the j-th candidate (CHIBI_ACTIONS without prev and fan), never fan, never prev; r = 0 and 0.999999 give the first and last', async () => {
  const { pickAction } = await load();
  for (const prev of [null, ...ACTIONS.filter((a) => a !== 'fan')]) {
    const c = candidates(prev, ['fan']);
    assert.equal(c.length, prev === null ? 10 : 9);
    for (let j = 0; j < c.length; j++) {
      const got = pickAction(prev, (j + 0.5) / c.length, ['fan']);
      assert.equal(got, c[j], `prev=${prev} j=${j}`);
      assert.notEqual(got, 'fan');
      assert.notEqual(got, prev);
    }
    assert.equal(pickAction(prev, 0, ['fan']), c[0], `prev=${prev} r=0`);
    assert.equal(pickAction(prev, 0.999999, ['fan']), c[c.length - 1], `prev=${prev} r=0.999999`);
  }
});

test(`T20 unit (6) property (seed ${SEED + 2}): with exclude ["fan"] 3000 random r follow floor(r * candidate count) for every prev except fan; an explicit empty exclude gives the 2-argument result`, async () => {
  const { pickAction } = await load();
  const r = rng(SEED + 2);
  const bad = [];
  for (let k = 0; k < 3000 && bad.length <= 20; k++) {
    const x = r();
    for (const prev of [null, ...ACTIONS.filter((a) => a !== 'fan')]) {
      const c = candidates(prev, ['fan']);
      const got = pickAction(prev, x, ['fan']);
      if (got !== c[Math.floor(x * c.length)]) bad.push(`pickAction(${prev}, ${x}, ["fan"]) = ${got}`);
    }
    for (const prev of [null, ...ACTIONS]) {
      if (pickAction(prev, x, []) !== pickAction(prev, x)) bad.push(`pickAction(${prev}, ${x}, []) differs from pickAction(${prev}, ${x})`);
    }
  }
  assert.deepEqual(bad, [], `seed ${SEED + 2}\n${bad.join('\n')}`);
});
