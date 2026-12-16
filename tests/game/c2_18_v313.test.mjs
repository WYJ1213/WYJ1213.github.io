// Stage C2, plan C v3.13 C2.13 additions (rules marked v3.13). ASCII-only.
// Modifier keys: macOS drops the keyup of a key released while Cmd is held, so with the special key (U or E) held,
//   a keydown or keyup of Meta, Control or Alt cancels the special: no fan, no volley, lock reset; the next press of
//   the special key works. The page receives synthetic KeyboardEvents dispatched on the focused game root (isTrusted
//   false), because a real U keyup cannot be suppressed and Playwright would send the next U keydown as a repeat.
//   Sequence: U (or E) down, 320 ms (fan shown), modifier down, modifier up, no U keyup (one variant sends the stray U
//   keyup afterwards) -> no fan on the next frame, no volley on the next three frames; then a full U tap (down, 60 ms,
//   up) -> one volley along the bow (no target) on the next frame.
// Production build: no JS file under out/ contains "torpedoFan", "radarWave" or "reticle" (the drawLog item names);
//   control: the game JS is there (GAME_COPY.start appears in some file).
// Mouse moves while running: with the game running (not frozen, not paused) in mouse mode, pointer moves do not add
//   draws: over about 1 s with >= 30 pointermoves received by the canvas, the drawId increase is <= the game frames
//   advanced in that time + 2 (v28; v27 compared with the requestAnimationFrame count).
// Reduced motion: with prefers-reduced-motion the reticle scale stays 1 on every frame from the shot until 30 frames
//   after the reload ends (it only changes colour); a CA radar still draws its waves (game information).
// Screen readers: the menu keycap row sits in an element with role="group" and aria-label = GAME_COPY.help; the Aim
//   assist button has aria-label "Aim assist" in both states, aria-pressed "true" / "false" follows the state and the
//   visible On / Off text stays (svg aria-hidden of the banner: c2_16).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { openDebug, openGame, closeAll, naval, getState, rootFocus, waitPhase, ensureLaunched, devUrl, sleep, E, PROD_OUT, requireOut } from './helpers/browser.mjs';
import {
  drawLog, redraw, advanceDraw, currentDraw, items, canvasBox, parkReds, installC2, torpedoProblems, input, torpedoEvents, radarEvents, C2_HELP,
} from './helpers/c2.mjs';
import { loadGameCopy } from './helpers/copy_expected.mjs';

const EXACT = 1e-6;
const R0 = Math.round;

async function frozen(ship = 'DD', opts = {}) {
  const o = await openDebug({ seed: 5, ship, difficulty: 'recruit' }, opts);
  await naval(o.page, 'freeze');
  await rootFocus(o.page);
  await installC2(o.page);
  return o;
}
const key = (page, type, k, mods = {}) => page.evaluate(([t, kk, m]) => {
  const codes = { u: 'KeyU', e: 'KeyE', Meta: 'MetaLeft', Control: 'ControlLeft', Alt: 'AltLeft' };
  const el = document.activeElement || document.body;
  el.dispatchEvent(new KeyboardEvent(t, { key: kk, code: codes[kk] || kk, bubbles: true, cancelable: true, composed: true, metaKey: !!m.meta, ctrlKey: !!m.ctrl, altKey: !!m.alt }));
}, [type, k, mods]);

for (const [k, mod, stray] of [['u', 'Meta', false], ['u', 'Meta', true], ['e', 'Control', false], ['u', 'Alt', false]]) {
  test(`C2.13 [1280x800 mouse, DD, synthetic keys] ${k.toUpperCase()} held, ${mod} pressed and released${stray ? ', then the stray U keyup' : ', no U keyup'}: the fan goes, nothing fires; the next full U tap fires one volley`, async () => {
    const { page, context, errors } = await frozen();
    try {
      await parkReds(page);
      const flag = { Meta: 'meta', Control: 'ctrl', Alt: 'alt' }[mod];
      await key(page, 'keydown', k);
      await sleep(320);
      let d = await drawLog(page);
      for (const t0 = Date.now(); !(d && items(d, 'torpedoFan').length) && Date.now() - t0 < 1000;) { await sleep(20); d = await drawLog(page); }
      assert.equal(items(d, 'torpedoFan').length, 1, `setup: fan while ${k.toUpperCase()} is held`);
      await key(page, 'keydown', mod, { [flag]: true });
      await key(page, 'keyup', mod, {});
      const p = [];
      let r = await advanceDraw(page, 1);
      if (items(r.d, 'torpedoFan').length) p.push(`fan still drawn after ${mod}`);
      if (torpedoEvents(r.s)) p.push(`${torpedoEvents(r.s)} volleys on the frame after ${mod}`);
      if (stray) await key(page, 'keyup', k);
      for (let i = 0; i < 3; i++) {
        r = await advanceDraw(page, 1);
        if (torpedoEvents(r.s)) p.push(`frame ${i + 2}: ${torpedoEvents(r.s)} volleys`);
        if (items(r.d, 'torpedoFan').length) p.push(`frame ${i + 2}: fan drawn`);
      }
      const s = await getState(page);
      if (s.ships[0].specialCd !== 0) p.push(`special used (specialCd ${s.ships[0].specialCd})`);
      await key(page, 'keydown', 'u');
      await sleep(60);
      await key(page, 'keyup', 'u');
      await naval(page, 'advance', 1);
      p.push(...torpedoProblems(s, await getState(page), input({ special: true, specialAt: null }), EXACT, 'the next full U tap'));
      assert.deepEqual(p, []);
      assert.deepEqual(errors, []);
    } finally {
      await closeAll(context);
    }
  });
}

