// Browser helpers for the naval game stage B tests (B plan v4 section 5). ASCII-only.
// - B plan 4.10 (B7, v20): the game lives on the Harbour page. Game pages come from the TEST build
//   out-naval-test/ (`npm run build:naval-test`: NEXT_PUBLIC_NAVAL_TEST=1 next build, out/ renamed), entry /harbour/;
//   production checks (GT18, debug=1 ignored, no window.__naval) use the PRODUCTION build out/ (`npm run build`),
//   same path /harbour/, through openGame({ prod: true }). $NAVAL_TEST_OUT / $NAVAL_PROD_OUT override the two
//   directories (used to self-check this harness on stub builds).
// - One static server per build for the whole run when started with
//   `--test-global-setup=tests/game/helpers/global_server.mjs` (it sets NAVAL_TEST_URL and NAVAL_PROD_URL);
//   otherwise one per file.
// - One browser per test file, contexts per test. NAVAL_BROWSER unset or 'chrome': Chromium via the site helper
//   launchChrome (channel chrome, headless). NAVAL_BROWSER=webkit: playwright-core webkit, headless, no channel
//   (Playwright's WebKit build in ~/Library/Caches/ms-playwright). The engine is printed once per file.
//   CDP is Chromium-only: tests that need CDP touch drags / multi-touch are skipped on WebKit with CDP_SKIP as the
//   stated reason; touchScreen().tap falls back to page.touchscreen.tap on WebKit.
// - Device emulation as in the site thread: touch sizes with width < 1024 use isMobile + hasTouch,
//   width >= 1024 only hasTouch; mouse contexts use neither.
// Only reads tests/helpers/site.mjs (v2 file, not modified).
import fs from 'node:fs';
import path from 'node:path';
import { after } from 'node:test';
import { startStaticServer, launchChrome, ROOT, sleep, pollUntil } from '../../helpers/site.mjs';
import * as E from '../../../src/game/engine.ts';

export { E, sleep, pollUntil };

export const BROWSER = process.env.NAVAL_BROWSER || 'chrome';
if (!['chrome', 'webkit'].includes(BROWSER)) throw new Error(`NAVAL_BROWSER must be unset, 'chrome' or 'webkit', got ${JSON.stringify(BROWSER)}`);
export const IS_WEBKIT = BROWSER === 'webkit';
// Skip reason for tests that need CDP Input.dispatchTouchEvent (touch drags, multi-touch, touchCancel).
// Tab focus: WebKit on macOS (like Safari by default) moves focus to buttons and links only with Option-Tab, so the
// tests press Alt+Tab there; Chromium uses Tab.
export const TAB_KEY = IS_WEBKIT ? 'Alt+Tab' : 'Tab';
export const CDP_SKIP = IS_WEBKIT ? 'Chromium-only: needs CDP Input.dispatchTouchEvent (touch drag / multi-touch / touchCancel); WebKit has no CDP and Playwright offers only touchscreen.tap' : false;

async function launchBrowser() {
  if (!IS_WEBKIT) return launchChrome();
  const { webkit } = await import('playwright-core');
  return webkit.launch({ headless: true });
}

export const OUT = process.env.NAVAL_TEST_OUT ? path.resolve(process.env.NAVAL_TEST_OUT) : path.join(ROOT, 'out-naval-test');
export const PROD_OUT = process.env.NAVAL_PROD_OUT ? path.resolve(process.env.NAVAL_PROD_OUT) : path.join(ROOT, 'out');
// v20: both entries are the Harbour page; DEV is served from OUT (test build), PROD from PROD_OUT (pass prod: true).
export const DEV = '/harbour/';
export const PROD = '/harbour/';
export const BUILD_HINT = `${OUT} does not exist: run \`npm run build:naval-test\` first (B plan 4.10: game browser tests use the test build)`;
export const PROD_BUILD_HINT = `${PROD_OUT} does not exist: run \`npm run build\` (after build:naval-test) first (B plan 4.10: production checks use out/)`;

export function requireOut(prod = false) {
  const dir = prod ? PROD_OUT : OUT;
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) throw new Error(prod ? PROD_BUILD_HINT : BUILD_HINT);
}

export function devUrl(params = {}) {
  const q = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)])).toString();
  return DEV + (q ? `?${q}` : '');
}

