// Stage C2, plan C v3.14 C2.13 additions (rules marked v3.14). ASCII-only.
// Portrait, all sizes: every portrait size of helpers/devices.mjs (25, from 320x568 to 1032x1376), touch. While the
//   Watch-only banner shows (rotate state and the watch match) the game frame grows with its content: each listed box
//   lies inside the game root rect (0.5 px) and no two of them intersect (> 0.5 px in both directions; a pair where one
//   contains the other in the DOM is not compared).
//   - banner: lowest common ancestor of the element holding the Watch-only sentence and the shown element whose own
//     text is "!" (as c2_16);
//   - rotate state: the rotate panel [data-rotate-hint], its heading (copy.rotate) and its Watch button;
//   - watch match: the HUD (smallest element holding every shown [data-hud]), the pause button
//     button[data-action="pause"] and the roster [data-roster].
// Modifier keys and steering (v28.1, plan v3.15; B plan 4.9 item 1 kept): D held (real keys), the player turns right
//   (heading equals an engine replay with rudder 1, 1e-9; the rudder 0 replay differs by about 0.027 rad per frame).
//   Meta, Control or Alt pressed and held: the next three frames still turn right (pressing a modifier does not clear
//   the held keys); the modifier released: the held keys are cleared, the next two frames do not turn (rudder 0
//   replay) although D is still physically down.
// Back to mouse mode only on a real move (C2.13 v3.14): mouse mode on the canvas, Esc, R (the cursor not moved) ->
//   keyboard mode (no reticle; rings at (+28, -28) of the ship, 1.5 px). A pointermove (pointerType mouse) with the same
//   clientX / clientY as the last real mouse position -> still keyboard mode on the next frame; a pointermove 6 / 4 px
//   away -> mouse mode (one reticle at that point, 1 px). The two pointermoves are synthetic PointerEvents dispatched on
//   the element under the point (isTrusted false): the browser's own same-position moves (after scrolling or layout
//   changes) cannot be produced on demand, and a real mouse move to the unchanged position is not guaranteed to deliver
//   any pointermove at all.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDebug, openGame, closeAll, naval, getState, rootFocus, waitPhase, ensureLaunched, devUrl, sizeName, waitLayoutStill } from './helpers/browser.mjs';
import { PORTRAIT } from './helpers/devices.mjs';
import { advanceDraw, items, canvasBox, toLocal, parkReds, installC2, input, replayStep, C2_WATCH_ONLY } from './helpers/c2.mjs';

const R0 = Math.round;

