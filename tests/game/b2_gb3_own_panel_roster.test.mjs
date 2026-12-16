// Stage B2, GB3 own-ship panel and roster (B plan section 3.1 and section 5, 12:56 UTC addendum). ASCII-only.
// Panel [data-hud="own"]: class name, hp text and meter, gun reload meter ("Guns"), special meter (DD Torpedoes,
// CA Radar; none on BB) with data-ready (v26, C2.3: specialCd === 0; was: meter at 100); every value is checked against the formula applied to getState().
// Roster [data-roster]: 8 [data-roster-ship] matching getState() ids and teams; in a watch match advanced past the
// first sinkings, data-sunk = !alive for every ship, green data-hp = hp/maxHp (2 decimals); red data-hp is the
// hp/maxHp when the ship was last visible to green (checked against a per-window Node replay, see below).
// Gear row (B plan 4.4, 13:45 UTC): [data-hud="gear"] in the panel, data-gear = ship gear, 'Speed', 4 cells with one
// data-active="true"; checked at every panel check above and after W/S presses.
// Mouse 1280x800 layout: panel bottom-left, roster top-right, inside the viewport, not over the top HUD.
// (The touch layout part is in b3_gb3_touch_layout.test.mjs.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDebug, closeAll, naval, getState, waitPhase, rootFocus, E } from './helpers/browser.mjs';
import { openMenu, clicks, ACT } from './helpers/menu.mjs';
import { readPanel, readRoster, panelLayout, layoutProblems, meterValue, round2, gearRowProblems } from './helpers/panel.mjs';
import { A_SHIPS, B2_HUD } from './helpers/copy_expected.mjs';
import { approxDiffs } from './helpers/approx.mjs';

const hpText = (p) => `${Math.ceil(p.hp)} / ${E.SHIP_SPECS[p.cls].maxHp}`;

function panelProblems(panel, s, label) {
  const p = s.ships[0];
  const spec = E.SHIP_SPECS[p.cls];
  const out = [];
  if (panel.cls !== A_SHIPS[p.cls][0]) out.push(`own-class ${JSON.stringify(panel.cls)}`);
  if (panel.hp !== hpText(p)) out.push(`hp text ${JSON.stringify(panel.hp)}, expected ${JSON.stringify(hpText(p))}`);
  const hb = panel.hpBar;
  if (!hb || JSON.stringify([hb.role, hb.min, hb.max, hb.now]) !== JSON.stringify(['meter', '0', String(spec.maxHp), String(Math.ceil(p.hp))])) out.push(`hp-bar ${JSON.stringify(hb)}`);
  const rl = panel.reload;
  const wantReload = meterValue(1 - p.reload / spec.gun.reload);
  if (!rl || JSON.stringify([rl.role, rl.min, rl.max, rl.now]) !== JSON.stringify(['meter', '0', '100', String(wantReload)])) out.push(`reload ${JSON.stringify(rl)}, expected now ${wantReload} (reload ${p.reload})`);
  if (spec.special) {
    const sp = panel.special;
    const want = meterValue(1 - p.specialCd / E.SPECIAL_COOLDOWN[spec.special]);
    if (!sp || JSON.stringify([sp.role, sp.min, sp.max, sp.now]) !== JSON.stringify(['meter', '0', '100', String(want)])) out.push(`special ${JSON.stringify(sp)}, expected now ${want} (specialCd ${p.specialCd})`);
    // v26 (C plan v3.9 C2.3): ready means specialCd === 0, not the rounded meter value (was `want === 100`).
    else if ((sp.ready === 'true') !== (p.specialCd === 0)) out.push(`special data-ready ${JSON.stringify(sp.ready)} at ${want} (specialCd ${p.specialCd})`);
  } else if (panel.special) out.push(`${p.cls} has no special but [data-hud="special"] exists`);
  out.push(...gearRowProblems(panel.gear, p.gear, B2_HUD.speed)); // B plan 4.4 gear row (13:45 UTC)
  return out.map((x) => `${label}: ${x}`);
}