function jsFiles(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) jsFiles(f, out);
    else if (e.name.endsWith('.js')) out.push(f);
  }
  return out;
}
test('C2.13 production build out/: no JS file contains the drawLog item names torpedoFan, radarWave or reticle (the game JS is present)', async () => {
  requireOut(true);
  const C = await loadGameCopy();
  const files = jsFiles(PROD_OUT);
  const hits = [];
  let game = 0;
  for (const f of files) {
    const t = fs.readFileSync(f, 'utf8');
    if (t.includes(C.start)) game++;
    for (const w of ['torpedoFan', 'radarWave', 'reticle']) {
      const n = t.split(w).length - 1;
      if (n) hits.push(`${path.relative(PROD_OUT, f)}: ${w} x ${n}`);
    }
  }
  assert.ok(files.length > 0 && game > 0, `setup: ${files.length} JS files, ${game} with GAME_COPY.start`);
  assert.deepEqual(hits, []);
});

// v28: the bound is the number of game frames advanced in the window (+ 2), and the page counts the pointermove events
// the canvas actually received (>= 30). An implementation that draws on every pointermove makes at least
// frames + pointermoves draws and fails; the plan's frozen-game redraw on a move (needed by the tests) is not involved
// because the game runs here. (Counting draws while frozen cannot be used: the plan requires frozen moves to redraw.)
test('C2.13 [1280x800 mouse, DD, running] pointer moves do not add draws: over about 1 s with >= 30 pointermoves on the canvas the drawId grows by at most the game frames advanced + 2', async () => {
  const o = await openDebug({ seed: 5, ship: 'DD', difficulty: 'recruit' });
  const { page, context, errors } = o;
  try {
    await installC2(page);
    const box = await canvasBox(page);
    const c = { x: R0(box.left + box.width * 0.5), y: R0(box.top + box.height * 0.35) };
    await page.mouse.move(c.x, c.y);
    await sleep(300);
    assert.equal(await page.evaluate(() => window.__gh.phase()), 'playing', 'setup: not playing');
    assert.equal(items(await drawLog(page), 'reticle').length, 1, 'setup: mouse mode reticle');
    await page.evaluate(() => {
      const cv = document.querySelector('canvas[data-naval-canvas]');
      const g = { moves: 0, d0: window.__naval.drawLog().drawId, t0: window.__naval.getState().tick };
      g.f = (e) => { if (e.target === cv && e.pointerType === 'mouse') g.moves++; };
      window.addEventListener('pointermove', g.f, true);
      window.__mv = g;
    });
    let sent = 0;
    for (const t0 = Date.now(); Date.now() - t0 < 1000;) {
      await page.mouse.move(c.x + (sent % 2 ? 9 : -9), c.y + (sent % 3) * 4);
      sent++;
    }
    const r = await page.evaluate(() => { const g = window.__mv; window.removeEventListener('pointermove', g.f, true); return { moves: g.moves, draws: window.__naval.drawLog().drawId - g.d0, frames: window.__naval.getState().tick - g.t0 }; });
    assert.ok(r.moves >= 30 && r.frames >= 20, `setup: ${r.moves} pointermoves on the canvas (${sent} sent), ${r.frames} game frames`);
    assert.equal(await page.evaluate(() => window.__gh.phase()), 'playing', 'setup: the match left playing during the check');
    assert.ok(r.draws <= r.frames + 2, `${r.draws} draws for ${r.frames} game frames with ${r.moves} pointermoves on the canvas`);
    assert.deepEqual(errors, []);
  } finally {
    await closeAll(context);
  }
});

