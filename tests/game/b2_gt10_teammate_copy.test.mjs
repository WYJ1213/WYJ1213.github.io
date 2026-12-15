// Stage B2, GT10 additions (B plan v4 section 3): teammate menu texts and the CV / SS names and blurbs. ASCII-only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadGameCopy, stringLeaves, B2_SCALARS, B2_SHIPS, A_SHIPS } from './helpers/copy_expected.mjs';

test('B2 GT10 GAME_COPY teammate texts equal B plan section 3 (chooseTeammates, teammateSlot, randomTeammates, clearTeammates, points, teammatesHint)', async () => {
  const C = await loadGameCopy();
  const got = Object.fromEntries(Object.keys(B2_SCALARS).map((k) => [k, C[k]]));
  assert.deepEqual(got, B2_SCALARS);
});

test('B2 GT10 GAME_COPY.ships has CV and SS with exactly the B plan name and description; DD/CA/BB unchanged', async () => {
  const C = await loadGameCopy();
  assert.ok(C.ships && typeof C.ships === 'object', 'GAME_COPY.ships must be an object');
  for (const [cls, texts] of Object.entries({ ...A_SHIPS, ...B2_SHIPS })) {
    assert.ok(C.ships[cls] !== undefined, `GAME_COPY.ships.${cls} missing`);
    assert.deepEqual(stringLeaves(C.ships[cls]).sort(), texts.slice().sort(), `GAME_COPY.ships.${cls}`);
  }
  // Same shape for every class (the menu reads them the same way).
  const shape = (o) => JSON.stringify(Object.keys(o).sort());
  const shapes = new Set(['DD', 'CA', 'BB', 'CV', 'SS'].map((c) => shape(C.ships[c])));
  assert.equal(shapes.size, 1, `GAME_COPY.ships entries have different keys: ${[...shapes].join(' / ')}`);
});
