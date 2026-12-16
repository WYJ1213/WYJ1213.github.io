// Stage C2, plan C v3.9 C2.2 (in-game key plaque) with the C2.5 special row. ASCII-only.
// The plaque is found by its text (helpers/c2.mjs __c2.plaques: the deepest shown element in the root whose text
// holds throttle, rudder, auto-aim, pause, W/S and Esc, not the help sentence wording, at least 20 x 20 px).
// Rows are visual rows (text nodes grouped by vertical centre, left to right; spaces around "/" removed):
//   DD: W/S throttle | A/D rudder | Click fire | J auto-aim | U/Right-click torpedoes (tap: auto-aim) | Esc pause
//   CA: the special row is "U/Right-click radar pulse"; BB: no special row (5 rows).
// Opacity = product of computed opacities up the tree, read after transitions settle (1.5 s at most):
//   game time < 10 s -> 1 (checked at tick 590); >= 10 s -> 0.35 (tick 610); paused -> 1; mouse over the plaque
//   rectangle -> 1, away -> 0.35. pointer-events none on the plaque and every descendant. No overlap (> 0.5 px) with
//   the top HUD, the roster or the own-ship panel at 1024x768, 1280x800 and 1440x900. Not shown in a watch match.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDebug, closeAll, naval, getState, rootFocus, waitPhase, sleep } from './helpers/browser.mjs';
import { installC2, plaqueRows, MOUSE_SIZES } from './helpers/c2.mjs';

async function frozen(ship, size = { width: 1280, height: 800 }) {
  const o = await openDebug({ seed: 5, ship, difficulty: 'recruit' }, { size });
  await naval(o.page, 'freeze');
  await rootFocus(o.page);
  await installC2(o.page);
  return o;
}
async function plaqueInfo(page) {
  return page.evaluate(() => {
    const c2 = window.__c2;
    const all = c2.plaques();
    if (all.length !== 1) return { count: all.length, descs: all.map((e) => window.__gh.desc(e)) };
    const p = all[0];
    const pe = [p, ...p.querySelectorAll('*')].filter((e) => getComputedStyle(e).pointerEvents !== 'none').map((e) => window.__gh.desc(e));
    return { count: 1, rect: c2.rect(p), opacity: c2.eff(p), rows: c2.rows(p), pointerEventsNotNone: pe };
  });
}
async function opacityNear(page, want, tol = 0.02, ms = 1500) {
  let v = null;
  for (const t0 = Date.now(); ;) {
    const i = await plaqueInfo(page);
    v = i.count === 1 ? i.opacity : `count ${i.count}`;
    if (typeof v === 'number' && Math.abs(v - want) <= tol) return v;
    if (Date.now() - t0 > ms) return v;
    await sleep(50);
  }
}
async function toTick(page, tick) {
  const s = await getState(page);
  if (tick > s.tick) await naval(page, 'advance', tick - s.tick);
  const t = (await getState(page)).tick;
  if (t !== tick) throw new Error(`setup: tick ${t}, wanted ${tick}`);
}

