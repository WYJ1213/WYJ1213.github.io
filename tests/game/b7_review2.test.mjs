// Stage B7 review round 2 (v22): B plan 4.12 "test additions". ASCII-only.
// Builds as in b7_harbour: test build out-naval-test/ unless "production build" (out/).
// Item 1 (touch, test build): after Launch, in the menu phase at 1024x768, 1180x820, 1366x1024 and 667x375 touch, and
//   at 1024x768 touch after a match and Quit back to the menu: the game root [data-naval-game] is inside
//   [data-game-frame], its bottom <= the frame bottom + 1 px, and it does not intersect .crewrow (both boxes read in
//   the same evaluate, 500 ms after the menu appears).
// Item 2 (mouse, test build, 1024x768, 1120x800, 1200x800): click Launch; focus the first control of the menu panel
//   (the section with an h2 child that holds button[data-action="start"]) and press Tab (WebKit: Alt+Tab, TAB_KEY) until
//   focus leaves the panel.
//   Every focused control, within 1 s of receiving focus: is fully inside the viewport and inside the panel's border
//   box, does not overlap the actions row (the parent of button[data-action="start"]) unless it is inside that row,
//   and hits itself at its centre. Strip check: whenever the panel is scrolled less than to its end (and at the start,
//   scrollTop 0), elementFromPoint at 5 x 3 points between the actions row bottom and the panel's inner bottom edge
//   (x at 10/30/50/70/90 % of the inner width, away from the rounded corners; y clipped to the viewport) returns the
//   panel itself or an element inside the actions row.
//   v23 (final review of 4.12): the strip check runs at every scroll position, also after the test scrolls the panel
//   to its end; no visible element of the panel outside the row may intersect the band between the row bottom and the
//   panel's inner bottom; the row's computed background-color has alpha 1 and its border-top-width is >= 1 px.
// A5 gaps (production build):
//   - JavaScript off (1280x800, 375x812): the element in [data-game-frame] that shows site.harbourPage.launch has
//     class "dim" or a computed opacity < 1, and its computed cursor is not "pointer".
//   - location.search scan widened to the game's dynamic chunk(s): JS files under out/ containing "data-naval-game"
//     (at least one, so the scan is not vacuous; Next's router chunks do not contain it) have no "location.search".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { openGame, closeAll, DEV, PROD, devUrl, waitPhase, ensureLaunched, sleep, PROD_OUT, TAB_KEY } from './helpers/browser.mjs';
import { clicks, ACT } from './helpers/menu.mjs';
import { loadSiteGameTexts } from './helpers/copy_expected.mjs';

// ---------- item 1 ----------
const frameFit = (page) => page.evaluate(() => {
  const f = document.querySelector('[data-game-frame]');
  const root = window.__gh.root();
  const crew = document.querySelector('.crewrow');
  const box = (e) => { const r = e.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right) }; };
  return {
    frame: f ? box(f) : null, root: root ? box(root) : null, crew: crew ? box(crew) : null,
    inside: !!(f && root && f.contains(root)), fullscreen: root ? root.getAttribute('data-fullscreen') : null,
  };
});
function fitProblems(m, where) {
  if (!m.frame || !m.root || !m.crew) return [`${where}: setup: frame ${!!m.frame}, root ${!!m.root}, .crewrow ${!!m.crew}`];
  const out = [];
  if (!m.inside) out.push(`${where}: the game root is not inside [data-game-frame] in the menu (data-fullscreen ${m.fullscreen})`);
  if (m.root.bottom > m.frame.bottom + 1) out.push(`${where}: root bottom ${m.root.bottom} > frame bottom ${m.frame.bottom} + 1 (overflow ${m.root.bottom - m.frame.bottom} px)`);
  const hit = m.root.left < m.crew.right && m.crew.left < m.root.right && m.root.top < m.crew.bottom && m.crew.top < m.root.bottom;
  if (hit) out.push(`${where}: root ${JSON.stringify(m.root)} intersects .crewrow ${JSON.stringify(m.crew)}`);
  return out;
}
async function visibleClick(page, sel, scope = null) {
  const n = await page.evaluate(([s, sc]) => {
    const base = sc ? window.__gh.root().querySelector(sc) : window.__gh.root();
    const bs = base ? [...base.querySelectorAll(s)].filter((b) => window.__gh.visible(b)) : [];
    if (bs.length === 1) bs[0].click();
    return bs.length;
  }, [sel, scope]);
  assert.equal(n, 1, `setup: visible ${scope ? scope + ' ' : ''}${sel} count`);
}

