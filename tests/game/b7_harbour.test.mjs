// Stage B7 (v20): the game on the Harbour page, B plan 4.10. ASCII-only.
// Builds: browser checks use the test build (out-naval-test/, `npm run build:naval-test`) unless marked
// "production build" (out/, `npm run build`); see helpers/browser.mjs.
// (a) Before launch (production and test build, mouse 1280x800 and touch 812x375): one [data-game-frame] holding
//     exactly one button[data-action="launch"] (text = site.harbourPage.launch, class "big", enabled) and no a;
//     no visible "How to play" / "Your fleet" / "Best score" (tests/fixtures/copy.json harbourPage.absent) and no
//     visible "coming soon"; a visible element in the frame has exactly the status sentence; site.harbourPage.status
//     is the plan sentence and site.harbourPage has no `soon`. Clicking Launch: [data-naval-game] appears INSIDE the
//     frame with data-phase "menu", and the pre-launch status line is no longer visible (v21: also on touch).
// (b) Radar pause (test build, 1280x800 mouse, reduced motion off): canvas[data-radar] data-frames grows within 1 s
//     in the menu; after Start (playing) it does not change over 1 s (read 300 ms after the phase change); paused
//     -> it grows within 1 s; resumed -> it stops again; back in the menu -> it grows; a forced end (over) -> grows.
// (c) Ship shapes (static): src/lib/shipShapes.ts exists and exports the five polygon lists equal to the ones the
//     base used in radar.ts and icons.ts (written out below); src/lib/radar.ts and src/game/icons.ts both import
//     from it and contain no polygon literal (a "[[number, number]" point list).
// (d) Title font (test build, menu, 1280x800): the menu title (visible element whose text is the site game title)
//     has computed font-family whose first family is Libre Baskerville, and after document.fonts.load for that
//     weight and size, document.fonts.check is true for it (the site's self-hosted face is available).
// (e) Production build /harbour/?debug=1&launch=1: after load and 1 s quiet there is no [data-naval-game] and
//     window.__naval is undefined; Launch then shows the menu and window.__naval is still undefined.
// Also (B plan 4.10 items 5 and 6, static): game.module.css writes every colour equal to a :root variable value of
// globals.css as var(--name, <that colour>); package.json has the build:naval-test script and .gitignore lists
// out-naval-test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openGame, closeAll, DEV, PROD, devUrl, waitPhase, ensureLaunched, naval, rootFocus, sleep, pollUntil } from './helpers/browser.mjs';
import { clicks, ACT } from './helpers/menu.mjs';
import { loadSiteGameTexts } from './helpers/copy_expected.mjs';
import { loadCopy } from '../helpers/site.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel) => {
  const abs = path.join(ROOT, rel);
  if (!fs.existsSync(abs)) throw new Error(`${rel} does not exist`);
  return fs.readFileSync(abs, 'utf8');
};
const STATUS = 'Four ships a side, about a minute a match.'; // B plan 4.10 item 2
const ABSENT = loadCopy().harbourPage.absent;

async function siteHarbour() {
  const mod = await import(new URL('../../src/content/site.ts', import.meta.url).href);
  return mod.site.harbourPage;
}

// ---------- (a) ----------
const preLaunch = (page, texts) => page.evaluate(({ absent, status }) => {
  const norm = (t) => t.replace(/\s+/g, ' ').trim();
  const frames = [...document.querySelectorAll('[data-game-frame]')];
  const f = frames[0];
  const vis = (e) => window.__gh.visible(e);
  const own = (e, t) => norm(e.textContent) === t && ![...e.children].some((c) => norm(c.textContent) === t);
  const visibleText = [...document.querySelectorAll('body *')].filter((e) => vis(e) && e.children.length === 0).map((e) => norm(e.textContent)).join(' | ');
  return {
    frames: frames.length,
    buttons: f ? [...f.querySelectorAll('button[data-action="launch"]')].map((b) => ({ text: norm(b.textContent), big: b.classList.contains('big'), disabled: b.disabled || b.getAttribute('aria-disabled') === 'true', visible: vis(b) })) : [],
    pageButtons: document.querySelectorAll('button[data-action="launch"]').length,
    anchors: f ? f.querySelectorAll('a').length : null,
    absent: absent.filter((t) => visibleText.includes(t)),
    soon: /coming soon/i.test(visibleText),
    status: f ? [...f.querySelectorAll('*')].filter((e) => vis(e) && own(e, status)).length : 0,
    root: !!document.querySelector('[data-naval-game]'),
  };
}, texts);

