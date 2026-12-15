// B plan 4.9 (review round 2) items 1, 2 and 4. Runs on both engines (no CDP). ASCII-only.
// Item 1: root focused, frozen, DD. D down (turning), then Control / Alt / Meta down, then D up while the modifier
//   is held: the next 30 frames equal a Node replay with no input (the keyup removed D although a modifier was
//   down); then the modifier up: again 30 frames with no input. Every keyup of D that carried a modifier is not
//   defaultPrevented (window bubble listener added last). Separately: D down, Control (or Alt) down and up with no
//   D keyup -> the next 30 frames have no rudder (releasing Control / Alt clears the held keys; Meta is covered by
//   b3_review1_misc). The 4.8 keydown checks stay in b3_review1_misc.
// Item 2: touch 812x375, launch=1&debug=1. The page wraps scrollIntoView / scrollTo / scrollBy / scroll before it
//   loads. In a fullscreen state (watch playing, watch paused, watch over, player over) a 3000 px spacer is put at
//   the start of body and the window is scrolled to the top, so the root's place in the page is off-screen. Then
//   the viewport turns to 375x812: within 2 s the root must be at least half visible (visible height >= half of
//   min(root height, viewport height)); a scroll call alone does not count (v19). Also: in portrait watch,
//   window scrolled to the top (root off-screen), plain height changes 740 / 812 / 700 leave scrollY unchanged and
//   make no scroll call.
// Item 4: watch match (mouse 1280x800, and touch portrait 375x812 via the rotate hint's Watch): [data-hud="score"]
//   and [data-hud="streak"] are absent or not visible, the root's visible text (innerText) has no whole word
//   Score / Streak; [data-hud="time"] is visible and its parent's text has the Time label as a whole word (v18: the
//   attribute may mark only the value). Player match: all three visible, each with its label in the parent's text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openGame, openDebug, closeAll, devUrl, naval, getState, waitPhase, ensureLaunched, rootFocus, replay, sleep, IDLE } from './helpers/browser.mjs';
import { openMenu } from './helpers/menu.mjs';
import { assertStateNear } from './helpers/approx.mjs';
import { A_GROUPS } from './helpers/copy_expected.mjs';

const inp = (o) => ({ ...IDLE, ...o });
// Click the one visible button[data-action=<a>] in the root (touch pages may keep hidden copies, e.g. in the rotate
// hint); then wait for the given phase.
async function act(page, a, phase) {
  const n = await page.evaluate((x) => {
    const bs = [...window.__gh.root().querySelectorAll(`button[data-action="${x}"]`)].filter((b) => window.__gh.visible(b));
    if (bs.length === 1) bs[0].click();
    return bs.length;
  }, a);
  assert.equal(n, 1, `setup: visible button[data-action="${a}"] count`);
  await waitPhase(page, phase, 5000);
}
const L = { width: 812, height: 375 };
const P = { width: 375, height: 812 };
const SPY = `(() => {
  window.__scrollCalls = [];
  const wrap = (obj, name) => { const f = obj[name]; obj[name] = function (...a) { window.__scrollCalls.push(name); return f.apply(this, a); }; };
  wrap(Element.prototype, 'scrollIntoView'); wrap(Element.prototype, 'scrollTo'); wrap(Element.prototype, 'scrollBy');
  wrap(window, 'scrollTo'); wrap(window, 'scrollBy'); wrap(window, 'scroll');
})();`;

// ---------- item 1 ----------
async function keyPage() {
  const o = await openDebug({ seed: 7, ship: 'DD' });
  await naval(o.page, 'freeze');
  await rootFocus(o.page);
  await o.page.evaluate(() => { window.__ku17 = []; window.addEventListener('keyup', (e) => window.__ku17.push([e.key, e.ctrlKey, e.metaKey, e.altKey, e.defaultPrevented])); });
  return o;
}
async function turning(page, what) {
  const s = await getState(page);
  await page.keyboard.down('d');
  await naval(page, 'advance', 10);
  assertStateNear(await getState(page), replay(s, 10, inp({ rudder: 1 })), `setup (${what}): D held turns`);
}
async function idle30(page, msg) {
  await sleep(50);
  const s = await getState(page);
  await naval(page, 'advance', 30);
  assertStateNear(await getState(page), replay(s, 30, null), msg);
}