// ---------- timing (printed per group when the file ends) ----------
const timings = new Map();
export function timed(group) {
  const t0 = performance.now();
  return () => timings.set(group, (timings.get(group) || 0) + (performance.now() - t0));
}
export async function timeGroup(group, fn) {
  const done = timed(group);
  try {
    return await fn();
  } finally {
    done();
  }
}

// ---------- server + browser ----------
let state = null;
let starting = null;
let prodServer = null;
let prodStarting = null;
// Production build URL (v20): from the global setup, else a lazily started server on PROD_OUT.
function prodUrl() {
  requireOut(true);
  if (process.env.NAVAL_PROD_URL) return Promise.resolve(process.env.NAVAL_PROD_URL);
  if (!prodStarting) prodStarting = startStaticServer(PROD_OUT).then((s) => { prodServer = s; return s.url; }, (e) => { prodStarting = null; throw e; });
  return prodStarting;
}
// Memoised: tests running concurrently share one server and one browser.
function get() {
  requireOut();
  if (state) return Promise.resolve(state);
  if (!starting) {
    starting = (async () => {
      let server = null;
      let url = process.env.NAVAL_TEST_URL;
      if (!url) {
        server = await startStaticServer(OUT);
        url = server.url;
      }
      let browser;
      try {
        browser = await launchBrowser();
        console.log(`[engine] ${IS_WEBKIT ? 'webkit' : 'chromium (channel chrome)'} ${browser.version()}`);
      } catch (e) {
        if (server) await server.close();
        starting = null;
        throw e;
      }
      state = { server, url, browser };
      return state;
    })();
  }
  return starting;
}
after(async () => {
  for (const [g, ms] of timings) console.log(`[timing] ${g}: ${(ms / 1000).toFixed(1)} s`);
  if (starting) await starting.catch(() => {});
  if (!state) return;
  const s = state;
  state = null;
  starting = null;
  await s.browser.close().catch(() => {});
  if (s.server) await s.server.close();
  if (prodStarting) await prodStarting.catch(() => {});
  if (prodServer) await prodServer.close();
  prodServer = null;
  prodStarting = null;
});

export const sizeName = (s) => `${s.width}x${s.height}`;
export const isLandscape = (s) => s.width >= s.height;

// Context options for a device size. touch: true -> site-thread emulation; false -> mouse.
export function deviceOptions(size, touch) {
  if (!touch) return { viewport: { ...size }, deviceScaleFactor: 1 };
  if (size.width < 1024) return { viewport: { ...size }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 };
  return { viewport: { ...size }, hasTouch: true, deviceScaleFactor: 2 };
}

// Injected before any page script: records naval-game:active events and in-page helpers (__gh).
const INIT = `
(() => {
  window.__activeLog = [];
  window.addEventListener('naval-game:active', (e) => {
    window.__activeLog.push(e && e.detail && typeof e.detail === 'object' ? e.detail.active : '(no detail)');
  });
  const gh = {};
  gh.root = () => document.querySelector('[data-naval-game]');
  gh.phase = () => { const r = gh.root(); return r ? r.getAttribute('data-phase') : null; };
  gh.visible = (el) => {
    if (!el || typeof el.checkVisibility !== 'function') return false;
    if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  gh.rect = (el) => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; };
  gh.inViewport = (r, tol) => { tol = tol == null ? 0.5 : tol; return r.left >= -tol && r.top >= -tol && r.right <= innerWidth + tol && r.bottom <= innerHeight + tol; };
  gh.hitsSelf = (el) => {
    const r = el.getBoundingClientRect();
    const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !!h && (h === el || el.contains(h));
  };
  gh.desc = (el) => {
    if (!el) return '(none)';
    const parts = [];
    for (let e = el; e && e.nodeType === 1 && parts.length < 4; e = e.parentElement) {
      let s = e.tagName.toLowerCase();
      for (const a of e.getAttributeNames()) if (a.startsWith('data-') || a === 'aria-pressed') s += '[' + a + (e.getAttribute(a) ? '=' + e.getAttribute(a) : '') + ']';
      parts.unshift(s);
    }
    return parts.join(' > ');
  };
  // Macrotask without timer clamping (MessageChannel), twice: lets React commit discrete updates.
  const mc = new MessageChannel();
  const waiting = [];
  mc.port1.onmessage = () => { const f = waiting.shift(); if (f) f(); };
  gh.task = () => new Promise((r) => { waiting.push(r); mc.port2.postMessage(0); });
  gh.settle = async () => { await gh.task(); await gh.task(); };
  gh.frame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  window.__gh = gh;
})();
`;