for (const [build, prod] of [['production build', true], ['test build', false]]) {
  for (const [size, touch] of [[{ width: 1280, height: 800 }, false], [{ width: 812, height: 375 }, true]]) {
    test(`B7 4.10 (a) [${build} /harbour/ ${size.width}x${size.height} ${touch ? 'touch' : 'mouse'}] before launch: one launch button (Launch, .big) and no a in the frame, status sentence shown, no menu texts, no "coming soon"; Launch shows the game menu inside the frame`, async () => {
      const h = await loadSiteGameTexts();
      const o = await openGame({ path: prod ? PROD : DEV, prod, size, touch });
      try {
        await sleep(300);
        const r = await preLaunch(o.page, { absent: ABSENT, status: STATUS });
        assert.equal(r.frames, 1, '[data-game-frame] count');
        assert.equal(r.root, false, '[data-naval-game] before Launch');
        assert.deepEqual(r.buttons, [{ text: h.launch, big: true, disabled: false, visible: true }], 'button[data-action="launch"] in the frame (B plan 4.10 item 1)');
        assert.equal(r.pageButtons, 1, 'button[data-action="launch"] on the whole page');
        assert.equal(r.anchors, 0, 'a elements in the frame');
        assert.deepEqual(r.absent, [], 'game menu texts visible before Launch');
        assert.equal(r.soon, false, '"coming soon" still visible (B plan 4.10 item 2: removed)');
        assert.equal(r.status, 1, `visible elements in the frame whose text is ${JSON.stringify(STATUS)}`);
        await o.page.locator('[data-game-frame] button[data-action="launch"]').click();
        await waitPhase(o.page, 'menu', 10000);
        const after = await o.page.evaluate((status) => {
          const f = document.querySelector('[data-game-frame]');
          const root = document.querySelector('[data-naval-game]');
          const norm = (t) => t.replace(/\s+/g, ' ').trim();
          return { inside: !!f && !!root && f.contains(root), statusVisible: [...document.querySelectorAll('[data-game-frame] *')].some((e) => window.__gh.visible(e) && norm(e.textContent) === status && !e.closest('[data-naval-game]')) };
        }, STATUS);
        assert.equal(after.inside, true, '[data-naval-game] is not inside [data-game-frame] after Launch (menu phase)');
        assert.equal(after.statusVisible, false, 'the pre-launch status line is still visible next to the game (B plan 4.10 item 1: the game replaces the pre-launch content; 4.11: checked on touch too)');
        assert.deepEqual(o.errors, [], 'page errors');
      } finally {
        await closeAll(o.context);
      }
    });
  }
}

test('B7 4.10 item 2 site.harbourPage.status is the new sentence and site.harbourPage has no soon', async () => {
  const h = await siteHarbour();
  assert.equal(h.status, STATUS);
  assert.equal(Object.hasOwn(h, 'soon'), false, 'site.harbourPage.soon still exists');
});

// ---------- (b) ----------
const radarFrames = (page) => page.evaluate(() => { const c = document.querySelector('canvas[data-radar]'); return c ? Number(c.getAttribute('data-frames')) : null; });
async function grows(page, ms = 1000) {
  const f0 = await radarFrames(page);
  const ok = await pollUntil(page, (f) => { const c = document.querySelector('canvas[data-radar]'); return !!c && Number(c.getAttribute('data-frames')) > f; }, f0, { timeout: ms, interval: 50 });
  return { ok, f0, f1: await radarFrames(page) };
}
async function still(page) {
  await sleep(300);
  const f0 = await radarFrames(page);
  await sleep(1000);
  return { f0, f1: await radarFrames(page) };
}

