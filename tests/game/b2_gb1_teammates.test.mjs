// Stage B2, GB1 teammate menu (B plan v4 sections 3 and 5). ASCII-only.
// Finite-state search: state = (own ship, slot 1, slot 2, slot 3), each slot empty or one of 5 classes. From the
// empty slots of each ship (after Clear), every reachable state is visited once (breadth-first); in each state the
// 15 buttons' disabled / aria-pressed, the points line and the start button are compared with the rule computed
// here from engine.validTeammates; every transition (click on a selectable button: select, replace or clear) is
// taken and its result checked, then undone with one click.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { closeAll, naval, getState, waitPhase, numbersIn, timeGroup } from './helpers/browser.mjs';
import { openMenu, installMenu, readMenu, clicks, slotSel, SHIP, ACT, startMatch, quitToMenu, greenLineup } from './helpers/menu.mjs';
import { CLASSES, PLAYER_CLASSES, validRows, msKey, expectedButtons, usedPoints, isValidFull, keptOnShipChange, clickResult, reachable, selectable } from './helpers/teammates.mjs';

const KEY = (s) => s.join('|');

function checkState(player, want, got, label) {
  const p = [];
  if (got.problems.length) p.push(...got.problems);
  if (KEY(got.slots) !== KEY(want)) p.push(`slots ${JSON.stringify(got.slots)} != ${JSON.stringify(want)}`);
  const exp = expectedButtons(player, want);
  for (const [k, e] of Object.entries(exp)) {
    const g = got.buttons[k];
    if (!g) { p.push(`button ${k} missing`); continue; }
    if (g.enabled !== e.enabled) p.push(`button ${k}: ${g.enabled ? 'enabled' : 'disabled'}, rule says ${e.enabled ? 'selectable' : 'not selectable'}`);
    if (!g.enabled && !g.disabledAttr) p.push(`button ${k}: not selectable but no native disabled attribute`);
    if (g.pressed !== e.pressed) p.push(`button ${k}: aria-pressed ${g.pressed}`);
  }
  const extra = Object.keys(got.buttons).filter((k) => !exp[k]);
  if (extra.length) p.push(`unexpected buttons ${extra.join(',')}`);
  const nums = numbersIn(got.points ?? '');
  if (JSON.stringify(nums) !== JSON.stringify([usedPoints(player, want), 12])) p.push(`points text ${JSON.stringify(got.points)} (expected the numbers ${usedPoints(player, want)} and 12)`);
  const full = want.every(Boolean);
  if (got.startDisabled !== !full) p.push(`start disabled=${got.startDisabled} with ${full ? 'full' : 'incomplete'} slots`);
  return p.map((x) => `${label}: ${x}`);
}

test('B2 GB1 helper: reachable state counts per ship and every valid combination reachable in every slot order (pure, no browser)', () => {
  const counts = {};
  for (const P of PLAYER_CLASSES) {
    const { states, transitions } = reachable(P);
    counts[P] = [states.size, transitions];
    const full = [...states.values()].filter((x) => x.slots.every(Boolean));
    for (const x of full) assert.ok(isValidFull(P, x.slots), `${P}: reachable full state ${x.slots} is not valid`);
    for (const row of validRows(P)) {
      const perms = new Set([[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]].map((o) => KEY(o.map((i) => row[i]))));
      for (const k of perms) assert.ok(states.has(k), `${P}: ${k} not reachable`);
    }
    assert.ok(states.size <= 216);
  }
  assert.deepEqual(counts, { DD: [97, 834], CA: [101, 876], BB: [67, 510] });
});

test('B2 GB1 first menu entry: three slots hold a random valid combination for the selected ship; Start enabled; points 12 / 12; [data-teammates] visible', async () => {
  const { page, context } = await openMenu();
  try {
    const m = await readMenu(page);
    assert.deepEqual(m.problems, []);
    assert.equal(m.ships.length, 1, `selected ship buttons: ${JSON.stringify(m.ships)}`);
    assert.ok(m.teammatesVisible, '[data-teammates] not visible in the menu');
    assert.ok(isValidFull(m.ships[0], m.slots), `slots ${JSON.stringify(m.slots)} for ${m.ships[0]}`);
    assert.deepEqual(checkState(m.ships[0], m.slots, m, 'first entry'), []);
  } finally {
    await closeAll(context);
  }
});