test('B3 4.9 item 1 [1280x800 mouse] D down, modifier (Control / Alt / Meta) down, D up, modifier up: the D keyup with the modifier held removes D (30 frames = no-input replay, twice) and is not defaultPrevented', async () => {
  const { page, context } = await keyPage();
  try {
    for (const mod of ['Control', 'Alt', 'Meta']) {
      await turning(page, mod);
      await page.keyboard.down(mod);
      await page.keyboard.up('d');
      await idle30(page, `D released while ${mod} was held: the ship still turns (B plan 4.9 item 1: game-key keyup is always handled)`);
      await page.keyboard.up(mod);
      await idle30(page, `after ${mod} was released too`);
      assert.equal(await page.evaluate(() => window.__gh.phase()), 'playing', `phase after ${mod}`);
    }
    const ku = await page.evaluate(() => window.__ku17);
    const dMod = ku.filter((x) => x[0].toLowerCase() === 'd' && (x[1] || x[2] || x[3]));
    assert.equal(dMod.length, 3, `setup: D keyups with a modifier seen ${JSON.stringify(ku)}`);
    const prevented = dMod.filter((x) => x[4]);
    assert.deepEqual(prevented, [], 'D keyup with a modifier was defaultPrevented (B plan 4.9 item 1)');
  } finally {
    await closeAll(context);
  }
});

test('B3 4.9 item 1 [1280x800 mouse] D held, Control (or Alt) pressed and released with no D keyup: the held keys are cleared (30 frames = no-input replay)', async () => {
  const { page, context } = await keyPage();
  try {
    for (const mod of ['Control', 'Alt']) {
      await turning(page, mod);
      await page.keyboard.down(mod);
      await page.keyboard.up(mod);
      await idle30(page, `D was held when ${mod} went down: after ${mod} is released the rudder must be cleared (B plan 4.9 item 1)`);
      await page.keyboard.up('d');
    }
  } finally {
    await closeAll(context);
  }
});

// ---------- item 2 ----------
async function touchLandscape(params) {
  const o = await openGame({ path: devUrl({ launch: 1, debug: 1, ...params }), size: L, touch: true, initScript: SPY });
  try {
    await ensureLaunched(o.page);
  } catch (e) {
    await closeAll(o.context);
    throw e;
  }
  return o;
}
const rootBox = (page) => page.evaluate(() => { const r = window.__gh.root().getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, height: r.height, vw: innerWidth, vh: innerHeight }; });
const halfVisible = (r) => r.height > 0 && Math.max(0, Math.min(r.bottom, r.vh) - Math.max(r.top, 0)) >= 0.5 * Math.min(r.height, r.vh);
async function spacerTop(page) {
  await page.evaluate(() => {
    const d = document.createElement('div');
    d.style.cssText = 'height:3000px;width:1px;';
    d.setAttribute('data-test-spacer', '');
    document.body.prepend(d);
  });
  await page.evaluate(() => window.scrollTo(0, 0));
  await sleep(300);
  await page.evaluate(() => { window.__scrollCalls.length = 0; });
  const h = await page.evaluate(() => document.scrollingElement.scrollHeight);
  assert.ok(h >= 3000, `setup: page scroll height ${h} after the spacer`);
}
async function fullscreenPre(page, what) {
  const r = await rootBox(page);
  assert.ok(Math.abs(r.left) <= 1 && Math.abs(r.top) <= 1 && Math.abs(r.right - r.vw) <= 1 && Math.abs(r.bottom - r.vh) <= 1, `harness precondition (${what}): root should fill the 812x375 viewport, got ${JSON.stringify(r)}`);
}
async function revealAfterPortrait(page) {
  await page.setViewportSize(P);
  let r = null;
  let calls = [];
  for (const t0 = Date.now(); Date.now() - t0 < 2000;) {
    await sleep(100);
    r = await rootBox(page);
    calls = await page.evaluate(() => window.__scrollCalls.slice());
    if (halfVisible(r)) break;
  }
  return { r, calls, phase: await page.evaluate(() => window.__gh.phase()), y: await page.evaluate(() => window.scrollY) };
}

