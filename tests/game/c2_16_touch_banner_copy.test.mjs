// Stage C2, plan C v3.13 C2.13: touch special key ready flash only once, portrait banner not covering other content,
// visible punctuation in copy.ts, decorative svg aria-hidden, cooling arc not drawn at progress 0. ASCII-only.
// Flash (C2.10 / C2.13): the flash is an --acc (#9FE3FF) circle of radius R + 3 (1.5 px) at alpha > 0.1 on the
//   special key (R = 26, same probe as c2_11). Once the key becomes ready the flash shows (within 600 ms of wall time,
//   frozen game) and is gone after 3 s and 180 more frames; then pause + Continue, and rotate to portrait and back
//   (the touch keys unmount and mount again) + Continue: no flash in 600 ms nor over 10 more frames.
// Banner (C2.13 fifth rule): the banner box = the lowest common ancestor of the element holding the Watch-only sentence
//   and the shown element whose own text is "!" (v3.11: a white text "!"). Its bounding box intersects (> 0.5 px in
//   both directions) no shown text line (text node client rects, 2 x 2 px or larger) and no shown button in the game
//   frame ([data-game-frame], else the game root) outside the banner. copy.rotate is shown and its top is not above
//   the banner bottom (0.5 px). Rotate state and portrait watch match, 375x812 and 430x932.
// Punctuation (C2.13 sixth rule): GAME_COPY has a text that is "!" and one that is "/" (spaces allowed); the game
//   sources src/game/*.tsx have no JSX text that is only "!" or "/" (e.g. <b>!</b>, </kbd>/<kbd>) and no string
//   expression {'!'} / {'/'}; the rendered "!" glyph and the text between the U and Right-click keycaps equal those
//   GAME_COPY texts after trimming.
// aria-hidden (C2.13, v3.13): every svg inside the banner has aria-hidden="true".
// Cooling arc start (C2.13, v3.13): on the frame a key's cooldown starts (reload / specialCd at the full value, progress
//   0), no shown SVG stroke in the fire or special key has a zero-length dash with a round or square cap (it would draw
//   a dot at the top): first dash value <= 0.01, or a path / line of total length 0 with no dash array.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDebug, openGame, closeAll, naval, getState, rootFocus, waitPhase, ensureLaunched, devUrl, sizeName, sleep, E } from './helpers/browser.mjs';
import { installC2, C2_WATCH_ONLY } from './helpers/c2.mjs';
import { loadGameCopy, stringLeaves } from './helpers/copy_expected.mjs';

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../src/game');
const SPECIAL = 'button[data-touch-special]';
const FIRE = 'button[data-touch-fire]';

const FLASH = `
(() => {
  const c2 = window.__c2;
  const ACC = [159, 227, 255];
  const same = (v) => !!v && v.every((x, i) => Math.abs(x - ACC[i]) <= 1);
  const chain = (e, key) => { let o = 1; for (let n = e; n && n !== key.parentElement; n = n.parentElement) o *= parseFloat(getComputedStyle(n).opacity); return o; };
  const probe = (sel, R) => {
    const key = window.__gh.root().querySelector(sel);
    if (!key) return null;
    const els = [key, ...key.querySelectorAll('*')].filter((e) => getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden');
    const circles = [];
    for (const e of els) {
      const cs = getComputedStyle(e);
      if (e instanceof SVGGeometryElement && e.tagName.toLowerCase() === 'circle' && /^rgb/.test(cs.stroke) && same(c2.rgb(cs.stroke))) {
        const m = e.getScreenCTM();
        const k = m ? Math.hypot(m.a, m.b) : 1;
        circles.push({ r: e.r.baseVal.value * k, w: parseFloat(cs.strokeWidth) * k, a: c2.alpha(cs.stroke) * parseFloat(cs.strokeOpacity) * chain(e, key) });
      } else if (!(e instanceof SVGElement)) {
        const r = e.getBoundingClientRect();
        const round = parseFloat(cs.borderTopLeftRadius) >= 0.4 * r.width || /50%/.test(cs.borderTopLeftRadius);
        if (round && parseFloat(cs.borderTopWidth) > 0 && same(c2.rgb(cs.borderTopColor))) circles.push({ r: r.width / 2, w: parseFloat(cs.borderTopWidth), a: c2.alpha(cs.borderTopColor) * chain(e, key) });
      }
    }
    return { circles, flash: circles.filter((c) => Math.abs(c.r - (R + 3)) <= 1.5 && c.a > 0.1).length, ring: circles.filter((c) => Math.abs(c.r - R) <= 2 && Math.abs(c.w - 1) <= 0.3).length };
  };
  // Zero-length dashes with a round / square cap (a dot) among the shown strokes of a key.
  const dots = (sel) => {
    const key = window.__gh.root().querySelector(sel);
    if (!key) return null;
    const out = [];
    for (const e of key.querySelectorAll('*')) {
      if (!(e instanceof SVGGeometryElement)) continue;
      const cs = getComputedStyle(e);
      if (cs.display === 'none' || cs.visibility === 'hidden' || cs.stroke === 'none' || !/^rgb/.test(cs.stroke)) continue;
      if (c2.alpha(cs.stroke) * parseFloat(cs.strokeOpacity) * chain(e, key) <= 0.01 || parseFloat(cs.strokeWidth) <= 0) continue;
      if (cs.strokeLinecap !== 'round' && cs.strokeLinecap !== 'square') continue;
      const dash = cs.strokeDasharray;
      let zero = false;
      if (!dash || dash === 'none') {
        const t = e.tagName.toLowerCase();
        if ((t === 'path' || t === 'line' || t === 'polyline') && e.getTotalLength() < 0.01) zero = true;
      } else if (parseFloat(dash.split(/[\\s,]+/)[0]) <= 0.01) zero = true;
      if (zero) out.push({ tag: e.tagName, dash, cap: cs.strokeLinecap, stroke: cs.stroke });
    }
    return out;
  };
  window.__c2t = { probe, dots };
})();
`;