for (const P of ['DD', 'CA', 'BB']) {
  test(`B2 GB3 [${P}] own panel: class, hp text and meter, gun reload meter after firing, special meter after use (${P === 'BB' ? 'no special element' : 'data-ready at 100'}); pointer-events none`, async () => {
    assert.ok(E.SPECIAL_COOLDOWN, 'engine.ts must export SPECIAL_COOLDOWN (B plan 3.1)');
    const { page, context } = await openDebug({ seed: 5, ship: P });
    try {
      await naval(page, 'freeze');
      let panel = await readPanel(page);
      assert.ok(panel.present && panel.visible, '[data-hud="own"] missing or not visible in a player match');
      assert.equal(panel.pointerEvents, 'none', '[data-hud="own"] pointer-events');
      assert.ok(panel.text.includes(B2_HUD.guns), `panel text ${JSON.stringify(panel.text)} lacks "${B2_HUD.guns}"`);
      const spec = E.SHIP_SPECS[P];
      if (spec.special) assert.ok(panel.text.includes(B2_HUD.specials[spec.special]), `panel text lacks "${B2_HUD.specials[spec.special]}"`);
      const problems = [];
      let s = await getState(page);
      problems.push(...panelProblems(panel, s, 'start'));
      // Fire, then follow the reload to 100.
      await naval(page, 'setInput', { gear: 0, rudder: 0, fireAt: null, fireForward: true, special: false });
      await naval(page, 'advance', 1);
      await naval(page, 'setInput', null);
      s = await getState(page);
      panel = await readPanel(page);
      assert.ok(s.ships[0].reload > 0, 'setup: the gun did not fire');
      assert.ok(Number(panel.reload && panel.reload.now) <= 5, `reload meter right after firing: ${JSON.stringify(panel.reload)}`);
      problems.push(...panelProblems(panel, s, 'after firing'));
      for (let i = 0; i < 40 && s.ships[0].reload > 0; i++) {
        await naval(page, 'advance', 7);
        s = await getState(page);
        problems.push(...panelProblems(await readPanel(page), s, `tick ${s.tick}`));
      }
      assert.equal(s.ships[0].reload, 0, 'setup: reload did not finish');
      assert.equal((await readPanel(page)).reload.now, '100');
      if (spec.special) {
        await naval(page, 'setInput', { gear: 0, rudder: 0, fireAt: null, fireForward: false, special: true });
        await naval(page, 'advance', 1);
        await naval(page, 'setInput', null);
        s = await getState(page);
        assert.ok(s.ships[0].specialCd > 0, 'setup: special not used');
        problems.push(...panelProblems(await readPanel(page), s, 'after special'));
        for (let i = 0; i < 40 && s.ships[0].specialCd > 0; i++) {
          await naval(page, 'advance', 53);
          s = await getState(page);
          problems.push(...panelProblems(await readPanel(page), s, `tick ${s.tick}`));
        }
        assert.equal(s.ships[0].specialCd, 0, 'setup: special cooldown did not finish');
        const sp = (await readPanel(page)).special;
        assert.deepEqual([sp.now, sp.ready], ['100', 'true']);
      }
      assert.deepEqual(problems.slice(0, 20), [], `${problems.length} problems`);
    } finally {
      await closeAll(context);
    }
  });
}

test('B2 GB3 / 4.4 gear row follows the keyboard: S, S, W, W, W (each + advance(15)) -> gears 1, 0, 1, 2, 3; data-gear and the active cell follow getState()', async () => {
  const { page, context } = await openDebug({ seed: 5, ship: 'DD' });
  try {
    await naval(page, 'freeze');
    const problems = [];
    let s = await getState(page);
    assert.equal(s.ships[0].gear, 2, 'setup: start gear');
    problems.push(...gearRowProblems((await readPanel(page)).gear, 2, B2_HUD.speed).map((x) => `start: ${x}`));
    for (const [key, want] of [['s', 1], ['s', 0], ['w', 1], ['w', 2], ['w', 3]]) {
      await rootFocus(page);
      await page.keyboard.press(key);
      await naval(page, 'advance', 15);
      s = await getState(page);
      if (s.ships[0].gear !== want) problems.push(`after ${key}: ship gear ${s.ships[0].gear}, expected ${want}`);
      problems.push(...gearRowProblems((await readPanel(page)).gear, s.ships[0].gear, B2_HUD.speed).map((x) => `after ${key} (gear ${s.ships[0].gear}): ${x}`));
    }
    assert.deepEqual(problems, []);
  } finally {
    await closeAll(context);
  }
});