const CASES = {
  'watch playing': async (page) => { await act(page, 'watch', 'playing'); await naval(page, 'freeze'); return 'playing'; },
  'watch paused': async (page) => { await act(page, 'watch', 'playing'); await naval(page, 'freeze'); await act(page, 'pause', 'paused'); return 'paused'; },
  'watch over': async (page) => { await act(page, 'watch', 'playing'); await naval(page, 'freeze'); await naval(page, 'forceResult', 'green'); await waitPhase(page, 'over', 3000); return 'over'; },
  'player over': async (page) => { await naval(page, 'freeze'); await naval(page, 'forceResult', 'green'); await waitPhase(page, 'over', 3000); return null; },
};
for (const [name, enter] of Object.entries(CASES)) {
  test(`B3 4.9 item 2 [812x375 -> 375x812 touch, ${name}] leaving fullscreen scrolls the game into view (3000 px spacer before it, window at the top)`, async () => {
    const player = name.startsWith('player');
    const o = await touchLandscape(player ? { seed: 6, ship: 'DD' } : { seed: 12 });
    try {
      await waitPhase(o.page, player ? 'playing' : 'menu', 5000);
      const keep = await enter(o.page);
      await sleep(300);
      await fullscreenPre(o.page, name);
      await spacerTop(o.page);
      const a = await o.page.evaluate(() => window.__gh.root().getBoundingClientRect().top);
      assert.ok(Math.abs(a) <= 1, `setup: root moved with the spacer (top ${a}); it should stay fixed while fullscreen`);
      const got = await revealAfterPortrait(o.page);
      if (keep) assert.equal(got.phase, keep, `phase after turning to portrait (watch keeps its phase, B plan 4 table)`);
      assert.ok(halfVisible(got.r), `after landscape -> portrait (${name}, phase ${got.phase}) the root is not at least half visible within 2 s (v19: a scroll call alone does not count): root ${JSON.stringify(got.r)}, scrollY ${got.y}, calls ${JSON.stringify(got.calls)} (B plan 4.9 item 2)`);
      assert.deepEqual(o.errors, [], 'page errors');
    } finally {
      await closeAll(o.context);
    }
  });
}

test('B3 4.9 item 2 / 4.8 item 3 [375x812 touch, portrait watch] plain height changes 740 / 812 / 700 do not scroll (scrollY unchanged, no scroll call)', async () => {
  const o = await touchLandscape({ seed: 12 });
  try {
    await waitPhase(o.page, 'menu', 5000);
    await CASES['watch playing'](o.page);
    await spacerTop(o.page);
    const got = await revealAfterPortrait(o.page);
    assert.equal(got.phase, 'playing', 'setup: portrait watch');
    await o.page.evaluate(() => window.scrollTo(0, 0));
    await sleep(600);
    await o.page.evaluate(() => { window.__scrollCalls.length = 0; });
    const y0 = await o.page.evaluate(() => window.scrollY);
    const r0 = await rootBox(o.page);
    assert.ok(y0 <= 1 && !halfVisible(r0), `setup: window at the top with the root off-screen (scrollY ${y0}, root ${JSON.stringify(r0)})`);
    const problems = [];
    for (const h of [740, 812, 700]) {
      await o.page.setViewportSize({ width: 375, height: h });
      await sleep(600);
      const r = await o.page.evaluate(() => ({ y: window.scrollY, calls: window.__scrollCalls.slice(), phase: window.__gh.phase() }));
      if (Math.abs(r.y - y0) > 1) problems.push(`height ${h}: scrollY ${r.y}, was ${y0}`);
      if (r.calls.length) problems.push(`height ${h}: page called ${r.calls.join(', ')}`);
      if (r.phase !== 'playing') problems.push(`height ${h}: phase ${r.phase}`);
    }
    assert.deepEqual(problems, [], 'plain resize in portrait watch must not scroll (B plan 4.9 item 2: a plain resize still does not scroll)');
  } finally {
    await closeAll(o.context);
  }
});

