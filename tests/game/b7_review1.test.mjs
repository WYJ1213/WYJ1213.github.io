// Stage B7 review round 1 (v21): B plan 4.11 items 1-7 and the extra test items of 4.11 "test additions". ASCII-only.
// Builds as in b7_harbour: test build out-naval-test/ unless "production build" (out/).
// Item 1: after Launch the frame decorations are hidden: every .gc corner bracket and the .gscope radar circle (and
//   its .sw sweep) in [data-game-frame] are not visible (checkVisibility with opacity / visibility, or zero size):
//   mouse 1280x800 menu, touch 812x375 playing (fullscreen), touch 768x1024 and 390x844 portrait watch (Watch in the
//   rotate hint); in portrait watch any visible bracket must also not intersect the Pause key, a visible [data-hud]
//   element or [data-roster].
// Item 2 (static, out/ = production build): no JS file under out/ contains "NEXT_PUBLIC_NAVAL_TEST"; the launcher
//   chunk(s) (JS files holding the launch button's "data-action":"launch" prop) are found, at least one is loaded
//   by out/harbour/index.html, and none contains "location.search". Control: when out-naval-test/ exists, its
//   launcher chunk does contain "location.search" (so the pattern can detect the test branch).
// Item 3: production build 1280x800: focus the Launch button, press Enter (and, on a fresh page, Space): within 2 s
//   of the menu appearing, document.activeElement is inside [data-naval-game] and is the first visible, enabled
//   button / tabbable control in DOM order of the menu section (the section with an h2 child that holds
//   button[data-action="start"]) (B plan: the menu's first actionable control).
// Item 4: on /harbour/ (test build), window.dispatchEvent(new Event('naval-game:active')) and
//   new CustomEvent('naval-game:active') (detail null) raise no pageerror and the radar keeps running.
// Item 5: test build, mouse 1024x768, no launch parameter, page at the top: click Launch (Playwright scrolls only if
//   the button is not in view); 500 ms after the menu appears, button[data-action="start"] ("Set sail") and
//   button[data-action="watch"] are fully inside the viewport and hit-test to themselves; scrollY is the same
//   before and after these reads (the test scrolls nothing itself).
// Item 6: test build 1280x800 mouse: in the menu, after a mouse move, [data-viola] is visible (setup); playing: after
//   mouse moves, within 1 s [data-viola] is absent or has computed opacity 0, visibility hidden or display none;
//   paused: after a mouse move it is visible again (opacity > 0).
// Item 7: production build with JavaScript disabled (1280x800 and 375x812): no button in [data-game-frame]; an
//   element in the frame shows exactly site.harbourPage.launch (visible: non-zero box, not visibility hidden,
//   opacity > 0). With JavaScript the b7_harbour (a) checks are unchanged.
// Extra 4.11 test items:
//   - radar.ts and icons.ts keep their own L and h per class (static; written "CLS: { ... L: n, ... h: n").
//   - every addEventListener('naval-game:active', f) under src/ outside src/game has a matching
//     removeEventListener('naval-game:active', f) in the same file (static; Radar.tsx must have one).
//   - production build ignores watch=1 and difficulty=veteran: no auto-launch; after Launch the phase stays menu and
//     the menu difficulty state (pressed difficulty button, root data-difficulty) equals a page without parameters.
//   - leaving Harbour in the middle of a match (nav link "home", client-side): on / the radar grows within 1 s and the
//     last naval-game:active event is false.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openGame, closeAll, DEV, PROD, devUrl, waitPhase, ensureLaunched, rootFocus, sleep, pollUntil, PROD_OUT, OUT } from './helpers/browser.mjs';
import { clicks, ACT } from './helpers/menu.mjs';
import { loadSiteGameTexts } from './helpers/copy_expected.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel) => {
  const abs = path.join(ROOT, rel);
  if (!fs.existsSync(abs)) throw new Error(`${rel} does not exist`);
  return fs.readFileSync(abs, 'utf8');
};