// Open a page. Returns { page, context, errors, url }.
// prod: true -> the production build (PROD_OUT), else the test build (OUT). javaScriptEnabled: false (v21) turns page
// scripts off (page scripts do not run; page.evaluate still works).
export async function openGame({ path: urlPath = devUrl(), size = { width: 1280, height: 800 }, touch = false, reducedMotion = 'no-preference', storage = null, initScript = null, expectStatus = 200, beforeGoto = null, prod = false, javaScriptEnabled = true, dpr = null } = {}) {
  const { url: testUrl, browser } = await get();
  const url = prod ? await prodUrl() : testUrl;
  // v27 (C2 v3.12 review): dpr overrides the device scale factor (mouse tests at DPR 2); null keeps deviceOptions.
  const context = await browser.newContext({ ...deviceOptions(size, touch), ...(dpr ? { deviceScaleFactor: dpr } : {}), reducedMotion, javaScriptEnabled });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e && e.message ? e.message : e)));
  try {
    await context.addInitScript(INIT);
    if (storage) await context.addInitScript(storage);
    if (initScript) await context.addInitScript(initScript);
    if (beforeGoto) await beforeGoto(page, context);
    const resp = await page.goto(url + urlPath, { waitUntil: 'load' });
    const st = resp ? resp.status() : 'no response';
    if (st !== expectStatus) {
      const file = prod ? `${PROD_OUT}${urlPath.split('?')[0]}index.html (production build, npm run build)` : `${OUT}${urlPath.split('?')[0]}index.html (test build, npm run build:naval-test)`;
      throw new Error(`GET ${urlPath} returned ${st}; expected ${expectStatus}. The page ${file} is missing (B plan 4.10)`);
    }
    // v21 (B plan 4.11 item 7): the launch button replaces a non-clickable span only after scripts run. With
    // JavaScript on, wait up to 10 s until a page with [data-game-frame] has the launch button or the game root
    // (nothing is asserted here; tests check the result themselves).
    if (javaScriptEnabled && expectStatus === 200) {
      await pollUntil(page, () => !document.querySelector('[data-game-frame]') || !!document.querySelector('[data-game-frame] button[data-action="launch"], [data-naval-game]'), null, { timeout: 10000, interval: 25 });
    }
  } catch (e) {
    await context.close();
    throw e;
  }
  return { page, context, errors, url };
}

export async function closeAll(...contexts) {
  for (const c of contexts) if (c) await c.close().catch(() => {});
}

// ---------- game state ----------
export async function phase(page) {
  return page.evaluate(() => window.__gh.phase());
}

export async function waitPhase(page, want, timeout = 10000) {
  const wants = Array.isArray(want) ? want : [want];
  const ok = await pollUntil(page, (w) => w.includes(window.__gh.phase()), wants, { timeout, interval: 20 });
  if (!ok) {
    const info = await page.evaluate(() => ({ root: !!window.__gh.root(), phase: window.__gh.phase(), launch: !!document.querySelector('button[data-action="launch"]') }));
    throw new Error(`data-phase did not become ${wants.join('|')} within ${timeout} ms: root [data-naval-game] ${info.root ? 'present' : 'missing'}, data-phase ${JSON.stringify(info.phase)}, launch button ${info.launch ? 'present' : 'missing'}`);
  }
}

// Click Launch when the game root is not there yet (for pages opened without launch=1), then wait for the root.
export async function ensureLaunched(page, timeout = 10000) {
  // With launch=1 the Launcher clicks itself; give it time before clicking (the button may already be hidden).
  const auto = /[?&]launch=1(&|$)/.test(page.url());
  const hasRoot = await pollUntil(page, () => !!window.__gh.root(), null, { timeout: auto ? 5000 : 0, interval: 20 });
  if (!hasRoot) {
    const n = await page.locator('button[data-action="launch"]').count();
    if (n !== 1) throw new Error(`no [data-naval-game] and ${n} button[data-action="launch"] on the page (2.5)`);
    await page.locator('button[data-action="launch"]').click({ timeout: 5000 });
  }
  const ok = await pollUntil(page, () => !!window.__gh.root(), null, { timeout, interval: 20 });
  if (!ok) throw new Error(`[data-naval-game] did not appear within ${timeout} ms (2.5)`);
}