// ---------- item 4 ----------
const hudRead = (page) => page.evaluate(() => {
  // v18: [data-hud=k] may mark only the value (B1 markup: <span>Time <b data-hud="time">4:00</b></span>), so the
  // label is looked for in the parent's text.
  const norm = (t) => t.replace(/\s+/g, ' ').trim();
  const one = (k) => { const e = document.querySelector(`[data-hud="${k}"]`); return e ? { visible: window.__gh.visible(e), text: norm(e.textContent), around: norm((e.parentElement || e).textContent) } : null; };
  return { time: one('time'), score: one('score'), streak: one('streak'), text: window.__gh.root().innerText.replace(/\s+/g, ' ') };
});
const labelled = (x, label) => new RegExp(`\\b${label}\\b`).test(x.around);
function watchHudProblems(h) {
  const out = [];
  for (const k of ['score', 'streak']) if (h[k] && h[k].visible) out.push(`[data-hud="${k}"] visible: ${JSON.stringify(h[k].text)}`);
  for (const w of [A_GROUPS.hud.score, A_GROUPS.hud.streak]) if (new RegExp(`\\b${w}\\b`).test(h.text)) out.push(`visible root text has ${JSON.stringify(w)}: ${JSON.stringify(h.text.slice(0, 200))}`);
  if (!h.time || !h.time.visible) out.push('[data-hud="time"] missing or not visible');
  else if (!labelled(h.time, A_GROUPS.hud.time)) out.push(`[data-hud="time"] text ${JSON.stringify(h.time.text)}, parent text ${JSON.stringify(h.time.around)}: no Time label next to the value`);
  return out;
}

test('B3 4.9 item 4 [1280x800 mouse] watch match: HUD has Time but no Score and no Streak; a player match shows all three', async () => {
  const w = await openMenu({ seed: 12 });
  try {
    await act(w.page, 'watch', 'playing');
    await naval(w.page, 'freeze');
    await naval(w.page, 'advance', 5);
    await sleep(200);
    assert.deepEqual(watchHudProblems(await hudRead(w.page)), [], 'watch HUD (B plan 4.9 item 4)');
  } finally {
    await closeAll(w.context);
  }
  const p = await openDebug({ seed: 12, ship: 'DD' });
  try {
    await naval(p.page, 'freeze');
    await naval(p.page, 'advance', 5);
    await sleep(200);
    const h = await hudRead(p.page);
    for (const k of ['time', 'score', 'streak']) assert.ok(h[k] && h[k].visible && labelled(h[k], A_GROUPS.hud[k]), `player match [data-hud="${k}"] ${JSON.stringify(h[k])}`);
  } finally {
    await closeAll(p.context);
  }
});

test('B3 4.9 item 4 [375x812 touch] portrait watch (Watch in the rotate hint): HUD has Time but no Score and no Streak', async () => {
  const o = await openGame({ path: devUrl({ launch: 1, debug: 1, seed: 12 }), size: P, touch: true });
  try {
    await ensureLaunched(o.page);
    await waitPhase(o.page, 'rotate', 5000);
    await act(o.page, 'watch', 'playing');
    await naval(o.page, 'freeze');
    await naval(o.page, 'advance', 5);
    await sleep(200);
    assert.deepEqual(watchHudProblems(await hudRead(o.page)), [], 'portrait watch HUD (B plan 4.9 item 4)');
  } finally {
    await closeAll(o.context);
  }
});