for (const P of PLAYER_CLASSES) {
  test(`B2 GB1 [${P}] breadth-first search over all reachable slot states: buttons, aria-pressed, points and Start match the rule in every state and after every click`, async () => {
    await timeGroup('b2 GB1 search', async () => {
      const { page, context } = await openMenu();
      try {
        await clicks(page, [SHIP(P)]);
        await installMenu(page);
        const { states } = reachable(P);
        const problems = [];
        let visited = 0;
        let taken = 0;
        for (const { slots, path } of states.values()) {
          const trans = [];
          for (let k = 0; k < 3; k++) for (const c of CLASSES) if (selectable(P, slots, k, c)) trans.push([k, c]);
          // One evaluate per state: set it, read it, take each transition, read, undo with one click, read.
          const undo = (k, c) => (slots[k] === '' ? [k, c] : [k, slots[k]]);
          const reads = await page.evaluate(async ({ path: pth, trans: tr, undos }) => {
            const mr = window.__mr;
            await mr.setSlots(pth);
            const out = { at: mr.read(), steps: [] };
            for (let i = 0; i < tr.length; i++) {
              await mr.click(mr.slotSel(tr[i][0] + 1, tr[i][1]));
              const after = mr.read();
              await mr.click(mr.slotSel(undos[i][0] + 1, undos[i][1]));
              out.steps.push({ after, back: mr.read() });
            }
            return out;
          }, { path, trans, undos: trans.map(([k, c]) => undo(k, c)) });
          visited++;
          problems.push(...checkState(P, slots, reads.at, `state ${KEY(slots)}`));
          trans.forEach(([k, c], i) => {
            taken++;
            const child = clickResult(slots, k, c);
            problems.push(...checkState(P, child, reads.steps[i].after, `state ${KEY(slots)} click slot ${k + 1} ${c}`));
            problems.push(...checkState(P, slots, reads.steps[i].back, `state ${KEY(slots)} undo of slot ${k + 1} ${c}`));
          });
          if (problems.length > 30) break;
        }
        assert.deepEqual(problems.slice(0, 30), [], `${problems.length} problems (first 30 shown); visited ${visited}, transitions ${taken}`);
      } finally {
        await closeAll(context);
      }
    });
  });
}

test('B2 GB1 Start with full slots: getState() green lineup is [own ship, slot 1, slot 2, slot 3] (one non-sorted order of every valid combination per ship)', async () => {
  await timeGroup('b2 GB1 starts', async () => {
    const { page, context } = await openMenu();
    try {
      for (const P of PLAYER_CLASSES) {
        for (const row of validRows(P)) {
          const order = [row[2], row[0], row[1]];
          await clicks(page, [SHIP(P), ACT('clear-teammates'), ...order.map((c, k) => slotSel(k + 1, c))]);
          const m = await readMenu(page);
          assert.deepEqual(m.slots, order, `${P}: slots before start`);
          await startMatch(page);
          const s = await getState(page);
          assert.deepEqual(greenLineup(s), [P, ...order], `${P} ${order}: green lineup`);
          assert.equal(s.ships[0].isPlayer, true);
          await quitToMenu(page);
        }
      }
    } finally {
      await closeAll(context);
    }
  });
});

test('B2 GB1 Random (600 clicks per ship): every draw is an ordering of a valid combination; each combination within +-50% of 600/k; combinations with >= 2 classes drawn >= 30 times show >= 2 orders; slots stay editable', async () => {
  await timeGroup('b2 GB1 random', async () => {
    const { page, context } = await openMenu();
    try {
      for (const P of PLAYER_CLASSES) {
        await clicks(page, [SHIP(P)]);
        await installMenu(page);
        const draws = await page.evaluate(async () => {
          const out = [];
          for (let i = 0; i < 600; i++) {
            await window.__mr.click('button[data-action="random-teammates"]');
            out.push(window.__mr.read().slots);
          }
          return out;
        });
        const rows = validRows(P);
        const k = rows.length;
        const count = new Map(rows.map((r) => [msKey(r), 0]));
        const orders = new Map(rows.map((r) => [msKey(r), new Set()]));
        const bad = [];
        for (const d of draws) {
          if (!isValidFull(P, d)) { bad.push(JSON.stringify(d)); continue; }
          count.set(msKey(d), count.get(msKey(d)) + 1);
          orders.get(msKey(d)).add(KEY(d));
        }
        assert.deepEqual(bad.slice(0, 5), [], `${P}: ${bad.length} draws are not valid full lineups`);
        const exp = 600 / k;
        const off = [...count].filter(([, n]) => n < exp * 0.5 || n > exp * 1.5);
        assert.deepEqual(off, [], `${P}: counts ${JSON.stringify([...count])}, expected ${exp.toFixed(1)} +- 50%`);
        const unshuffled = [...count].filter(([key, n]) => new Set(key.split(',')).size >= 2 && n >= 30 && orders.get(key).size < 2);
        assert.deepEqual(unshuffled, [], `${P}: combinations always drawn in one order (Random must shuffle the slots)`);
        // Still editable: clear slot 1 by clicking its selected button; Start becomes disabled.
        const m = await readMenu(page);
        await clicks(page, [slotSel(1, m.slots[0])]);
        const m2 = await readMenu(page);
        assert.deepEqual(m2.slots, ['', m.slots[1], m.slots[2]], `${P}: after clicking the selected slot 1 button`);
        assert.equal(m2.startDisabled, true, `${P}: Start must be disabled with an empty slot`);
      }
    } finally {
      await closeAll(context);
    }
  });
});