// Call window.__naval[name](...args) (2.4). Throws a clear message when the API is missing.
export async function naval(page, name, ...args) {
  return page.evaluate(([n, a]) => {
    const api = window.__naval;
    if (!api || typeof api !== 'object') throw new Error('window.__naval is missing (2.4: testMode and debug=1)');
    if (typeof api[n] !== 'function') throw new Error(`window.__naval.${n} is not a function (2.4)`);
    return api[n](...a);
  }, [name, args]);
}

export const getState = (page) => naval(page, 'getState');

// v27.1: wait until the page stops moving: window scroll position, the game root rect and the game canvas rect
// unchanged for `quiet` ms (sampled every 25 ms). Measured on the baseline in WebKit at 1280x800: after the launch
// reveal (scrollIntoView, scrollY 174) the page keeps scrolling by itself, 1 px about every 65 ms, to 171 within about
// 320 ms (no script scroll call; Chromium settles within the first frames). Tests that measure the canvas once and then
// aim the real mouse at client points would otherwise aim a few px off. Throws (setup) if the page does not settle.
export async function waitLayoutStill(page, { quiet = 300, timeout = 4000 } = {}) {
  const r = await page.evaluate(([q, t]) => new Promise((resolve) => {
    const read = () => {
      const out = [window.scrollX, window.scrollY];
      for (const e of [document.querySelector('[data-naval-game]'), document.querySelector('canvas[data-naval-canvas]')]) {
        if (!e) { out.push(null); continue; }
        const b = e.getBoundingClientRect();
        out.push(b.left, b.top, b.width, b.height);
      }
      return JSON.stringify(out);
    };
    const t0 = performance.now();
    let last = read();
    let since = t0;
    const tick = () => {
      const now = performance.now();
      const cur = read();
      if (cur !== last) { last = cur; since = now; }
      if (now - since >= q) return resolve({ ok: true, ms: Math.round(now - t0) });
      if (now - t0 >= t) return resolve({ ok: false, ms: Math.round(now - t0), last });
      setTimeout(tick, 25);
    };
    setTimeout(tick, 25);
  }), [quiet, timeout]);
  if (!r.ok) throw new Error(`setup: the page layout did not stay still for ${quiet} ms within ${timeout} ms (last ${r.last})`);
  return r.ms;
}

// Open the Harbour page of the test build with debug and launch=1 and wait for the wanted phase.
export async function openDebug(params, opts = {}, wantPhase = 'playing') {
  const o = await openGame({ ...opts, path: devUrl({ launch: 1, debug: 1, ...params }) });
  try {
    await ensureLaunched(o.page);
    await waitPhase(o.page, wantPhase);
    const has = await o.page.evaluate(() => !!window.__naval);
    if (!has) throw new Error('window.__naval is missing after launch (2.4: testMode and debug=1)');
    // v27.1: do not hand the page to the test while it is still scrolling (see waitLayoutStill).
    await waitLayoutStill(o.page);
  } catch (e) {
    await o.context.close();
    throw e;
  }
  return o;
}

export async function rootFocus(page) {
  await page.evaluate(() => window.__gh.root().focus());
  const ok = await page.evaluate(() => document.activeElement === window.__gh.root());
  if (!ok) throw new Error('the root [data-naval-game] cannot take focus (2.5: tabindex="0")');
}

// ---------- layout checks ----------
// Plan section 5 / site thread: several samples within 1 s of scrollWidth <= innerWidth, then scrollTo(50, y) keeps scrollX 0.
export async function horizontalScrollProblems(page, samples = 4) {
  const out = [];
  for (let i = 0; i < samples; i++) {
    const r = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
    if (r.sw > r.iw) out.push(`sample ${i}: scrollWidth ${r.sw} > innerWidth ${r.iw}`);
    if (i < samples - 1) await sleep(1000 / samples);
  }
  const x = await page.evaluate(() => { window.scrollTo(50, window.scrollY); return window.scrollX; });
  if (x !== 0) out.push(`scrollTo(50, y) gave scrollX ${x}`);
  await page.evaluate(() => window.scrollTo(0, window.scrollY));
  return out;
}

// Box of every element matching sel inside the root (or document when global).
export async function boxes(page, sel) {
  return page.evaluate((s) => [...document.querySelectorAll(s)].map((el) => ({
    desc: window.__gh.desc(el), visible: window.__gh.visible(el), rect: window.__gh.rect(el),
    inView: window.__gh.inViewport(window.__gh.rect(el)), hits: window.__gh.hitsSelf(el), disabled: !!el.disabled,
  })), sel);
}

