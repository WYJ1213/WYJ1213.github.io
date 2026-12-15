// B plan 4.8 item 6 (16:09 UTC, review round 1): parseRecords with streak > bestStreak returns bestStreak = streak;
// every other field, and records with streak <= bestStreak, are unchanged. Engine-level (Node). ASCII-only.
// Random part: mulberry32 seed 4808, 2000 valid records (streak and bestStreak 0..50, both orders).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { E } from './helpers/scenario.mjs';
import { mulberry32Ref } from './helpers/geom.mjs';

test('GT8 (4.8 item 6) parseRecords: streak 5 > bestStreak 2 -> bestStreak 5, other fields unchanged', () => {
  const raw = { version: 1, streak: 5, bestStreak: 2, bestScore: 321, bestScoreClass: 'DD', bestScoreDate: '2026-12-15' };
  assert.deepEqual(E.parseRecords(JSON.stringify(raw)), { ...raw, bestStreak: 5 });
  const zero = { version: 1, streak: 1, bestStreak: 0, bestScore: 0, bestScoreClass: null, bestScoreDate: null };
  assert.deepEqual(E.parseRecords(JSON.stringify(zero)), { ...zero, bestStreak: 1 });
});

test('GT8 (4.8 item 6) parseRecords on 2000 random valid records (seed 4808): bestStreak = max(streak, bestStreak), the rest as stored', () => {
  const rng = mulberry32Ref(4808);
  const int = (n) => Math.floor(rng.next() * n);
  const classes = [null, 'DD', 'CA', 'BB'];
  const problems = [];
  let raised = 0;
  for (let i = 0; i < 2000 && problems.length < 10; i++) {
    const cls = classes[int(4)];
    const rec = { version: 1, streak: int(51), bestStreak: int(51), bestScore: int(5000), bestScoreClass: cls, bestScoreDate: cls === null && int(2) ? null : `2026-${String(1 + int(12)).padStart(2, '0')}-${String(1 + int(28)).padStart(2, '0')}` };
    const want = { ...rec, bestStreak: Math.max(rec.streak, rec.bestStreak) };
    if (rec.streak > rec.bestStreak) raised++;
    const got = E.parseRecords(JSON.stringify(rec));
    if (JSON.stringify(got) !== JSON.stringify(want)) problems.push(`${JSON.stringify(rec)} -> ${JSON.stringify(got)}`);
  }
  assert.ok(raised >= 100, `setup: only ${raised} records with streak > bestStreak`);
  assert.deepEqual(problems, []);
});