test('B2 GB1 Clear empties all three slots and disables Start; points show only the own ship', async () => {
  const { page, context } = await openMenu();
  try {
    for (const P of PLAYER_CLASSES) {
      await clicks(page, [SHIP(P), ACT('clear-teammates')]);
      const m = await readMenu(page);
      assert.deepEqual(checkState(P, ['', '', ''], m, `${P} after Clear`), []);
    }
  } finally {
    await closeAll(context);
  }
});

test('B2 GB1 changing the own ship in the menu: a (partial) lineup is kept when it can still be completed, otherwise all three slots get a random valid lineup (every reachable state x every other ship)', async () => {
  await timeGroup('b2 GB1 ship change', async () => {
    const { page, context } = await openMenu();
    try {
      await installMenu(page);
      const problems = [];
      let kept = 0;
      let rerolled = 0;
      for (const P of PLAYER_CLASSES) {
        const { states } = reachable(P);
        for (const Q of PLAYER_CLASSES.filter((x) => x !== P)) {
          const list = [...states.values()];
          const got = await page.evaluate(async ({ P: p, Q: q, paths }) => {
            const mr = window.__mr;
            const out = [];
            for (const pth of paths) {
              await mr.click('button[data-ship="' + p + '"]');
              await mr.setSlots(pth);
              const before = mr.read().slots;
              await mr.click('button[data-ship="' + q + '"]');
              const m = mr.read();
              out.push({ before, after: m.slots, ships: m.ships });
            }
            return out;
          }, { P, Q, paths: list.map((x) => x.path) });
          list.forEach((x, i) => {
            const g = got[i];
            const label = `${P} ${KEY(x.slots)} -> ${Q}`;
            if (KEY(g.before) !== KEY(x.slots)) problems.push(`${label}: could not set the state (got ${KEY(g.before)})`);
            if (JSON.stringify(g.ships) !== JSON.stringify([Q])) problems.push(`${label}: selected ship ${JSON.stringify(g.ships)}`);
            if (keptOnShipChange(Q, x.slots)) {
              kept++;
              if (KEY(g.after) !== KEY(x.slots)) problems.push(`${label}: completable under ${Q}, must be kept; got ${KEY(g.after)}`);
            } else {
              rerolled++;
              if (!isValidFull(Q, g.after)) problems.push(`${label}: not completable under ${Q}, must become a random valid lineup; got ${KEY(g.after)}`);
            }
          });
        }
      }
      assert.ok(kept > 0 && rerolled > 0, `both branches exercised (kept ${kept}, re-randomised ${rerolled})`);
      assert.deepEqual(problems.slice(0, 30), [], `${problems.length} problems`);
    } finally {
      await closeAll(context);
    }
  });
});

test('B2 GB1 Play again keeps the lineup; Change ship returns to the menu with the last teammates kept', async () => {
  const { page, context } = await openMenu();
  try {
    const order = ['BB', 'CA', 'CA'];
    await clicks(page, [SHIP('DD'), ACT('clear-teammates'), ...order.map((c, k) => slotSel(k + 1, c))]);
    await startMatch(page);
    const s1 = await getState(page);
    assert.deepEqual(greenLineup(s1), ['DD', ...order]);
    await naval(page, 'forceResult', 'red');
    await waitPhase(page, 'over', 3000);
    await clicks(page, [`[data-over] ${ACT('play-again')}`]);
    await waitPhase(page, 'playing', 3000);
    await naval(page, 'freeze');
    assert.deepEqual(greenLineup(await getState(page)), ['DD', ...order], 'lineup after Play again');
    await naval(page, 'forceResult', 'red');
    await waitPhase(page, 'over', 3000);
    await clicks(page, [`[data-over] ${ACT('change-ship')}`]);
    await waitPhase(page, 'menu', 3000);
    const m = await readMenu(page);
    assert.deepEqual([m.ships, m.slots], [['DD'], order], 'menu after Change ship keeps ship and teammates');
    // Then a ship for which the lineup is not completable re-randomises (BB cannot take BB, CA, CA).
    assert.equal(keptOnShipChange('BB', order), false);
    await clicks(page, [SHIP('BB')]);
    const m2 = await readMenu(page);
    assert.ok(isValidFull('BB', m2.slots), `after choosing BB: ${JSON.stringify(m2.slots)}`);
  } finally {
    await closeAll(context);
  }
});

test('B2 GB1 watch: no visible [data-teammates] during a watch match; the watch match has no player ship', async () => {
  const { page, context } = await openMenu();
  try {
    await clicks(page, [ACT('watch')]);
    await waitPhase(page, 'playing', 5000);
    await naval(page, 'freeze');
    const vis = await page.evaluate(() => [...document.querySelectorAll('[data-teammates]')].some((e) => window.__gh.visible(e)));
    assert.equal(vis, false, '[data-teammates] visible during a watch match');
    const s = await getState(page);
    assert.deepEqual(s.ships.filter((x) => x.isPlayer).map((x) => x.id), [], 'ships with isPlayer in a watch match');
  } finally {
    await closeAll(context);
  }
});