for (const size of [{ width: 1024, height: 768 }, { width: 1180, height: 820 }, { width: 1366, height: 1024 }, { width: 667, height: 375 }]) {
  test(`B7 4.12 item 1 [test build ${size.width}x${size.height} touch, menu] the game root stays inside the frame (bottom <= frame bottom + 1) and does not meet .crewrow`, async () => {
    const o = await openGame({ path: devUrl({ launch: 1, seed: 5 }), size, touch: true });
    try {
      await ensureLaunched(o.page);
      await waitPhase(o.page, 'menu');
      await sleep(500);
      assert.deepEqual(fitProblems(await frameFit(o.page), `${size.width}x${size.height}`), [], 'B plan 4.12 item 1');
    } finally {
      await closeAll(o.context);
    }
  });
}

test('B7 4.12 item 1 [test build 1024x768 touch, menu after a match and Quit] the game root stays inside the frame and does not meet .crewrow', async () => {
  const o = await openGame({ path: devUrl({ launch: 1, seed: 5 }), size: { width: 1024, height: 768 }, touch: true });
  try {
    await ensureLaunched(o.page);
    await waitPhase(o.page, 'menu');
    await clicks(o.page, [ACT('start')]);
    await waitPhase(o.page, 'playing', 5000);
    await sleep(800);
    await visibleClick(o.page, 'button[data-action="pause"]');
    await waitPhase(o.page, 'paused', 3000);
    await visibleClick(o.page, 'button[data-action="quit"]', '[data-pause]');
    await waitPhase(o.page, 'menu', 5000);
    await sleep(500);
    assert.deepEqual(fitProblems(await frameFit(o.page), '1024x768 after Quit'), [], 'B plan 4.12 item 1');
  } finally {
    await closeAll(o.context);
  }
});

// ---------- item 2 ----------
// Runs in the page: state of the focused control and of the strip under the actions row.
function menuState() {
  const root = window.__gh.root();
  const start = root.querySelector('button[data-action="start"]');
  let menu = start;
  while (menu && menu !== root && !(menu.tagName === 'SECTION' && menu.querySelector(':scope > h2'))) menu = menu.parentElement;
  if (!start || !menu || menu === root) return { setup: 'no menu panel (section with an h2 child around button[data-action="start"])' };
  // v26 (C plan v3.9 C2.2): the keycaps join Set sail and Watch in one sticky bottom container, so the actions row is
  // the sticky ancestor of Set sail inside the panel when there is one (was: always start.parentElement).
  let row = start.parentElement;
  for (let e = start.parentElement; e && e !== menu; e = e.parentElement) if (getComputedStyle(e).position === 'sticky') { row = e; break; }
  const a = document.activeElement;
  const cs = getComputedStyle(menu);
  const m = menu.getBoundingClientRect();
  const inner = { top: m.top + parseFloat(cs.borderTopWidth), bottom: m.bottom - parseFloat(cs.borderBottomWidth), left: m.left + parseFloat(cs.borderLeftWidth), right: m.right - parseFloat(cs.borderRightWidth) };
  const rr = row.getBoundingClientRect();
  const out = { inMenu: !!a && menu.contains(a) && a !== menu, desc: a ? window.__gh.desc(a) : null, problems: [], strip: [] };
  if (out.inMenu) {
    const r = a.getBoundingClientRect();
    const t = 0.5;
    if (!(r.top >= Math.max(0, m.top) - t && r.bottom <= Math.min(innerHeight, m.bottom) + t && r.left >= Math.max(0, m.left) - t && r.right <= Math.min(innerWidth, m.right) + t)) out.problems.push(`not fully visible: ${JSON.stringify({ top: r.top, bottom: r.bottom })} in panel ${JSON.stringify({ top: m.top, bottom: m.bottom })}, viewport height ${innerHeight}`);
    if (!row.contains(a) && r.left < rr.right - t && rr.left < r.right - t && r.top < rr.bottom - t && rr.top < r.bottom - t) out.problems.push(`under the actions row: control ${Math.round(r.top)}-${Math.round(r.bottom)}, row ${Math.round(rr.top)}-${Math.round(rr.bottom)}`);
    const h = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
    if (!h || !(h === a || a.contains(h))) out.problems.push(`centre hits ${h ? window.__gh.desc(h) : null}`);
  }
  out.atEnd = menu.scrollTop + menu.clientHeight >= menu.scrollHeight - 1;
  out.overflow = menu.scrollHeight > menu.clientHeight + 1;
  // v23: the strip is checked at every scroll position, including scrolled to the end.
  const y0 = rr.bottom, y1 = Math.min(inner.bottom, innerHeight - 1);
  if (y1 - y0 > 0.5) {
    for (const y of [y0 + 0.5, (y0 + y1) / 2, y1 - 0.5]) {
      for (const fx of [0.1, 0.3, 0.5, 0.7, 0.9]) {
        const x = inner.left + (inner.right - inner.left) * fx;
        const h = document.elementFromPoint(x, y);
        if (!h || !(h === menu || row.contains(h))) out.strip.push(`(${Math.round(x)}, ${Math.round(y)}) hits ${h ? window.__gh.desc(h) : null}`);
      }
    }
  }
  // v23: no visible element of the panel (outside the row) shows between the row bottom and the panel's inner bottom.
  const bandTop = rr.bottom + 0.5, bandBottom = Math.min(inner.bottom, innerHeight);
  if (bandBottom - bandTop > 0.5) {
    for (const e of menu.querySelectorAll('*')) {
      if (row.contains(e) || e.contains(row) || !window.__gh.visible(e)) continue;
      const r = e.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) continue;
      if (r.bottom > bandTop && r.top < bandBottom && r.right > inner.left && r.left < inner.right) out.strip.push(`${window.__gh.desc(e)} visible below the actions row (${Math.round(Math.max(r.top, bandTop))}-${Math.round(Math.min(r.bottom, bandBottom))}, row bottom ${Math.round(rr.bottom)}, panel inner bottom ${Math.round(inner.bottom)})`);
    }
  }
  return out;
}