// Click the one visible button[data-action=<a>] in the root, then wait for the phase.
async function act(page, a, phase) {
  const n = await page.evaluate((x) => {
    const bs = [...window.__gh.root().querySelectorAll(`button[data-action="${x}"]`)].filter((b) => window.__gh.visible(b));
    if (bs.length === 1) bs[0].click();
    return bs.length;
  }, a);
  assert.equal(n, 1, `setup: visible button[data-action="${a}"] count`);
  await waitPhase(page, phase, 5000);
}
const radarFrames = (page) => page.evaluate(() => { const c = document.querySelector('canvas[data-radar]'); return c ? Number(c.getAttribute('data-frames')) : null; });
async function grows(page, ms = 1000) {
  const f0 = await radarFrames(page);
  const ok = await pollUntil(page, (f) => { const c = document.querySelector('canvas[data-radar]'); return !!c && Number(c.getAttribute('data-frames')) > f; }, f0, { timeout: ms, interval: 50 });
  return { ok, f0, f1: await radarFrames(page) };
}

// ---------- item 1 ----------
const decorations = (page) => page.evaluate(() => {
  const f = document.querySelector('[data-game-frame]');
  const vis = (e) => window.__gh.visible(e);
  const box = (e) => e.getBoundingClientRect();
  const hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  const gc = f ? [...f.querySelectorAll('.gc')] : [];
  const scope = f ? [...f.querySelectorAll('.gscope, .gscope .sw')] : [];
  const others = [...document.querySelectorAll('button[data-action="pause"], [data-hud], [data-roster]')].filter(vis);
  return {
    frame: !!f, gcCount: gc.length, scopeCount: scope.length,
    gcVisible: gc.filter(vis).map((e) => e.className),
    scopeVisible: scope.filter(vis).map((e) => e.className),
    overlaps: gc.filter(vis).flatMap((g) => others.filter((o) => hit(box(g), box(o))).map((o) => `${g.className} x ${window.__gh.desc(o)}`)),
  };
});
function decorationProblems(d, where) {
  const out = [];
  if (!d.frame || d.gcCount !== 4 || d.scopeCount < 1) out.push(`${where}: setup: frame ${d.frame}, .gc ${d.gcCount}, .gscope ${d.scopeCount}`);
  if (d.gcVisible.length) out.push(`${where}: corner brackets visible after Launch: ${d.gcVisible.join(', ')}`);
  if (d.scopeVisible.length) out.push(`${where}: radar circle visible after Launch: ${d.scopeVisible.join(', ')}`);
  for (const o of d.overlaps) out.push(`${where}: bracket intersects ${o}`);
  return out;
}

test('B7 4.11 item 1 before Launch the frame shows 4 corner brackets and the radar circle (setup for the hidden checks)', async () => {
  const o = await openGame({ path: DEV });
  try {
    const d = await decorations(o.page);
    assert.equal(d.gcVisible.length, 4, `visible .gc before Launch ${JSON.stringify(d)}`);
    assert.ok(d.scopeVisible.includes('gscope'), `.gscope not visible before Launch ${JSON.stringify(d)}`);
  } finally {
    await closeAll(o.context);
  }
});

for (const [name, size, touch, how] of [
  ['1280x800 mouse, menu', { width: 1280, height: 800 }, false, 'menu'],
  ['812x375 touch, playing (fullscreen)', { width: 812, height: 375 }, true, 'play'],
  ['768x1024 touch, portrait watch', { width: 768, height: 1024 }, true, 'watch'],
  ['390x844 touch, portrait watch', { width: 390, height: 844 }, true, 'watch'],
]) {
  test(`B7 4.11 item 1 [test build ${name}] after Launch the corner brackets and the radar circle are hidden (and no bracket meets Pause or the HUD)`, async () => {
    const params = how === 'play' ? { launch: 1, debug: 1, seed: 6, ship: 'DD' } : { launch: 1, seed: 6 };
    const o = await openGame({ path: devUrl(params), size, touch });
    try {
      await ensureLaunched(o.page);
      if (how === 'menu') await waitPhase(o.page, 'menu');
      else if (how === 'play') await waitPhase(o.page, 'playing');
      else {
        await waitPhase(o.page, 'rotate');
        await act(o.page, 'watch', 'playing');
      }
      await sleep(400);
      assert.deepEqual(decorationProblems(await decorations(o.page), name), [], 'B plan 4.11 item 1');
    } finally {
      await closeAll(o.context);
    }
  });
}