test('C2.13 [1280x800 mouse, DD, prefers-reduced-motion] the reticle scale stays 1 from the shot until 30 frames after the reload ends', async () => {
  const { page, context, errors } = await frozen('DD', { reducedMotion: 'reduce' });
  try {
    const box = await canvasBox(page);
    await redraw(page, () => page.mouse.move(R0(box.left + box.width * 0.5), R0(box.top + box.height * 0.35)), 'mouse move');
    await page.keyboard.press('j');
    let { s, d } = await advanceDraw(page, 1);
    assert.ok(s.ships[0].reload > 0, 'setup: J did not fire');
    const bad = [];
    let done = null;
    for (let i = 0; i < 200; i++) {
      const rt = items(d, 'reticle')[0];
      if (!rt) { bad.push(`tick ${s.tick}: no reticle`); break; }
      if (Math.abs(rt.scale - 1) > 1e-9) bad.push(`tick ${s.tick}: scale ${rt.scale}`);
      if (done === null && s.ships[0].reload === 0) done = s.tick;
      if (done !== null && s.tick - done >= 30) break;
      ({ s, d } = await advanceDraw(page, 1));
    }
    assert.ok(done !== null, 'setup: reload never reached 0');
    assert.deepEqual(bad.slice(0, 10), [], `${bad.length} frames with the reticle scaled`);
    assert.deepEqual(errors, []);
  } finally {
    await closeAll(context);
  }
});

test('C2.13 [1280x800 mouse, CA, prefers-reduced-motion] the own radar still draws its waves', async () => {
  const { page, context, errors } = await frozen('CA', { reducedMotion: 'reduce' });
  try {
    await parkReds(page);
    await page.keyboard.press('u');
    let { s, d } = await advanceDraw(page, 1);
    assert.equal(radarEvents(s), 1, 'setup: U did not fire the radar');
    let waves = items(d, 'radarWave').filter((x) => x.shipId === 0).length;
    for (let i = 0; i < 20 && !waves; i++) { ({ d } = await advanceDraw(page, 1)); waves = items(d, 'radarWave').filter((x) => x.shipId === 0).length; }
    assert.ok(waves > 0, 'no radarWave item of the own CA within 20 frames with reduced motion');
    assert.deepEqual(errors, []);
  } finally {
    await closeAll(context);
  }
});

test('C2.13 [1280x800 mouse] screen readers: the keycap row has role="group" and aria-label GAME_COPY.help; Aim assist has aria-label "Aim assist" in both states with aria-pressed following the state and the On / Off text visible', async () => {
  const C = await loadGameCopy();
  assert.equal(C.help, C2_HELP, 'setup: GAME_COPY.help is not the plan text');
  const o = await openGame({ path: devUrl({ seed: 5, launch: 1, debug: 1 }) });
  try {
    await ensureLaunched(o.page);
    await waitPhase(o.page, 'menu', 5000);
    await installC2(o.page);
    const g = await o.page.evaluate((help) => {
      const ks = window.__c2.kbds(window.__c2.menuPanel());
      const groups = [...window.__gh.root().querySelectorAll('[role="group"]')].filter((e) => e.getAttribute('aria-label') === help);
      return { kbds: ks.length, groups: groups.length, holds: groups.some((e) => ks.length > 0 && ks.every((k) => e.contains(k))) };
    }, C.help);
    const p = [];
    if (g.groups < 1 || !g.holds) p.push(`keycap group: ${JSON.stringify(g)}`);
    const read = () => o.page.evaluate(() => {
      const bs = [...window.__gh.root().querySelectorAll('button')].filter((b) => /Aim assist/.test(b.getAttribute('aria-label') || '') || /Aim assist/.test(b.textContent || ''));
      if (bs.length !== 1) return { count: bs.length };
      const b = bs[0];
      b.setAttribute('data-c2-aim', '1');
      return { count: 1, label: b.getAttribute('aria-label'), pressed: b.getAttribute('aria-pressed'), text: (b.innerText || '').replace(/\s+/g, ' ').trim() };
    });
    let a = await read();
    const want = (pressed, word) => a.count === 1 && a.label === 'Aim assist' && a.pressed === pressed && new RegExp(`\\b${word}\\b`).test(a.text);
    if (!want('true', 'On')) p.push(`default: ${JSON.stringify(a)}`);
    if (a.count === 1) {
      await o.page.click('[data-c2-aim]');
      a = await read();
      if (!want('false', 'Off')) p.push(`after one click: ${JSON.stringify(a)}`);
      await o.page.click('[data-c2-aim]');
      a = await read();
      if (!want('true', 'On')) p.push(`after two clicks: ${JSON.stringify(a)}`);
    }
    assert.deepEqual(p, []);
  } finally {
    await closeAll(o.context);
  }
});
