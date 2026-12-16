// Stage B2, B plan section 3.1 (12:56 UTC addendum), no browser. ASCII-only.
// - GT10 addition: GAME_COPY.hud.guns "Guns", GAME_COPY.hud.specials { torpedo: "Torpedoes", radar: "Radar pulse" } (B plan 4.4; was "Radar"),
//   GAME_COPY.hud.speed "Speed" (B plan 4.4 gear row, 13:45 UTC), GAME_COPY.hud.gears ["R", "0", "1/2", "Full"] (14:33 UTC).
// - New engine export SPECIAL_COOLDOWN (deep-frozen) = { torpedo: 8, radar: 20, planes: 8, subTorpedo: 10 } (C plan v3.1
//   C1.6 / C1.7 changed radar 15 -> 20 and planes 12 -> 8), equal to the cooldown the engine really applies: right
//   after a special is used, specialCd equals the table value.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadGameCopy, B2_HUD, A_GROUPS } from './helpers/copy_expected.mjs';
import { E, inp, ship, isolate, setIslands, pin, refill, findMatch, reds } from './helpers/scenario.mjs';

const WANT = { torpedo: 8, radar: 20, planes: 8, subTorpedo: 10 }; // C plan v3.1 C1.6 / C1.7 (was radar 15, planes 12)

test('B2 GT10 (3.1, 4.4) GAME_COPY.hud.guns, hud.specials, hud.speed and hud.gears equal the B plan; the A hud texts are unchanged', async () => {
  const C = await loadGameCopy();
  assert.ok(C.hud && typeof C.hud === 'object', 'GAME_COPY.hud must be an object');
  assert.equal(C.hud.guns, B2_HUD.guns);
  assert.deepEqual(C.hud.specials, B2_HUD.specials);
  assert.equal(C.hud.speed, B2_HUD.speed, 'GAME_COPY.hud.speed (B plan 4.4, 13:45 UTC)');
  assert.ok(Array.isArray(C.hud.gears), 'GAME_COPY.hud.gears must be an array (B plan 4.4, 14:33 UTC)');
  assert.deepEqual([...C.hud.gears], B2_HUD.gears, 'GAME_COPY.hud.gears');
  for (const [k, v] of Object.entries(A_GROUPS.hud)) assert.equal(C.hud[k], v, `GAME_COPY.hud.${k}`);
});

test('B2 3.1 engine exports SPECIAL_COOLDOWN = { torpedo: 8, radar: 20, planes: 8, subTorpedo: 10 } (C1.6 / C1.7), deep-frozen; keys are the SHIP_SPECS special names', () => {
  assert.ok(E.SPECIAL_COOLDOWN && typeof E.SPECIAL_COOLDOWN === 'object', 'engine.ts must export SPECIAL_COOLDOWN (B plan 3.1)');
  assert.deepEqual({ ...E.SPECIAL_COOLDOWN }, WANT);
  assert.ok(Object.isFrozen(E.SPECIAL_COOLDOWN), 'SPECIAL_COOLDOWN is not frozen');
  assert.throws(() => { 'use strict'; E.SPECIAL_COOLDOWN.torpedo = 1; }, TypeError);
  const specials = new Set(Object.values(E.SHIP_SPECS).map((s) => s.special).filter(Boolean));
  assert.deepEqual([...specials].sort(), Object.keys(WANT).sort());
});

// The player uses its special once (DD torpedo, CA radar); an AI CV / SS uses its special against a revealed target.
test('B2 3.1 SPECIAL_COOLDOWN is the cooldown the engine applies: specialCd right after use equals the table value (DD, CA player; CV, SS AI)', () => {
  assert.ok(E.SPECIAL_COOLDOWN, 'engine.ts must export SPECIAL_COOLDOWN');
  for (const cls of ['DD', 'CA']) {
    const st = E.createMatch({ seed: 4, playerClass: cls, difficulty: 'officer' });
    const p = ship(st, 0);
    isolate(st, [0, 7]); // one red ship stays, so the match goes on
    assert.equal(p.specialCd, 0, 'precondition: special ready');
    E.step(st, inp({ special: true }));
    assert.equal(st.result, null);
    assert.ok(Math.abs(p.specialCd - E.SPECIAL_COOLDOWN[E.SHIP_SPECS[cls].special]) < 1e-9, `${cls}: specialCd ${p.specialCd}`);
  }
  for (const cls of ['CV', 'SS']) {
    const { state: st } = findMatch({ playerClass: 'BB', difficulty: 'officer' }, (s) => reds(s).some((r) => r.cls === cls), 1, 20000);
    const r = reds(st).find((x) => x.cls === cls);
    isolate(st, [0, r.id]);
    setIslands(st, []);
    const p = ship(st, 0);
    let used = null;
    for (let f = 0; f < 60 * 30 && used === null; f++) {
      pin(p, r.x - 250, r.y, 0);
      refill(p);
      p.revealedUntil = 1e9;
      const before = r.specialCd;
      E.step(st, null);
      if (r.specialCd > before + 1e-9) used = r.specialCd;
    }
    assert.ok(used !== null, `${cls}: AI never used its special in 30 s`);
    assert.ok(Math.abs(used - E.SPECIAL_COOLDOWN[E.SHIP_SPECS[cls].special]) < 1e-9, `${cls}: specialCd after use ${used}`);
  }
});