for (const ship of ['DD', 'CA', 'BB']) {
  test(`C2.2 [1280x800 mouse, ${ship}] key plaque: one plaque, ${ship === 'BB' ? 5 : 6} rows with the plan texts, pointer-events none; opacity 1 before 10 s of game time, 0.35 after, 1 while paused, 1 with the mouse over it`, async () => {
    const { page, context } = await frozen(ship);
    try {
      let i = await plaqueInfo(page);
      assert.equal(i.count, 1, `key plaques found: ${JSON.stringify(i)}`);
      assert.deepEqual(i.rows.wrapped, [], 'plaque text wrapped inside a row');
      assert.deepEqual(i.rows.rows, plaqueRows(ship), 'plaque rows');
      assert.deepEqual(i.pointerEventsNotNone, [], 'plaque elements without pointer-events none');
      await toTick(page, 590);
      assert.equal(await opacityNear(page, 1), 1, 'opacity at tick 590 (9.83 s)');
      await toTick(page, 610);
      const faded = await opacityNear(page, 0.35);
      assert.ok(typeof faded === 'number' && Math.abs(faded - 0.35) <= 0.02, `opacity at tick 610 (10.17 s): ${faded}`);
      // Mouse over the plaque rectangle (the plaque has pointer-events none, so the pointer is over the canvas).
      i = await plaqueInfo(page);
      const r = i.rect;
      await page.mouse.move(Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2));
      await naval(page, 'advance', 1);
      const over = await opacityNear(page, 1);
      assert.ok(typeof over === 'number' && Math.abs(over - 1) <= 0.02, `opacity with the mouse over the plaque: ${over}`);
      await page.mouse.move(Math.round(r.left - 200), Math.round(r.top - 150));
      await naval(page, 'advance', 1);
      const away = await opacityNear(page, 0.35);
      assert.ok(typeof away === 'number' && Math.abs(away - 0.35) <= 0.02, `opacity with the mouse away again: ${away}`);
      await rootFocus(page);
      await page.keyboard.press('Escape');
      await waitPhase(page, 'paused', 3000);
      const paused = await opacityNear(page, 1);
      assert.ok(typeof paused === 'number' && Math.abs(paused - 1) <= 0.02, `opacity while paused: ${paused}`);
    } finally {
      await closeAll(context);
    }
  });
}

for (const size of MOUSE_SIZES) {
  test(`C2.2 [${size.width}x${size.height} mouse, DD] the key plaque is in the lower right, inside the viewport and does not overlap the top HUD, the roster or the own-ship panel`, async () => {
    const { page, context } = await frozen('DD', size);
    try {
      const r = await page.evaluate(() => {
        const c2 = window.__c2;
        const p = c2.plaque();
        if (!p) return { setup: `plaques ${c2.plaques().length}` };
        const pr = c2.rect(p);
        const others = { hud: c2.hudBox(), roster: document.querySelector('[data-roster]'), own: document.querySelector('[data-hud="own"]') };
        const out = [];
        for (const [k, e] of Object.entries(others)) {
          if (!e || !c2.shown(e)) { out.push(`${k} missing`); continue; }
          if (c2.overlap(pr, c2.rect(e))) out.push(`plaque ${JSON.stringify(pr)} overlaps ${k} ${JSON.stringify(c2.rect(e))}`);
        }
        const canvas = c2.rect(document.querySelector('canvas[data-naval-canvas]'));
        if (!(pr.left >= -0.5 && pr.top >= -0.5 && pr.right <= innerWidth + 0.5 && pr.bottom <= innerHeight + 0.5)) out.push(`plaque ${JSON.stringify(pr)} not inside the viewport`);
        if (!(pr.left + pr.width / 2 > canvas.left + canvas.width / 2 && pr.top + pr.height / 2 > canvas.top + canvas.height / 2)) out.push(`plaque centre not in the lower-right quarter of the canvas ${JSON.stringify(canvas)}`);
        return { out };
      });
      assert.ok(!r.setup, r.setup);
      assert.deepEqual(r.out, []);
    } finally {
      await closeAll(context);
    }
  });
}

test('C2.0 / C2.2 [1280x800 mouse] watch match: no key plaque (a player match in the same page shows one)', async () => {
  const o = await openDebug({ seed: 5, watch: 1 });
  try {
    await naval(o.page, 'freeze');
    await installC2(o.page);
    await naval(o.page, 'advance', 5);
    assert.equal(await o.page.evaluate(() => window.__c2.plaques().length), 0, 'key plaque shown in a watch match');
    const s = await getState(o.page);
    assert.ok(!s.ships.some((x) => x.isPlayer), 'setup: watch match has a player');
    await naval(o.page, 'forceResult', 'red');
    await waitPhase(o.page, 'over', 3000);
    await o.page.evaluate(() => [...window.__gh.root().querySelectorAll('button[data-action="change-ship"]')][0].click());
    await waitPhase(o.page, 'menu', 3000);
    await o.page.evaluate(() => window.__gh.root().querySelector('button[data-action="start"]').click());
    await waitPhase(o.page, 'playing', 3000);
    await naval(o.page, 'freeze');
    assert.equal(await o.page.evaluate(() => window.__c2.plaques().length), 1, 'player match after the watch match: one key plaque');
  } finally {
    await closeAll(o.context);
  }
});