test('B7 4.10 (b) [test build /harbour/ 1280x800, reduced motion off] the radar stops while a match is playing and runs in the menu, paused, and end layer', async () => {
  const o = await openGame({ path: devUrl({ launch: 1, debug: 1, seed: 4 }), reducedMotion: 'no-preference' });
  try {
    await ensureLaunched(o.page);
    await waitPhase(o.page, 'menu');
    const f = await radarFrames(o.page);
    assert.ok(typeof f === 'number' && !Number.isNaN(f), `setup: canvas[data-radar] data-frames ${f}`);
    let g = await grows(o.page);
    assert.ok(g.ok, `setup: radar not running in the menu (${g.f0} -> ${g.f1})`);
    const steps = [];
    await clicks(o.page, [ACT('start')]);
    await waitPhase(o.page, 'playing', 5000);
    let s = await still(o.page);
    steps.push(['playing', s.f1 === s.f0, `${s.f0} -> ${s.f1}`]);
    await rootFocus(o.page);
    await o.page.keyboard.press('Escape');
    await waitPhase(o.page, 'paused', 3000);
    g = await grows(o.page);
    steps.push(['paused', g.ok, `${g.f0} -> ${g.f1}`]);
    await clicks(o.page, [`[data-pause] ${ACT('resume')}`]);
    await waitPhase(o.page, 'playing', 3000);
    s = await still(o.page);
    steps.push(['resumed', s.f1 === s.f0, `${s.f0} -> ${s.f1}`]);
    await o.page.keyboard.press('Escape');
    await waitPhase(o.page, 'paused', 3000);
    await clicks(o.page, [`[data-pause] ${ACT('quit')}`]);
    await waitPhase(o.page, 'menu', 3000);
    g = await grows(o.page);
    steps.push(['menu after quit', g.ok, `${g.f0} -> ${g.f1}`]);
    await clicks(o.page, [ACT('start')]);
    await waitPhase(o.page, 'playing', 5000);
    s = await still(o.page);
    steps.push(['playing again', s.f1 === s.f0, `${s.f0} -> ${s.f1}`]);
    await naval(o.page, 'forceResult', 'green');
    await waitPhase(o.page, 'over', 3000);
    g = await grows(o.page);
    steps.push(['over', g.ok, `${g.f0} -> ${g.f1}`]);
    const bad = steps.filter((x) => !x[1]).map((x) => `${x[0]}: data-frames ${x[2]} (${x[0].startsWith('playing') || x[0] === 'resumed' ? 'must not change' : 'must grow within 1 s'})`);
    assert.deepEqual(bad, [], `radar vs naval-game:active (B plan 4.10 item 3); active events ${JSON.stringify(await o.page.evaluate(() => window.__activeLog))}`);
  } finally {
    await closeAll(o.context);
  }
});