test('B2 GB3 roster in a player match: aria-hidden, pointer-events none, 8 ships with ids and teams of getState(), data-player only on ship 0, nothing sunk, hp 1', async () => {
  const { page, context } = await openDebug({ seed: 5, ship: 'CA' });
  try {
    await naval(page, 'freeze');
    const s = await getState(page);
    const r = await readRoster(page);
    assert.ok(r && r.visible, '[data-roster] missing or not visible');
    assert.deepEqual([r.ariaHidden, r.pointerEvents], ['true', 'none']);
    assert.deepEqual(r.ships.map((x) => [x.id, x.team]).sort(), s.ships.map((x) => [String(x.id), x.team]).sort());
    assert.deepEqual(r.ships.filter((x) => x.player === 'true').map((x) => x.id), ['0']);
    assert.deepEqual(r.ships.filter((x) => x.sunk !== 'false').map((x) => x.id), []);
    assert.deepEqual(r.ships.filter((x) => Number(x.hp) !== 1).map((x) => `${x.id}:${x.hp}`), []);
  } finally {
    await closeAll(context);
  }
});

// Red data-hp is "the hp when last visible to green". The test replays each 60-frame window in Node frame by frame
// from the browser's own getState() at the window start, and keeps two models: last visible at any frame,
// and last visible at a refresh the test observed (advance(60) may refresh the roster once). data-hp must match one
// of them; showing the true hp of a hidden ship that changed while hidden fails both. The watch seed is the first in
// 12..60 whose match (replayed in Node from the browser's start state) has such a hidden change before the third
// sinking, so the "last visible" rule is really exercised.
// v15: the bundled browser engine and Node's engine.ts can differ in the last bit of a float (1 ULP seen on a ship
// y), so the replay is not carried across windows: at each sample the window replay must match getState() with
// numbers within 1e-6 (integers, booleans, strings exact; harness precondition, see helpers/approx.mjs), and then
// `sim` is reset to a copy of getState(). The roster assertions themselves are unchanged.
const ratioOf = (x) => (x.alive ? x.hp / E.SHIP_SPECS[x.cls].maxHp : 0);
const see = (st, m) => { const v = E.visibility(st, 'green'); for (const x of st.ships) if (x.team === 'red' && x.alive && (v.get(x.id) || 0) > 0) m.set(x.id, ratioOf(x)); };
const hiddenDiffs = (st, frameSeen, sampleSeen) => st.ships.filter((x) => x.team === 'red' && x.alive && Math.abs((frameSeen.has(x.id) ? frameSeen.get(x.id) : 1) - ratioOf(x)) > 0.01 && Math.abs((sampleSeen.has(x.id) ? sampleSeen.get(x.id) : 1) - ratioOf(x)) > 0.01).length;

function probe(s0) {
  const sim = structuredClone(s0);
  const fs = new Map();
  const ss = new Map();
  see(sim, fs);
  see(sim, ss);
  for (let i = 0; i < 240 && !sim.result && sim.ships.filter((x) => !x.alive).length < 3; i++) {
    for (let f = 0; f < 60 && !sim.result; f++) { E.step(sim, null); see(sim, fs); }
    see(sim, ss);
    if (hiddenDiffs(sim, fs, ss) > 0) return true;
  }
  return false;
}