// ---------- portrait, all sizes ----------
const BOXES = `
(() => {
  const c2 = window.__c2;
  const want = ${JSON.stringify(C2_WATCH_ONLY)};
  const banner = (root) => {
    const all = [...root.querySelectorAll('*')].filter((e) => c2.norm(e.textContent).includes(want) && c2.shown(e));
    const sent = all.filter((e) => !all.some((o) => o !== e && e.contains(o)));
    if (sent.length !== 1) return null;
    const bangs = [...root.querySelectorAll('*')].filter((e) => c2.shown(e) && [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data).join('').trim() === '!');
    if (!bangs.length) return null;
    const q = sent[0].getBoundingClientRect();
    const bang = bangs.sort((a, b) => { const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect(); return Math.hypot(ra.left - q.left, ra.top - q.top) - Math.hypot(rb.left - q.left, rb.top - q.top); })[0];
    let a = sent[0];
    while (a && !a.contains(bang)) a = a.parentElement;
    return a;
  };
  const read = (state) => {
    const root = window.__gh.root();
    const els = { banner: banner(root) };
    if (state === 'rotate') {
      const p = root.querySelector('[data-rotate-hint]');
      els.panel = p;
      els.heading = p && p.querySelector('h1, h2, h3');
      els.watch = p && p.querySelector('button[data-action="watch"]');
    } else {
      const hud = [...root.querySelectorAll('[data-hud]')].filter((e) => c2.shown(e));
      els.hud = c2.common(hud);
      els.pause = root.querySelector('button[data-action="pause"]');
      els.roster = root.querySelector('[data-roster]');
    }
    const rr = c2.rect(root);
    const out = { root: rr, missing: [], outside: [], overlaps: [] };
    const names = Object.keys(els).filter((k) => { if (!els[k] || !c2.shown(els[k])) { out.missing.push(k); return false; } return true; });
    for (const k of names) {
      const r = c2.rect(els[k]);
      if (r.left < rr.left - 0.5 || r.top < rr.top - 0.5 || r.right > rr.right + 0.5 || r.bottom > rr.bottom + 0.5) out.outside.push(k + ' ' + JSON.stringify([r.left, r.top, r.right, r.bottom].map((v) => +v.toFixed(1))) + ' root ' + JSON.stringify([rr.left, rr.top, rr.right, rr.bottom].map((v) => +v.toFixed(1))));
    }
    for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) {
      const a = els[names[i]], b = els[names[j]];
      if (a.contains(b) || b.contains(a)) continue;
      const x = c2.inter(c2.rect(a), c2.rect(b));
      if (x && x.width > 0.5 && x.height > 0.5) out.overlaps.push(names[i] + ' x ' + names[j] + ' ' + x.width.toFixed(1) + 'x' + x.height.toFixed(1));
    }
    return out;
  };
  window.__c2p = { read };
})();
`;
const boxProblems = (r, label) => [
  ...r.missing.map((k) => `${label}: ${k} missing or not shown`),
  ...r.outside.map((k) => `${label}: outside the game frame: ${k}`),
  ...r.overlaps.map((k) => `${label}: overlap ${k}`),
];

for (const size of PORTRAIT) {
  test(`C2.13 v3.14 [${sizeName(size)} touch portrait] rotate state and watch match: banner, rotate panel / heading / Watch button, HUD, pause button and roster stay inside the game frame and do not overlap`, async () => {
    const o = await openGame({ path: devUrl({ seed: 3, launch: 1, debug: 1 }), size, touch: true });
    try {
      await ensureLaunched(o.page);
      await waitPhase(o.page, 'rotate', 5000);
      await waitLayoutStill(o.page);
      await installC2(o.page);
      await o.page.evaluate(BOXES);
      const p = boxProblems(await o.page.evaluate(() => window.__c2p.read('rotate')), 'rotate');
      const w = await o.page.evaluate(() => { const b = window.__gh.root().querySelector('[data-rotate-hint] button[data-action="watch"]'); if (!b) return null; b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
      assert.ok(w, 'setup: Watch button in the rotate panel missing');
      await o.page.touchscreen.tap(R0(w.x), R0(w.y));
      await waitPhase(o.page, 'playing', 5000);
      await waitLayoutStill(o.page);
      p.push(...boxProblems(await o.page.evaluate(() => window.__c2p.read('watch')), 'watch'));
      assert.deepEqual(p, []);
      assert.deepEqual(o.errors, []);
    } finally {
      await closeAll(o.context);
    }
  });
}

// ---------- modifier keys and steering ----------
async function turnCheck(page, rudder, label) {
  const before = await getState(page);
  await naval(page, 'advance', 1);
  const after = await getState(page);
  const want = replayStep(before, input({ rudder }));
  const other = replayStep(before, input({ rudder: rudder === 1 ? 0 : 1 }));
  if (Math.abs(want.ships[0].heading - other.ships[0].heading) < 1e-4) throw new Error(`setup (${label}): rudder 0 and 1 give the same heading`);
  const off = Math.abs(after.ships[0].heading - want.ships[0].heading);
  return off > 1e-9 ? [`${label}: heading ${after.ships[0].heading.toFixed(6)}, rudder ${rudder} replay ${want.ships[0].heading.toFixed(6)}`] : [];
}
for (const mod of ['Control', 'Alt', 'Meta']) {
  test(`C2.13 v3.15 [1280x800 mouse, DD] D held, ${mod} held: still turning right; ${mod} released: held keys cleared (no turn)`, async () => {
    const o = await openDebug({ seed: 5, ship: 'DD', difficulty: 'recruit' });
    const { page, context, errors } = o;
    try {
      await naval(page, 'freeze');
      await rootFocus(page);
      await parkReds(page);
      await naval(page, 'placeShip', 0, 800, 450);
      await page.keyboard.down('d');
      const p = await turnCheck(page, 1, 'D held');
      await page.keyboard.down(mod);
      // v28.1 (plan v3.15): the same for all three modifiers.
      for (let i = 0; i < 3; i++) p.push(...(await turnCheck(page, 1, `${mod} held, frame ${i + 1}`)));
      await page.keyboard.up(mod);
      for (let i = 0; i < 2; i++) p.push(...(await turnCheck(page, 0, `${mod} released, frame ${i + 1}`)));
      await page.keyboard.up('d');
      assert.deepEqual(p, []);
      assert.deepEqual(errors, []);
    } finally {
      await closeAll(context);
    }
  });
}

// ---------- back to mouse mode only on a real move ----------
const pmove = (page, x, y) => page.evaluate(([px, py]) => {
  const t = document.elementFromPoint(px, py) || document.body;
  t.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, pointerType: 'mouse', isPrimary: true, clientX: px, clientY: py, screenX: px, screenY: py, button: -1, buttons: 0, bubbles: true, cancelable: true, composed: true, view: window }));
  return t.tagName;
}, [x, y]);