// ---------- (c) ----------
// The five polygon lists of the base (identical in src/lib/radar.ts and src/game/icons.ts at a84cca9).
const BASE_POLYGONS = {
  DD: [[[0, -0.5], [1, 0], [0, 0.5]]],
  CA: [[[0, -0.5], [0.37, -0.5], [0.22, 0.5], [0, 0.5]], [[0.48, -0.5], [0.76, -0.5], [1, 0], [0.76, 0.5], [0.33, 0.5]]],
  BB: [[[0, -0.5], [0.27, -0.5], [0.13, 0.5], [0, 0.5]], [[0.36, -0.5], [0.5, -0.5], [0.36, 0.5], [0.22, 0.5]], [[0.6, -0.5], [0.78, -0.5], [1, 0], [0.78, 0.5], [0.46, 0.5]]],
  CV: [[[0, -0.5], [0.6, -0.5], [0.6, -0.1], [0, -0.1]], [[0, 0.1], [0.6, 0.1], [0.6, 0.5], [0, 0.5]], [[0.66, -0.5], [0.77, -0.5], [1, 0], [0.77, 0.5], [0.66, 0.5]]],
  SS: [[[0, -0.5], [0.1, -0.45], [0.1, 0.45], [0, 0.5]], [[0.17, -0.4], [1, 0], [0.17, 0.4]]],
};
const POLY_LITERAL = /\[\s*\[\s*-?\d*\.?\d+\s*,\s*-?\d*\.?\d+\s*\]/;
const importsShipShapes = (src) => /^\s*import\s[^;]*?from\s*['"](?:@\/lib\/shipShapes|(?:\.\.?\/)+(?:lib\/)?shipShapes)(?:\.ts)?['"]/m.test(src);
// Polygon lists of an exported value: { DD: polys } or { DD: { p: polys, ... } } (any key holding a polygon list).
function polygonsOf(v, cls) {
  const x = v && v[cls];
  if (Array.isArray(x)) return x;
  if (x && typeof x === 'object') for (const k of Object.keys(x)) if (Array.isArray(x[k]) && Array.isArray(x[k][0]) && Array.isArray(x[k][0][0])) return x[k];
  return undefined;
}

test('B7 4.10 (c) src/lib/shipShapes.ts exports the five base polygon lists; radar.ts and icons.ts import it and hold no polygon literal', async () => {
  const shapes = read('src/lib/shipShapes.ts');
  assert.ok(POLY_LITERAL.test(shapes), 'setup: shipShapes.ts has no point list (the literal pattern would be vacuous)');
  const mod = await import(new URL('../../src/lib/shipShapes.ts', import.meta.url).href);
  const found = Object.entries(mod).filter(([, v]) => v && typeof v === 'object' && Object.keys(BASE_POLYGONS).every((c) => polygonsOf(v, c)));
  assert.ok(found.length >= 1, `no export of shipShapes.ts maps DD, CA, BB, CV, SS to polygon lists (exports: ${Object.keys(mod).join(', ')})`);
  const [name, v] = found[0];
  for (const c of Object.keys(BASE_POLYGONS)) assert.deepEqual(polygonsOf(v, c), BASE_POLYGONS[c], `${name}.${c} polygons differ from the base (B plan 4.10 item 4: drawings must stay pixel-identical)`);
  const problems = [];
  for (const f of ['src/lib/radar.ts', 'src/game/icons.ts']) {
    const src = read(f);
    if (!importsShipShapes(src)) problems.push(`${f} does not import from src/lib/shipShapes.ts`);
    const m = src.match(POLY_LITERAL);
    if (m) problems.push(`${f} still holds a polygon literal: ${JSON.stringify(src.slice(m.index, m.index + 40))}`);
  }
  assert.deepEqual(problems, []);
});

// ---------- (d) ----------
test('B7 4.10 (d) [test build /harbour/ 1280x800] the game title uses the site serif: first family Libre Baskerville, and that face is available on the page', async () => {
  const h = await loadSiteGameTexts();
  const o = await openGame({ path: devUrl({ launch: 1 }) });
  try {
    await ensureLaunched(o.page);
    await waitPhase(o.page, 'menu');
    const r = await o.page.evaluate(async (t) => {
      const norm = (x) => x.replace(/\s+/g, ' ').trim();
      const els = [...window.__gh.root().querySelectorAll('*')].filter((e) => window.__gh.visible(e) && norm(e.textContent) === t && ![...e.children].some((c) => norm(c.textContent) === t));
      if (!els.length) return null;
      const cs = getComputedStyle(els[0]);
      await document.fonts.ready;
      const font = `${cs.fontWeight} ${cs.fontSize} "Libre Baskerville"`;
      let loaded = null;
      try { loaded = (await document.fonts.load(font)).length; } catch (e) { loaded = String(e); }
      return { family: cs.fontFamily, font, loaded, check: document.fonts.check(font), faces: [...document.fonts].filter((f) => f.family.replace(/["']/g, '') === 'Libre Baskerville').length };
    }, h.gameTitle);
    assert.ok(r, `no visible element in the game whose text is ${JSON.stringify(h.gameTitle)}`);
    const first = r.family.split(',')[0].trim().replace(/^["']|["']$/g, '');
    assert.equal(first, 'Libre Baskerville', `game title font-family ${r.family} (B plan 4.10 item 5: var(--serif, ...))`);
    assert.ok(r.faces >= 1 && r.loaded >= 1 && r.check, `Libre Baskerville not available for ${r.font}: ${JSON.stringify(r)}`);
  } finally {
    await closeAll(o.context);
  }
});

// ---------- (e) ----------
test('B7 4.10 (e) [production build /harbour/?debug=1&launch=1] no auto-launch and no window.__naval; Launch shows the menu, still no window.__naval', async () => {
  const o = await openGame({ prod: true, path: `${PROD}?debug=1&launch=1` });
  try {
    await sleep(1500);
    const r = await o.page.evaluate(() => ({ root: document.querySelectorAll('[data-naval-game]').length, naval: typeof window.__naval, launch: document.querySelectorAll('button[data-action="launch"]').length }));
    assert.deepEqual(r, { root: 0, naval: 'undefined', launch: 1 }, 'before Launch (launch=1 and debug=1 must be ignored in the production build)');
    await o.page.locator('button[data-action="launch"]').click();
    await waitPhase(o.page, 'menu', 10000);
    await sleep(500);
    assert.equal(await o.page.evaluate(() => typeof window.__naval), 'undefined', 'window.__naval after Launch in the production build');
  } finally {
    await closeAll(o.context);
  }
});

// ---------- items 5 and 6 (static) ----------
test('B7 4.10 item 5 game.module.css: every colour equal to a :root variable value of globals.css is written as var(--that-variable, <the colour>)', () => {
  const g = read('src/app/globals.css');
  const rootBlock = (g.match(/:root\s*\{([^}]*)\}/) || [, ''])[1];
  const vars = [...rootBlock.matchAll(/(--[\w-]+)\s*:\s*(#[0-9a-fA-F]{3,8})\s*;/g)].map((m) => ({ name: m[1], value: m[2].toLowerCase() }));
  assert.ok(vars.some((v) => v.name === '--acc'), `setup: --acc not found among the :root colour variables ${JSON.stringify(vars)}`);
  const css = read('src/game/game.module.css');
  const bad = [];
  for (const m of css.matchAll(/#[0-9a-fA-F]{3,8}\b/g)) {
    const hex = m[0].toLowerCase();
    const same = vars.filter((v) => v.value === hex);
    if (!same.length) continue;
    const before = css.slice(Math.max(0, m.index - 60), m.index);
    const ok = same.some((v) => new RegExp(`var\\(\\s*${v.name}\\s*,\\s*$`).test(before));
    if (!ok) bad.push(`${m[0]} at offset ${m.index} equals ${same.map((v) => v.name).join(' / ')} but is not its var() fallback: ${JSON.stringify(css.slice(Math.max(0, m.index - 30), m.index + 10))}`);
  }
  assert.deepEqual(bad, []);
});

test('B7 4.10 item 6 package.json has build:naval-test (NEXT_PUBLIC_NAVAL_TEST=1 next build, out -> out-naval-test) and .gitignore lists out-naval-test', () => {
  const pkg = JSON.parse(read('package.json'));
  const sc = pkg.scripts && pkg.scripts['build:naval-test'];
  assert.ok(typeof sc === 'string', 'package.json scripts["build:naval-test"] missing');
  // The script may do the work inline or call a file of this repo; the text checked is the script plus every file
  // of the repo it names.
  const named = sc.split(/\s+/).map((t) => t.replace(/^['"]|['"]$/g, '')).filter((t) => /\.(m?js|cjs|ts|sh)$/.test(t) && fs.existsSync(path.join(ROOT, t)));
  const text = [sc, ...named.map((t) => read(t))].join('\n');
  assert.ok(/NEXT_PUBLIC_NAVAL_TEST/.test(text) && /\b1\b/.test(text) && /next(\s|['"],\s*['"])build/.test(text) && /out-naval-test/.test(text), `build:naval-test ${JSON.stringify(sc)} (files ${JSON.stringify(named)}) does not set NEXT_PUBLIC_NAVAL_TEST, run next build and produce out-naval-test`);
  const gi = read('.gitignore').split('\n').map((l) => l.trim());
  assert.ok(gi.some((l) => /^\/?out-naval-test\/?$/.test(l)), '.gitignore does not list out-naval-test');
});