for (const size of [{ width: 1024, height: 768 }, { width: 1120, height: 800 }, { width: 1200, height: 800 }]) {
  test(`B7 4.12 item 2 [test build ${size.width}x${size.height} mouse] Tab through the menu: each focused control fully visible and not under the actions row; nothing but the row or the panel shows below the row`, async () => {
    const o = await openGame({ path: DEV, size });
    try {
      await o.page.locator('[data-game-frame] button[data-action="launch"]').click();
      await waitPhase(o.page, 'menu', 10000);
      await sleep(500);
      const problems = [];
      const s0 = await o.page.evaluate(menuState);
      assert.ok(!s0.setup, s0.setup);
      for (const p of s0.strip) problems.push(`scrollTop 0: ${p}`);
      // v23: the actions row looks like a footer: opaque background colour (alpha 1) and a top separator >= 1 px.
      const look = await o.page.evaluate(() => {
        // v26 (C2.2): the sticky ancestor of Set sail inside the panel when there is one (as in menuState).
        const start = window.__gh.root().querySelector('button[data-action="start"]');
        let row = start.parentElement;
        for (let e = start.parentElement; e && !(e.tagName === 'SECTION' && e.querySelector(':scope > h2')); e = e.parentElement) if (getComputedStyle(e).position === 'sticky') { row = e; break; }
        const cs = getComputedStyle(row);
        const c = cs.backgroundColor.trim();
        // alpha token: "rgba(r, g, b, a)", "... / a)" (a may be a percentage), "transparent"; otherwise 1.
        let tok = null;
        if (c === 'transparent') tok = '0';
        else if (/\//.test(c)) tok = c.split('/').pop().replace(')', '').trim();
        else if (/^rgba\(/.test(c)) tok = (c.slice(5, -1).split(',')[3] || '1').trim();
        const alpha = tok == null ? 1 : tok.endsWith('%') ? parseFloat(tok) / 100 : parseFloat(tok);
        return { background: c, alpha, borderTop: parseFloat(cs.borderTopWidth), borderTopStyle: cs.borderTopStyle };
      });
      if (!(look.alpha === 1)) problems.push(`actions row background ${look.background} is not opaque (alpha ${look.alpha})`);
      if (!(look.borderTop >= 1)) problems.push(`actions row has no top separator (border-top ${look.borderTop}px ${look.borderTopStyle})`);
      const first = await o.page.evaluate(() => {
        const root = window.__gh.root();
        let menu = root.querySelector('button[data-action="start"]');
        while (menu && menu !== root && !(menu.tagName === 'SECTION' && menu.querySelector(':scope > h2'))) menu = menu.parentElement;
        const f = [...menu.querySelectorAll('button, [tabindex]:not([tabindex="-1"]), a[href], input, select')].find((e) => !e.disabled && window.__gh.visible(e));
        if (f) f.focus();
        return f ? window.__gh.desc(f) : null;
      });
      assert.ok(first, 'setup: no focusable control in the menu panel');
      const seen = new Set();
      let steps = 0, sawStart = false;
      for (; steps < 80; steps++) {
        let st = await o.page.evaluate(menuState);
        for (const t0 = Date.now(); st.inMenu && (st.problems.length || st.strip.length) && Date.now() - t0 < 1000;) { await sleep(50); st = await o.page.evaluate(menuState); }
        if (!st.inMenu || seen.has(st.desc)) break;
        seen.add(st.desc);
        if (/data-action=start/.test(st.desc)) sawStart = true;
        for (const p of st.problems) problems.push(`${st.desc}: ${p}`);
        for (const p of st.strip) problems.push(`with ${st.desc} focused: strip ${p}`);
        await o.page.keyboard.press(TAB_KEY);
      }
      assert.ok(steps >= 8 && sawStart, `setup: Tab visited ${steps} controls in the menu panel (start reached: ${sawStart}); first ${first}`);
      // v23: scrolled to the end (the test scrolls the panel itself here), nothing but the panel or the row below the row.
      await o.page.evaluate(() => {
        const root = window.__gh.root();
        let menu = root.querySelector('button[data-action="start"]');
        while (menu && menu !== root && !(menu.tagName === 'SECTION' && menu.querySelector(':scope > h2'))) menu = menu.parentElement;
        menu.scrollTop = menu.scrollHeight;
      });
      await sleep(300);
      const sEnd = await o.page.evaluate(menuState);
      assert.ok(sEnd.atEnd, 'setup: the menu panel did not scroll to its end');
      for (const p of sEnd.strip) problems.push(`scrolled to the end: ${p}`);
      assert.deepEqual(problems, [], 'B plan 4.12 item 2');
    } finally {
      await closeAll(o.context);
    }
  });
}

// ---------- A5 gaps ----------
for (const size of [{ width: 1280, height: 800 }, { width: 375, height: 812 }]) {
  test(`B7 4.12 A5 [production build /harbour/ ${size.width}x${size.height}, JavaScript off] the Launch element is dim (.dim or opacity < 1) and its cursor is not pointer`, async () => {
    const h = await loadSiteGameTexts();
    const o = await openGame({ prod: true, path: PROD, size, javaScriptEnabled: false });
    try {
      assert.equal(await o.page.evaluate(() => document.documentElement.hasAttribute('data-js-ready')), false, 'setup: page scripts ran (JavaScript should be off)');
      const els = await o.page.evaluate((label) => {
        const f = document.querySelector('[data-game-frame]');
        const norm = (t) => t.replace(/\s+/g, ' ').trim();
        return f ? [...f.querySelectorAll('*')].filter((e) => norm(e.textContent) === label && ![...e.children].some((c) => norm(c.textContent) === label)).map((e) => {
          const cs = getComputedStyle(e);
          return { tag: e.tagName.toLowerCase(), dim: e.classList.contains('dim'), opacity: Number(cs.opacity), cursor: cs.cursor };
        }) : null;
      }, h.launch);
      assert.ok(els && els.length === 1, `setup: elements in the frame showing ${JSON.stringify(h.launch)}: ${JSON.stringify(els)}`);
      const e = els[0];
      assert.ok(e.dim || e.opacity < 1, `the Launch element without JavaScript is not dim ${JSON.stringify(e)} (B plan 4.11 item 7 / 4.12)`);
      assert.notEqual(e.cursor, 'pointer', `the Launch element without JavaScript has cursor pointer ${JSON.stringify(e)} (B plan 4.12)`);
    } finally {
      await closeAll(o.context);
    }
  });
}

function jsFiles(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.m?js$/.test(e.name)) out.push(p); } };
  walk(dir);
  return out;
}
test('B7 4.12 A5 [production build out/] the game chunk(s) (JS containing data-naval-game) have no location.search read', () => {
  const files = jsFiles(PROD_OUT);
  assert.ok(files.length > 0, `setup: no JS files under ${PROD_OUT} (run npm run build)`);
  const game = files.filter((f) => fs.readFileSync(f, 'utf8').includes('data-naval-game'));
  assert.ok(game.length >= 1, 'scan is vacuous: no production JS file contains "data-naval-game" (the game chunk)');
  const bad = game.filter((f) => fs.readFileSync(f, 'utf8').includes('location.search')).map((f) => path.relative(PROD_OUT, f));
  assert.deepEqual(bad, [], 'game chunk(s) of the production build read location.search (B plan 4.11 item 2 / 4.12)');
});
