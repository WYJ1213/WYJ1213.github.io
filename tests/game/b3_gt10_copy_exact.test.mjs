// Stage B3, GT10 additions (B plan v4 sections 4 and 5). ASCII-only.
// - `pause` is "Pause" (touch pause key).
// - The set of all GAME_COPY texts is exactly the main plan section 4 texts plus the B plan texts (moved here
//   from gt10_copy_scan.test.mjs and extended; it needs the B2 and B3 texts, so it belongs to B3). B texts: section 3,
//   section 3.1 (hud.guns, hud.specials) and section 4 (pause); v16: section 4.8 item 5 (end.watchWin / watchLoss /
//   watchDraw).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadGameCopy, stringLeaves, B3_SCALARS, B3_TOUCH, B3_END, A_SCALARS, allGameTexts, isC2PlanWords } from './helpers/copy_expected.mjs';

test('B3 GT10 GAME_COPY.pause equals "Pause" (B plan section 4)', async () => {
  const C = await loadGameCopy();
  assert.equal(C.pause, B3_SCALARS.pause);
});

// v26 (C plan v3.9 C2.2 / C2.4): texts made only of C2 plan words (keycaps, key plaque rows, Aim assist On / Off;
// copy.ts keys left open by the plan) are allowed as extras; see isC2PlanWords in helpers/copy_expected.mjs.
test('B3 GT10 GAME_COPY: the set of all its texts is exactly the main plan section 4 texts plus the B plan texts and the C2 texts (C2 extras only from C2 plan words; no other visible text)', async () => {
  const C = await loadGameCopy();
  const want = allGameTexts();
  const got = new Set(stringLeaves(C));
  const extra = [...got].filter((x) => !want.has(x) && !isC2PlanWords(x));
  const missing = [...want].filter((x) => !got.has(x));
  assert.deepEqual({ extra, missing }, { extra: [], missing: [] });
});

test('B3 GT10 (4.6) GAME_COPY.touch.fire is "Fire" and GAME_COPY.touchHelp is the B plan 4.6 text as changed by C plan C2.11 (v26)', async () => {
  const C = await loadGameCopy();
  assert.ok(C.touch && typeof C.touch === 'object', 'GAME_COPY.touch must be an object (B plan 4.6)');
  assert.deepEqual({ ...C.touch }, B3_TOUCH);
  assert.equal(C.touchHelp, A_SCALARS.touchHelp);
});

test('B3 GT10 (4.8 item 5) GAME_COPY.end is { watchWin: "Green fleet wins", watchLoss: "Red fleet wins", watchDraw: "Draw" }', async () => {
  const C = await loadGameCopy();
  assert.ok(C.end && typeof C.end === 'object', 'GAME_COPY.end must be an object (B plan 4.8 item 5)');
  assert.deepEqual({ ...C.end }, B3_END);
});