export function targetProblems(list, min = 44, label = '') {
  const out = [];
  for (const b of list) {
    if (b.rect.width < min - 0.01 || b.rect.height < min - 0.01) out.push(`${label}${b.desc}: ${b.rect.width.toFixed(1)} x ${b.rect.height.toFixed(1)} < ${min} x ${min}`);
  }
  return out;
}

// ---------- CDP touch (Input.dispatchTouchEvent) ----------
// Points are {x, y, id}. Every call passes all fingers that are down after the change; a finger that is no
// longer listed is released (CDP: one event per changed point compared with the previous call).
export async function touchScreen(context, page) {
  if (IS_WEBKIT) {
    const no = (what) => () => { throw new Error(`touchScreen().${what} needs CDP (Chromium-only); mark the test with { skip: CDP_SKIP }`); };
    return {
      start: no('start'), move: no('move'), end: no('end'), release: no('release'), cancel: no('cancel'), drag: no('drag'),
      tap: (p) => page.touchscreen.tap(p.x, p.y),
      detach: async () => {},
    };
  }
  const cdp = await context.newCDPSession(page);
  const pt = (p) => ({ x: p.x, y: p.y, id: p.id ?? 0, radiusX: 1, radiusY: 1, force: 1 });
  const send = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(pt) });
  const api = {
    start: (points) => send('touchStart', points),
    move: (points) => send('touchMove', points),
    end: () => send('touchEnd', []),
    // Lift only the listed fingers (CDP touchEnd with points); the others stay down. A touchMove that omits a
    // finger does NOT lift it (checked in Chromium 159: no pointerup).
    release: (points) => send('touchEnd', points),
    cancel: () => send('touchCancel', []),
    async tap(p) {
      await send('touchStart', [p]);
      await send('touchEnd', []);
    },
    // Straight drag in `steps` moves; keeps the finger down when hold is true.
    async drag(from, to, { steps = 8, hold = false, id = 0 } = {}) {
      await send('touchStart', [{ ...from, id }]);
      for (let i = 1; i <= steps; i++) {
        await send('touchMove', [{ x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps, id }]);
      }
      if (!hold) await send('touchEnd', []);
    },
    detach: () => cdp.detach().catch(() => {}),
  };
  return api;
}

// ---------- Node-side replay (the page must use engine.step exactly) ----------
export const IDLE = Object.freeze({ gear: 0, rudder: 0, fireAt: null, fireForward: false, special: false });
export function replay(state, frames, input = null) {
  const s = structuredClone(state);
  for (let i = 0; i < frames; i++) E.step(s, input);
  return s;
}
export const wrapAngle = (a) => a - 2 * Math.PI * Math.floor((a + Math.PI) / (2 * Math.PI));

// Records key (D8).
export const RECORDS_KEY = 'naval.records.v1';
export const EMPTY_RECORDS = Object.freeze({ version: 1, streak: 0, bestStreak: 0, bestScore: 0, bestScoreClass: null, bestScoreDate: null });
export async function readRecords(page) {
  return page.evaluate((k) => window.localStorage.getItem(k), RECORDS_KEY);
}
export function numbersIn(text) {
  return (String(text).match(/\d+/g) || []).map(Number);
}

// GT16: visible, enabled buttons inside the root, and whether Tab from the root reaches each of them.
export async function tabReach(page, maxPresses = 80) {
  const list = await page.evaluate(() => {
    const r = window.__gh.root();
    for (const b of r.querySelectorAll('[data-gt16-id]')) b.removeAttribute('data-gt16-id');
    const bs = [...r.querySelectorAll('button')].filter((b) => window.__gh.visible(b) && !b.disabled);
    bs.forEach((b, i) => b.setAttribute('data-gt16-id', String(i)));
    return bs.map((b) => ({ id: String(b.getAttribute('data-gt16-id')), desc: window.__gh.desc(b), name: (b.getAttribute('aria-label') || b.textContent || '').replace(/\s+/g, ' ').trim() }));
  });
  await rootFocus(page);
  const seen = new Set();
  for (let i = 0; i < maxPresses && seen.size < list.length; i++) {
    await page.keyboard.press(TAB_KEY);
    const id = await page.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-gt16-id'));
    if (id !== null) seen.add(id);
  }
  return { list, missing: list.filter((b) => !seen.has(b.id)).map((b) => b.desc), noName: list.filter((b) => !b.name).map((b) => b.desc) };
}