async function touchGame() {
  const o = await openDebug({ seed: 5, ship: 'DD', difficulty: 'recruit' }, { size: { width: 812, height: 375 }, touch: true });
  await naval(o.page, 'freeze');
  await installC2(o.page);
  await o.page.evaluate(FLASH);
  return o;
}
const probe = (page) => page.evaluate((s) => window.__c2t.probe(s, 26), SPECIAL);
async function flashes(page, ms = 600) {
  let seen = 0;
  let missing = 0;
  for (const t0 = Date.now(); Date.now() - t0 < ms;) {
    const pr = await probe(page);
    if (!pr) missing++; else if (pr.flash) seen++;
    await sleep(30);
  }
  return { seen, missing };
}
async function tapButton(page, sel) {
  const c = await page.evaluate((s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, sel);
  if (!c) throw new Error(`setup: ${sel} missing`);
  await page.touchscreen.tap(Math.round(c.x), Math.round(c.y));
}

test('C2.13 [812x375 touch, DD] the special key flashes once when it becomes ready; pause + Continue and rotate to portrait and back + Continue do not flash it again', async () => {
  const { page, context, errors } = await touchGame();
  try {
    await naval(page, 'setInput', { gear: 0, rudder: 0, fireAt: null, fireForward: false, special: true });
    await naval(page, 'advance', 1);
    await naval(page, 'setInput', null);
    let s = await getState(page);
    await naval(page, 'advance', Math.max(0, Math.round(s.ships[0].specialCd * 60) - 1));
    s = await getState(page);
    for (let i = 0; i < 5 && s.ships[0].specialCd > 0; i++) { await naval(page, 'advance', 1); s = await getState(page); }
    assert.equal(s.ships[0].specialCd, 0, 'setup: special not ready');
    const first = await flashes(page);
    assert.ok(first.seen > 0, 'no flash within 600 ms of becoming ready');
    await sleep(3000);
    await naval(page, 'advance', 180);
    await sleep(100);
    const p = [];
    if ((await probe(page)).flash) p.push('flash still shown 3 s and 180 frames after becoming ready');
    // Pause + Continue.
    await rootFocus(page);
    await page.keyboard.press('Escape');
    await waitPhase(page, 'paused', 3000);
    await tapButton(page, '[data-pause] button[data-action="resume"]');
    await waitPhase(page, 'playing', 3000);
    let f = await flashes(page);
    for (let i = 0; i < 10; i++) { await naval(page, 'advance', 1); if ((await probe(page) || {}).flash) f.seen++; }
    if (f.seen || f.missing) p.push(`after pause + Continue: flash seen ${f.seen} times, key missing ${f.missing} times`);
    // Rotate (keys unmount) and back.
    await page.setViewportSize({ width: 375, height: 812 });
    await waitPhase(page, 'rotate', 3000);
    await page.setViewportSize({ width: 812, height: 375 });
    await waitPhase(page, 'paused', 3000);
    await tapButton(page, '[data-pause] button[data-action="resume"]');
    await waitPhase(page, 'playing', 3000);
    f = await flashes(page);
    for (let i = 0; i < 10; i++) { await naval(page, 'advance', 1); if ((await probe(page) || {}).flash) f.seen++; }
    if (f.seen || f.missing) p.push(`after rotate and back + Continue: flash seen ${f.seen} times, key missing ${f.missing} times`);
    const pr = await probe(page);
    if (!pr || pr.ring !== 1) p.push(`after remount: the special key 1 px ring not found (${JSON.stringify(pr)})`);
    assert.equal((await getState(page)).ships[0].specialCd, 0, 'setup: special no longer ready');
    assert.deepEqual(p, []);
    assert.deepEqual(errors, []);
  } finally {
    await closeAll(context);
  }
});

// ---------- portrait banner ----------
const BANNER = `
(() => {
  const c2 = window.__c2;
  const want = ${JSON.stringify(C2_WATCH_ONLY)};
  const vis = (e) => !!e && typeof e.checkVisibility === 'function' && e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
  const bar = () => {
    const root = window.__gh.root();
    const all = [...root.querySelectorAll('*')].filter((e) => c2.norm(e.textContent).includes(want) && c2.shown(e));
    const sent = all.filter((e) => !all.some((o) => o !== e && e.contains(o)));
    if (sent.length !== 1) return { err: sent.length + ' elements hold the sentence' };
    const bangs = [...root.querySelectorAll('*')].filter((e) => c2.shown(e) && [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data).join('').trim() === '!');
    if (!bangs.length) return { err: 'no shown element with the text "!"' };
    const near = (b) => { const r = b.getBoundingClientRect(), q = sent[0].getBoundingClientRect(); return Math.hypot(r.left - q.left, r.top - q.top); };
    const bang = bangs.sort((a, b) => near(a) - near(b))[0];
    let a = sent[0];
    while (a && !a.contains(bang)) a = a.parentElement;
    return { el: a, bang };
  };
  const overlaps = () => {
    const b = bar();
    if (b.err) return b;
    const root = window.__gh.root();
    const frame = root.closest('[data-game-frame]') || root;
    const br = c2.rect(b.el);
    const hits = [];
    const w = document.createTreeWalker(frame, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      if (!n.data.trim() || !n.parentElement || b.el.contains(n) || !vis(n.parentElement)) continue;
      const rg = document.createRange();
      rg.selectNodeContents(n);
      for (const r of rg.getClientRects()) if (r.width >= 2 && r.height >= 2 && c2.overlap(br, r, 0.5)) hits.push('text ' + JSON.stringify(n.data.trim().slice(0, 40)) + ' in ' + window.__gh.desc(n.parentElement));
    }
    for (const e of frame.querySelectorAll('button')) {
      if (b.el.contains(e) || e.contains(b.el) || !vis(e)) continue;
      const r = e.getBoundingClientRect();
      if (r.width >= 2 && r.height >= 2 && c2.overlap(br, r, 0.5)) hits.push('button ' + window.__gh.desc(e));
    }
    const svgs = [...b.el.querySelectorAll('svg')].map((s) => s.getAttribute('aria-hidden'));
    return { rect: br, hits, svgs, bang: b.bang.textContent.trim() };
  };
  window.__c2v = { overlaps };
})();
`;
const SIZES = [{ width: 375, height: 812 }, { width: 430, height: 932 }];
async function openPortrait(size) {
  const o = await openGame({ path: devUrl({ seed: 3, launch: 1, debug: 1 }), size, touch: true });
  try {
    await ensureLaunched(o.page);
    await waitPhase(o.page, 'rotate', 5000);
    await installC2(o.page);
    await o.page.evaluate(BANNER);
  } catch (e) {
    await closeAll(o.context);
    throw e;
  }
  return o;
}

for (const size of SIZES) {
  test(`C2.13 [${sizeName(size)} touch portrait] the Watch-only banner box overlaps no other shown text or button of the game frame (rotate state and watch match); copy.rotate is shown below it; its svgs are aria-hidden`, async () => {
    const { page, context, errors } = await openPortrait(size);
    try {
      const C = await loadGameCopy();
      const p = [];
      let o = await page.evaluate(() => window.__c2v.overlaps());
      if (o.err) p.push(`rotate: ${o.err}`);
      else {
        for (const h of o.hits) p.push(`rotate: banner overlaps ${h}`);
        if (o.svgs.some((x) => x !== 'true')) p.push(`rotate: banner svg aria-hidden values ${JSON.stringify(o.svgs)}`);
        const rot = await page.evaluate((t) => { const e = [...window.__gh.root().querySelectorAll('*')].filter((x) => window.__c2.norm(x.textContent) === t && window.__c2.shown(x)).pop(); return e ? window.__c2.rect(e) : null; }, C.rotate);
        if (!rot) p.push('rotate: copy.rotate not shown');
        else if (rot.top < o.rect.bottom - 0.5) p.push(`rotate: copy.rotate top ${rot.top.toFixed(1)} above the banner bottom ${o.rect.bottom.toFixed(1)}`);
      }
      const w = await page.evaluate(() => { const b = window.__gh.root().querySelector('[data-rotate-hint] button[data-action="watch"]'); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
      assert.ok(w, 'setup: Watch button in the rotate panel missing');
      await page.touchscreen.tap(Math.round(w.x), Math.round(w.y));
      await waitPhase(page, 'playing', 5000);
      await sleep(300);
      o = await page.evaluate(() => window.__c2v.overlaps());
      if (o.err) p.push(`watch: ${o.err}`);
      else for (const h of o.hits) p.push(`watch: banner overlaps ${h}`);
      assert.deepEqual(p, []);
      assert.deepEqual(errors, []);
    } finally {
      await closeAll(context);
    }
  });
}

// ---------- punctuation in copy.ts ----------
test('C2.13 GAME_COPY holds the visible punctuation "!" and "/" as texts of their own', async () => {
  const leaves = stringLeaves(await loadGameCopy()).map((x) => x.trim());
  assert.ok(leaves.includes('!'), 'no GAME_COPY text equal to "!"');
  assert.ok(leaves.includes('/'), 'no GAME_COPY text equal to "/"');
});

test('C2.13 src/game/*.tsx: no JSX text or string expression that is only "!" or "/"', () => {
  const bad = [];
  for (const f of fs.readdirSync(SRC).filter((x) => x.endsWith('.tsx'))) {
    const src = fs.readFileSync(path.join(SRC, f), 'utf8');
    src.split('\n').forEach((line, i) => {
      if (/^\s*(\/\/|\*)/.test(line)) return;
      if (/>\s*[!/]\s*</.test(line.replace(/\/>/g, '>')) || /\{\s*(['"`])[!/]\1\s*\}/.test(line)) bad.push(`${f}:${i + 1}: ${line.trim().slice(0, 120)}`);
    });
  }
  assert.deepEqual(bad, []);
});

test('C2.13 [1280x800 mouse menu; 375x812 touch portrait] the rendered "/" between the U and Right-click keycaps and the banner "!" are the GAME_COPY texts', async () => {
  const leaves = stringLeaves(await loadGameCopy()).map((x) => x.trim());
  const o = await openGame({ path: devUrl({ seed: 5, launch: 1, debug: 1 }) });
  try {
    await ensureLaunched(o.page);
    await waitPhase(o.page, 'menu', 5000);
    await installC2(o.page);
    const between = await o.page.evaluate(() => {
      const ks = window.__c2.kbds(window.__c2.menuPanel());
      const u = ks.find((k) => k.textContent.trim() === 'U');
      const r = ks.find((k) => k.textContent.trim() === 'Right-click');
      if (!u || !r) return null;
      const rg = document.createRange();
      rg.setStartAfter(u);
      rg.setEndBefore(r);
      return rg.toString();
    });
    assert.ok(between !== null, 'setup: U and Right-click keycaps not found in the menu');
    assert.equal(between.trim(), '/', `text between the U and Right-click keycaps: ${JSON.stringify(between)}`);
    assert.ok(leaves.includes(between.trim()), 'the "/" between the keycaps is not a GAME_COPY text');
  } finally {
    await closeAll(o.context);
  }
  const q = await openPortrait(SIZES[0]);
  try {
    const b = await q.page.evaluate(() => window.__c2v.overlaps());
    assert.ok(!b.err, `banner: ${b.err}`);
    assert.ok(leaves.includes(b.bang), `the banner "!" (${JSON.stringify(b.bang)}) is not a GAME_COPY text`);
  } finally {
    await closeAll(q.context);
  }
});

// ---------- cooling arc start ----------
test('C2.13 [812x375 touch, DD] on the frame the gun and the special fire (progress 0) neither touch key draws a zero-length round-capped dash', async () => {
  const { page, context, errors } = await touchGame();
  try {
    await naval(page, 'setInput', { gear: 0, rudder: 0, fireAt: null, fireForward: true, special: true });
    await naval(page, 'advance', 1);
    await naval(page, 'setInput', null);
    const s = await getState(page);
    assert.equal(s.ships[0].reload, E.SHIP_SPECS.DD.gun.reload, 'setup: reload not at its full value on the firing frame');
    assert.equal(s.ships[0].specialCd, E.SPECIAL_COOLDOWN.torpedo, 'setup: specialCd not at its full value on the firing frame');
    await sleep(150);
    const p = [];
    for (const sel of [FIRE, SPECIAL]) {
      const d = await page.evaluate((x) => window.__c2t.dots(x), sel);
      if (d === null) p.push(`${sel} missing`);
      else if (d.length) p.push(`${sel}: zero-length dashes with a round / square cap at progress 0: ${JSON.stringify(d)}`);
    }
    assert.deepEqual(p, []);
    assert.deepEqual(errors, []);
  } finally {
    await closeAll(context);
  }
});