test('C2.13 v3.14 [1280x800 mouse, DD] after R the mode is keyboard; a pointermove at the last mouse position keeps keyboard mode; a pointermove 6 / 4 px away switches to mouse mode', async () => {
  const o = await openDebug({ seed: 5, ship: 'DD', difficulty: 'recruit' });
  const { page, context, errors } = o;
  try {
    await naval(page, 'freeze');
    await rootFocus(page);
    await installC2(page);
    const box = await canvasBox(page);
    const c = { x: R0(box.left + box.width * 0.5), y: R0(box.top + box.height * 0.35) };
    await page.mouse.move(c.x, c.y + 1);
    await page.mouse.move(c.x, c.y);
    let { d } = await advanceDraw(page, 1);
    assert.equal(items(d, 'reticle').length, 1, 'setup: mouse mode (reticle) before the restart');
    await page.keyboard.press('Escape');
    await waitPhase(page, 'paused', 3000);
    await rootFocus(page);
    await page.keyboard.press('r');
    await waitPhase(page, 'playing', 5000);
    await naval(page, 'freeze');
    await rootFocus(page);
    await waitLayoutStill(page);
    const kb = async (label) => {
      const r = await advanceDraw(page, 1);
      const out = [];
      if (items(r.d, 'reticle').length) out.push(`${label}: reticle drawn (mouse mode)`);
      const ship = toLocal(box, r.s.ships[0]);
      const ring = items(r.d, 'reloadRing')[0];
      if (!ring || Math.abs(ring.x - ship.x - 28) > 1.5 || Math.abs(ring.y - ship.y + 28) > 1.5) out.push(`${label}: reloadRing ${JSON.stringify(ring)} not at (+28, -28) of the ship`);
      return out;
    };
    const p = await kb('after R');
    const t1 = await pmove(page, c.x, c.y);
    if (t1 !== 'CANVAS') throw new Error(`setup: the point is over ${t1}, not the canvas`);
    p.push(...(await kb('pointermove at the same position')));
    await pmove(page, c.x + 6, c.y + 4);
    ({ d } = await advanceDraw(page, 1));
    const rt = items(d, 'reticle');
    if (rt.length !== 1) p.push(`pointermove 6 / 4 px away: ${rt.length} reticle items, expected 1 (mouse mode)`);
    else if (Math.abs(rt[0].x - (c.x + 6 - box.left)) > 1 || Math.abs(rt[0].y - (c.y + 4 - box.top)) > 1) p.push(`pointermove 6 / 4 px away: reticle at (${rt[0].x.toFixed(1)}, ${rt[0].y.toFixed(1)})`);
    assert.deepEqual(p, []);
    assert.deepEqual(errors, []);
  } finally {
    await closeAll(context);
  }
});