// ---------- item 2 ----------
function jsFiles(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.m?js$/.test(e.name)) out.push(p); } };
  walk(dir);
  return out;
}
const LAUNCH_PROP = /["']data-action["']\s*:\s*["']launch["']/;
const launcherChunks = (dir) => jsFiles(dir).filter((f) => LAUNCH_PROP.test(fs.readFileSync(f, 'utf8')));

test('B7 4.11 item 2 [production build out/] no JS contains NEXT_PUBLIC_NAVAL_TEST; the launcher chunk loaded by /harbour/ has no location.search read', () => {
  const files = jsFiles(PROD_OUT);
  assert.ok(files.length > 0, `setup: no JS files under ${PROD_OUT} (run npm run build)`);
  const named = files.filter((f) => fs.readFileSync(f, 'utf8').includes('NEXT_PUBLIC_NAVAL_TEST')).map((f) => path.relative(PROD_OUT, f));
  assert.deepEqual(named, [], 'JS in the production build mentions NEXT_PUBLIC_NAVAL_TEST (B plan 4.11 item 2: inline it at build time)');
  const chunks = launcherChunks(PROD_OUT);
  assert.ok(chunks.length >= 1, 'scan is vacuous: no production JS file holds the launch button prop "data-action":"launch"');
  const html = fs.readFileSync(path.join(PROD_OUT, 'harbour', 'index.html'), 'utf8');
  const loaded = chunks.filter((f) => html.includes(path.basename(f)));
  assert.ok(loaded.length >= 1, `scan is vacuous: none of the launcher chunks ${chunks.map((f) => path.basename(f)).join(', ')} is referenced by out/harbour/index.html`);
  const bad = chunks.filter((f) => fs.readFileSync(f, 'utf8').includes('location.search')).map((f) => path.relative(PROD_OUT, f));
  assert.deepEqual(bad, [], 'launcher chunk(s) of the production build still read location.search (B plan 4.11 item 2)');
  if (fs.existsSync(OUT)) {
    const testChunks = launcherChunks(OUT);
    assert.ok(testChunks.some((f) => fs.readFileSync(f, 'utf8').includes('location.search')), `control: the test build's launcher chunk(s) ${testChunks.map((f) => path.basename(f)).join(', ')} have no location.search, so the pattern could not detect the test branch`);
  }
});

// ---------- item 3 ----------
for (const key of ['Enter', ' ']) {
  test(`B7 4.11 item 3 [production build 1280x800] Launch activated with ${key === ' ' ? 'Space' : 'Enter'}: focus moves into the game, on the menu's first actionable control`, async () => {
    const o = await openGame({ prod: true, path: PROD });
    try {
      const btn = o.page.locator('[data-game-frame] button[data-action="launch"]');
      await btn.focus();
      assert.equal(await o.page.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-action')), 'launch', 'setup: Launch has focus');
      await o.page.keyboard.press(key);
      await waitPhase(o.page, 'menu', 10000);
      // The menu = the nearest section above button[data-action="start"] that has an h2 child; its first visible,
      // enabled button / tabbable control in DOM order is the target.
      const state = () => {
        const root = window.__gh.root();
        const a = document.activeElement;
        let menu = root.querySelector('button[data-action="start"]');
        while (menu && menu !== root && !(menu.tagName === 'SECTION' && menu.querySelector(':scope > h2'))) menu = menu.parentElement;
        const first = menu && menu !== root ? [...menu.querySelectorAll('button, [tabindex]:not([tabindex="-1"]), a[href], input, select')].find((e) => !e.disabled && window.__gh.visible(e)) : null;
        return { inside: !!a && root.contains(a), onFirst: !!first && a === first, active: window.__gh.desc(a), first: first ? window.__gh.desc(first) : null };
      };
      let r = await o.page.evaluate(state);
      for (const t0 = Date.now(); !r.onFirst && Date.now() - t0 < 2000;) { await sleep(50); r = await o.page.evaluate(state); }
      assert.ok(r.first, 'setup: no menu section (section with an h2 child around button[data-action="start"]) or no enabled control in it');
      assert.equal(r.inside, true, `focus after keyboard Launch is outside the game: ${r.active} (B plan 4.11 item 3)`);
      assert.ok(r.onFirst, `focus is on ${r.active}, expected the menu's first actionable control ${r.first} (B plan 4.11 item 3)`);
    } finally {
      await closeAll(o.context);
    }
  });
}

// ---------- item 4 ----------
test('B7 4.11 item 4 [test build /harbour/ 1280x800] naval-game:active without detail (Event, CustomEvent with detail null): no pageerror, the radar keeps running', async () => {
  const o = await openGame({ path: DEV, reducedMotion: 'no-preference' });
  try {
    let g = await grows(o.page);
    assert.ok(g.ok, `setup: radar not running (${g.f0} -> ${g.f1})`);
    await o.page.evaluate(() => { window.dispatchEvent(new Event('naval-game:active')); window.dispatchEvent(new CustomEvent('naval-game:active')); });
    await sleep(300);
    assert.deepEqual(o.errors, [], 'pageerror after naval-game:active without detail (B plan 4.11 item 4)');
    g = await grows(o.page);
    assert.ok(g.ok, `radar stopped after naval-game:active without detail (${g.f0} -> ${g.f1})`);
  } finally {
    await closeAll(o.context);
  }
});

// ---------- item 5 ----------
test('B7 4.11 item 5 [test build 1024x768 mouse] right after Launch, Set sail and Watch a match are fully inside the viewport and hit-test to themselves, without scrolling', async () => {
  const o = await openGame({ path: DEV, size: { width: 1024, height: 768 } });
  try {
    assert.equal(await o.page.evaluate(() => window.scrollY), 0, 'setup: page not at the top');
    await o.page.locator('[data-game-frame] button[data-action="launch"]').click();
    await waitPhase(o.page, 'menu', 10000);
    await sleep(500);
    const r = await o.page.evaluate(() => {
      const y0 = window.scrollY;
      const out = {};
      for (const a of ['start', 'watch']) {
        const b = [...window.__gh.root().querySelectorAll(`button[data-action="${a}"]`)].find((e) => window.__gh.visible(e));
        out[a] = b ? { rect: window.__gh.rect(b), inView: window.__gh.inViewport(window.__gh.rect(b)), hits: window.__gh.hitsSelf(b) } : null;
      }
      return { ...out, y0, y1: window.scrollY };
    });
    const problems = [];
    for (const a of ['start', 'watch']) {
      if (!r[a]) problems.push(`no visible button[data-action="${a}"]`);
      else {
        if (!r[a].inView) problems.push(`button[data-action="${a}"] ${JSON.stringify(r[a].rect)} not fully inside 1024 x 768`);
        if (!r[a].hits) problems.push(`button[data-action="${a}"] does not hit-test to itself at its centre`);
      }
    }
    assert.equal(r.y1, r.y0, 'scroll position changed during the reads');
    assert.deepEqual(problems, [], 'B plan 4.11 item 5');
  } finally {
    await closeAll(o.context);
  }
});

// ---------- item 6 ----------
const viola = (page) => page.evaluate(() => {
  const v = document.querySelector('[data-viola]');
  if (!v) return { present: false, shown: false };
  const cs = getComputedStyle(v);
  let op = 1;
  for (let e = v; e && e.nodeType === 1; e = e.parentElement) op *= Number(getComputedStyle(e).opacity);
  return { present: true, opacity: op, visibility: cs.visibility, display: cs.display, shown: op > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' };
});
async function wiggle(page) {
  for (const [x, y] of [[600, 400], [640, 420], [620, 380]]) { await page.mouse.move(x, y); await sleep(40); }
}
async function violaAfter(page, want, ms = 1000) {
  let v = await viola(page);
  for (const t0 = Date.now(); v.shown !== want && Date.now() - t0 < ms;) { await wiggle(page); await sleep(60); v = await viola(page); }
  return v;
}

test('B7 4.11 item 6 [test build 1280x800 mouse] [data-viola] is hidden while a match is playing and shown again when paused', async () => {
  const o = await openGame({ path: devUrl({ launch: 1, seed: 4 }), reducedMotion: 'no-preference' });
  try {
    await ensureLaunched(o.page);
    await waitPhase(o.page, 'menu');
    await wiggle(o.page);
    let v = await violaAfter(o.page, true);
    assert.equal(v.shown, true, `setup: [data-viola] not shown in the menu after mouse moves ${JSON.stringify(v)}`);
    await clicks(o.page, [ACT('start')]);
    await waitPhase(o.page, 'playing', 5000);
    v = await violaAfter(o.page, false);
    assert.equal(v.shown, false, `[data-viola] still shown while playing ${JSON.stringify(v)} (B plan 4.11 item 6)`);
    await rootFocus(o.page);
    await o.page.keyboard.press('Escape');
    await waitPhase(o.page, 'paused', 3000);
    v = await violaAfter(o.page, true);
    assert.equal(v.shown, true, `[data-viola] not shown again when paused ${JSON.stringify(v)} (B plan 4.11 item 6)`);
  } finally {
    await closeAll(o.context);
  }
});

// ---------- item 7 ----------
for (const size of [{ width: 1280, height: 800 }, { width: 375, height: 812 }]) {
  test(`B7 4.11 item 7 [production build /harbour/ ${size.width}x${size.height}, JavaScript off] no button in the frame; the frame still shows Launch`, async () => {
    const h = await loadSiteGameTexts();
    const o = await openGame({ prod: true, path: PROD, size, javaScriptEnabled: false });
    try {
      assert.equal(await o.page.evaluate(() => document.documentElement.hasAttribute('data-js-ready')), false, 'setup: html[data-js-ready] is set, so page scripts ran (JavaScript should be off)');
      const r = await o.page.evaluate((label) => {
        const f = document.querySelector('[data-game-frame]');
        const norm = (t) => t.replace(/\s+/g, ' ').trim();
        const shown = (e) => { const b = e.getBoundingClientRect(); const cs = getComputedStyle(e); return b.width > 0 && b.height > 0 && cs.visibility !== 'hidden' && Number(cs.opacity) > 0; };
        return {
          frame: !!f,
          buttons: f ? [...f.querySelectorAll('button')].map((b) => b.outerHTML.slice(0, 80)) : null,
          launch: f ? [...f.querySelectorAll('*')].filter((e) => norm(e.textContent) === label && ![...e.children].some((c) => norm(c.textContent) === label) && shown(e)).length : 0,
        };
      }, h.launch);
      assert.ok(r.frame, '[data-game-frame] missing');
      assert.deepEqual(r.buttons, [], 'button inside [data-game-frame] without JavaScript (B plan 4.11 item 7: a disabled-looking span instead)');
      assert.ok(r.launch >= 1, `no visible element in the frame shows ${JSON.stringify(h.launch)} without JavaScript`);
    } finally {
      await closeAll(o.context);
    }
  });
}

// ---------- extra test items ----------
const LH = {
  'src/lib/radar.ts': { DD: [22, 10], CA: [26, 10], BB: [30, 11], CV: [30, 11], SS: [24, 9] },
  'src/game/icons.ts': { DD: [22, 10], CA: [26, 10], BB: [30, 11], CV: [30, 11], SS: [20, 7.5] },
};
test('B7 4.11 extra radar.ts and icons.ts keep their own L and h for the five classes (static, base values)', () => {
  const problems = [];
  for (const [f, want] of Object.entries(LH)) {
    const src = read(f);
    for (const [c, [L, h]] of Object.entries(want)) {
      const m = src.match(new RegExp(`\\b${c}\\s*:\\s*\\{[^}]*?\\bL\\s*:\\s*([\\d.]+)[^}]*?\\bh\\s*:\\s*([\\d.]+)`));
      if (!m) problems.push(`${f}: no "${c}: { ... L: n, ... h: n" entry`);
      else if (Number(m[1]) !== L || Number(m[2]) !== h) problems.push(`${f}: ${c} L ${m[1]} h ${m[2]}, base L ${L} h ${h}`);
    }
  }
  assert.deepEqual(problems, [], 'B plan 4.10 item 4 / 4.11: each keeps its own lengths');
});

function srcFiles(dir) {
  const out = [];
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.(tsx?|mjs|js)$/.test(e.name)) out.push(p); } };
  walk(dir);
  return out;
}
test('B7 4.11 extra every naval-game:active listener outside src/game is removed in the same file (static; Radar.tsx listens)', () => {
  const files = srcFiles(path.join(ROOT, 'src')).filter((f) => !f.includes(`${path.sep}src${path.sep}game${path.sep}`));
  const ADD = /addEventListener\(\s*["']naval-game:active["']\s*,\s*([\w.$]+)/g;
  const problems = [];
  let radar = 0;
  for (const f of files) {
    const src = fs.readFileSync(f, 'utf8');
    for (const m of src.matchAll(ADD)) {
      if (f.endsWith(`${path.sep}Radar.tsx`)) radar++;
      const rm = new RegExp(`removeEventListener\\(\\s*["']naval-game:active["']\\s*,\\s*${m[1].replace(/[.$]/g, '\\$&')}\\b`);
      if (!rm.test(src)) problems.push(`${path.relative(ROOT, f)}: addEventListener('naval-game:active', ${m[1]}) without a matching removeEventListener`);
    }
  }
  assert.ok(radar >= 1, 'src/components/Radar.tsx has no addEventListener("naval-game:active", handler) (B plan 4.10 item 3)');
  assert.deepEqual(problems, []);
});

test('B7 4.11 extra [production build /harbour/?watch=1&difficulty=veteran&launch=1] no auto-launch; after Launch the menu stays, with the same difficulty state as a page without parameters', async () => {
  const menuState = async (q) => {
    const o = await openGame({ prod: true, path: PROD + q });
    try {
      await sleep(1000);
      const pre = await o.page.evaluate(() => document.querySelectorAll('[data-naval-game]').length);
      await o.page.locator('[data-game-frame] button[data-action="launch"]').click();
      await waitPhase(o.page, 'menu', 10000);
      await sleep(600);
      return { pre, ...(await o.page.evaluate(() => { const r = window.__gh.root(); return { phase: r.getAttribute('data-phase'), difficulty: r.getAttribute('data-difficulty'), pressed: [...r.querySelectorAll('button[data-difficulty]')].filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.getAttribute('data-difficulty')) }; })) };
    } finally {
      await closeAll(o.context);
    }
  };
  const plain = await menuState('');
  const withQ = await menuState('?watch=1&difficulty=veteran&launch=1');
  assert.equal(withQ.pre, 0, 'the game started before Launch (launch=1 must be ignored in the production build)');
  assert.ok(plain.pressed.length === 1, `setup: pressed difficulty buttons without parameters ${JSON.stringify(plain)}`);
  assert.deepEqual(withQ, plain, 'production build must ignore watch=1 and difficulty=veteran (phase and difficulty state as without parameters)');
});

test('B7 4.11 extra [test build 1280x800] leaving Harbour in the middle of a match (nav link home): the home radar runs again', async () => {
  const o = await openGame({ path: devUrl({ launch: 1, debug: 1, seed: 3, ship: 'DD' }), reducedMotion: 'no-preference' });
  try {
    await ensureLaunched(o.page);
    await waitPhase(o.page, 'playing');
    await sleep(300);
    const f0 = await radarFrames(o.page);
    await sleep(800);
    assert.equal(await radarFrames(o.page), f0, 'setup: the radar is not paused while playing (B plan 4.10 item 3)');
    const n = await o.page.evaluate(() => { const a = document.querySelector('a[data-nav-link="home"]'); if (a) a.click(); return !!a; });
    assert.ok(n, 'setup: no a[data-nav-link="home"]');
    const home = await pollUntil(o.page, () => location.pathname === '/' && !!document.querySelector('main#home-page'), null, { timeout: 5000, interval: 50 });
    assert.ok(home, `did not reach / (path ${await o.page.evaluate(() => location.pathname)})`);
    const g = await grows(o.page);
    const log = await o.page.evaluate(() => window.__activeLog.slice());
    assert.ok(g.ok, `home radar did not run within 1 s after leaving a match (${g.f0} -> ${g.f1}); active events ${JSON.stringify(log)}`);
    assert.equal(log[log.length - 1], false, `last naval-game:active event ${JSON.stringify(log)}`);
  } finally {
    await closeAll(o.context);
  }
});