test('B2 GB3 watch match advanced past sinkings: no own panel; data-sunk = !alive for all; green data-hp = hp/maxHp; red data-hp = hp when last visible (frame-exact Node replay)', async () => {
  let opened = null;
  let seed = 12;
  for (; seed <= 60; seed++) {
    const o = await openMenu({ seed });
    await clicks(o.page, [ACT('watch')]);
    await waitPhase(o.page, 'playing', 5000);
    await naval(o.page, 'freeze');
    if (probe(await getState(o.page))) { opened = o; break; }
    await closeAll(o.context);
  }
  assert.ok(opened, 'setup: no watch seed in 12..60 has a red ship whose hp changes while hidden');
  const { page, context } = opened;
  try {
    const panel = await readPanel(page);
    assert.ok(!panel.present || !panel.visible, '[data-hud="own"] visible in a watch match');
    const problems = [];
    let sunk = 0;
    let checks = 0;
    let redVisibleChecks = 0;
    let hiddenChanged = 0;
    let s = await getState(page);
    let sim = structuredClone(s);
    const frameSeen = new Map();
    const sampleSeen = new Map();
    see(sim, frameSeen);
    see(sim, sampleSeen);
    for (let i = 0; i < 240 && !s.result && sunk < 3; i++) {
      await naval(page, 'advance', 60);
      s = await getState(page);
      for (let f = 0; f < 60 && !sim.result; f++) { E.step(sim, null); see(sim, frameSeen); }
      const drift = approxDiffs({ tick: sim.tick, ships: sim.ships }, { tick: s.tick, ships: s.ships }, { max: 5 });
      if (drift.length) { problems.push(`tick ${s.tick}: Node replay of the last 60 frames diverged from getState() beyond float noise (harness precondition): ${drift.join('; ')}`); break; }
      sim = structuredClone(s); // resync: float noise does not accumulate across windows
      see(s, sampleSeen);
      const r = await readRoster(page);
      if (!r || r.ships.length !== 8) { problems.push(`tick ${s.tick}: roster ${JSON.stringify(r)}`); break; }
      const vis = E.visibility(s, 'green');
      for (const x of s.ships) {
        const e = r.ships.find((y) => y.id === String(x.id));
        const ratio = ratioOf(x);
        checks++;
        if (!e) { problems.push(`tick ${s.tick}: no roster entry for ${x.id}`); continue; }
        if (e.team !== x.team) problems.push(`tick ${s.tick} ship ${x.id}: data-team ${e.team}`);
        if (e.sunk !== String(!x.alive)) problems.push(`tick ${s.tick} ship ${x.id}: data-sunk ${e.sunk}, alive ${x.alive}`);
        const v = Number(e.hp);
        if (!/^[01](\.\d{1,2})?$/.test(String(e.hp)) || v < 0 || v > 1) { problems.push(`tick ${s.tick} ship ${x.id}: data-hp ${JSON.stringify(e.hp)}`); continue; }
        if (!x.alive) continue;
        if (x.team === 'green') {
          if (Math.abs(v - round2(ratio)) > 0.005 + 1e-9) problems.push(`tick ${s.tick} green ${x.id}: data-hp ${e.hp}, hp/maxHp ${ratio.toFixed(4)}`);
          continue;
        }
        if ((vis.get(x.id) || 0) > 0) redVisibleChecks++;
        const a = frameSeen.has(x.id) ? frameSeen.get(x.id) : 1;
        const b = sampleSeen.has(x.id) ? sampleSeen.get(x.id) : 1;
        if (Math.abs(a - ratio) > 0.01 && Math.abs(b - ratio) > 0.01) hiddenChanged++;
        if (Math.abs(v - round2(a)) > 0.005 + 1e-9 && Math.abs(v - round2(b)) > 0.005 + 1e-9) problems.push(`tick ${s.tick} red ${x.id}: data-hp ${e.hp}; last visible ${a.toFixed(4)} (any frame) / ${b.toFixed(4)} (refresh); true ${ratio.toFixed(4)}`);
      }
      sunk = s.ships.filter((x) => !x.alive).length;
      if (problems.length > 20) break;
    }
    console.log(`# [GB3] watch seed ${seed}: ${checks} ship checks to tick ${s.tick}, ${sunk} sunk, ${redVisibleChecks} visible-red checks, ${hiddenChanged} hidden-red checks whose hp changed since last seen`);
    // v15: a harness precondition failure stops the loop early; report it before the setup counts it causes.
    assert.deepEqual(problems.filter((x) => x.includes('harness precondition')), [], 'harness precondition');
    assert.ok(sunk >= 1, `setup: no ship sank by tick ${s.tick}`);
    assert.ok(redVisibleChecks >= 1, 'setup: no red ship was visible at a check');
    assert.ok(hiddenChanged >= 1, 'setup: no hidden red hp change was checked');
    assert.deepEqual(problems.slice(0, 20), [], `${problems.length} problems in ${checks} checks`);
  } finally {
    await closeAll(context);
  }
});

test('B2 GB3 [1280x800 mouse] panel bottom-left, roster top-right, both inside the viewport and clear of the top HUD (time, score, streak)', async () => {
  const { page, context } = await openDebug({ seed: 5, ship: 'DD' });
  try {
    await naval(page, 'freeze');
    const L = await panelLayout(page);
    const p = layoutProblems(L, ['time', 'score', 'streak']);
    const mid = { x: (L.root.left + L.root.right) / 2, y: (L.root.top + L.root.bottom) / 2 };
    const c = (b) => b && { x: (b.left + b.right) / 2, y: (b.top + b.bottom) / 2 };
    if (L.own && !(c(L.own).x < mid.x && c(L.own).y > mid.y)) p.push(`own panel not bottom-left: ${JSON.stringify(L.own)} in ${JSON.stringify(L.root)}`);
    if (L.roster && !(c(L.roster).x > mid.x && c(L.roster).y < mid.y)) p.push(`roster not top-right: ${JSON.stringify(L.roster)} in ${JSON.stringify(L.root)}`);
    assert.deepEqual(p, []);
  } finally {
    await closeAll(context);
  }
});
