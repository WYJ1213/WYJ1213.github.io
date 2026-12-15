// Stage B3, GT10 additions (B plan v4 sections 4 and 5). ASCII-only.
// - `pause` is "Pause" (touch pause key).
// - The set of all GAME_COPY texts is exactly the main plan section 4 texts plus the B plan texts (moved here
//   from gt10_copy_scan.test.mjs and extended; it needs the B2 and B3 texts, so it belongs to B3). B texts: section 3,
//   section 3.1 (hud.guns, hud.specials) and section 4 (pause); v16: section 4.8 item 5 (end.watchWin / watchLoss /
//   watchDraw).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadGameCopy, stringLeaves, B3_SCALARS, B3_TOUCH, B3_END, A_SCALARS, allGameTexts } from './helpers/copy_expected.mjs';

test('B3 GT10 GAME_COPY.pause equals "Pause" (B plan section 4)', async () => {
  const C = await loadGameCopy();
  assert.equal(C.pause, B3_SCALARS.pause);
});

test('B3 GT10 GAME_COPY: the set of all its texts is exactly the main plan section 4 texts plus the B plan texts (no extra visible text)', async () => {
  const C = await loadGameCopy();
  const want = allGameTexts();
  const got = new Set(stringLeaves(C));
  const extra = [...got].filter((x) => !want.has(x));
  const missing = [...want].filter((x) => !got.has(x));
  assert.deepEqual({ extra, missing }, { extra: [], missing: [] });
});

test('B3 GT10 (4.6) GAME_COPY.touch.fire is "Fire" and GAME_COPY.touchHelp is the B plan 4.6 text', async () => {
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
