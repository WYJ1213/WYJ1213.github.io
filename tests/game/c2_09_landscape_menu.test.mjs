// Stage C2, plan C v3.9 C2.7: touch landscape menu = scrolling content area + opaque fixed footer with Set sail and
// Watch; scroll hint; compact layout (height <= 500). Sizes 667x375, 844x390, 932x430 (touch, both engines);
// 1180x820 touch for the non-compact case. ASCII-only.
// Terms used below:
//   footer   = the nearest ancestor of Set sail (button[data-action="start"]) that also holds Watch
//              (button[data-action="watch"]) and has an opaque background (background-color alpha >= 0.99, or a
//              background-image whose colours all have alpha 1); it must not be inside the scroller.
//   scroller = the nearest scrolling ancestor (overflow-y auto / scroll, scrollHeight > clientHeight) of the DD ship
//              card; the content area. v26.1: the Harbour page itself may scroll (nav bar, crew section); scrolling
//              the content area to top / middle / bottom must leave window.scrollY unchanged (0.5 px), starting from
//              the page position right after the game opens.
//   visible part of a control = control rect (intersect) scroller rect (intersect) viewport.
// Checks at scrollTop 0, middle and bottom (set on the scroller), and after portrait -> landscape:
//   footer inside the viewport, bottom within 1 px of the viewport bottom, scroller bottom <= footer top + 1;
//   Set sail and Watch inside the footer and the viewport, elementFromPoint at their centres is the button or a child;
//   no visible part of a content control (button, input, select, [role=switch]) enters the footer (> 0.5 px both ways).
// Scroll hint: one shown element whose text is GAME_COPY scroll text "Scroll for more \u2193" while the scroller has
//   more than 4 px left, none at the bottom (<= 4 px); while shown it sits above the footer (bottom <= footer top + 1)
//   and its centre is within 2 px of the footer's horizontal centre.
// Set sail after Clear: disabled (disabled attribute or aria-disabled="true") and still shown in the footer.
// Compact (height <= 500): menu title h2 font-size 26 px (0.5 px); ship card descriptions (GAME_COPY.ships[c].
//   description) not shown. 1180x820 touch: descriptions shown.
import { describe, it, test } from 'node:test';
import assert from 'node:assert/strict';
import { openGame, closeAll, devUrl, waitPhase, ensureLaunched, sizeName } from './helpers/browser.mjs';
import { SIZE_CONCURRENCY } from './helpers/devices.mjs';
import { clicks, ACT } from './helpers/menu.mjs';
import { installC2, C2_SCROLL_MORE } from './helpers/c2.mjs';
import { loadGameCopy, stringLeaves } from './helpers/copy_expected.mjs';

const PHONES = [{ width: 667, height: 375 }, { width: 844, height: 390 }, { width: 932, height: 430 }];

async function openMenuAt(size) {
  const o = await openGame({ path: devUrl({ seed: 2, launch: 1, debug: 1 }), size, touch: true });
  try {
    await ensureLaunched(o.page);
    await waitPhase(o.page, 'menu', 5000);
    await installC2(o.page);
    await o.page.evaluate(FOOT);
  } catch (e) {
    await closeAll(o.context);
    throw e;
  }
  return o;
}

const FOOT = `
(() => {
  const c2 = window.__c2;
  const opaque = (e) => {
    const cs = getComputedStyle(e);
    if (c2.alpha(cs.backgroundColor) >= 0.99) return true;
    const img = cs.backgroundImage;
    if (!img || img === 'none') return false;
    const cols = img.match(/rgba?\\([^)]*\\)/g) || [];
    return cols.length > 0 && cols.every((c) => c2.alpha(c) >= 0.99);
  };
  const vp = () => ({ left: 0, top: 0, right: innerWidth, bottom: innerHeight, width: innerWidth, height: innerHeight });
  const root = () => window.__gh.root();
  const start = () => root().querySelector('button[data-action="start"]');
  const watch = () => [...root().querySelectorAll('button[data-action="watch"]')].find((b) => c2.shown(b)) || null;
  const footer = () => { const s = start(), w = watch(); if (!s || !w) return null; for (let e = s.parentElement; e && e !== root().parentElement; e = e.parentElement) if (e.contains(w) && opaque(e)) return e; return null; };
  const scroller = () => { const card = root().querySelector('button[data-ship="DD"]'); return card ? c2.scrollerOf(card) : null; };
  const hits = (b) => { const r = b.getBoundingClientRect(); const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!h && (h === b || b.contains(h)); };
  const check = (label) => {
    const p = [];
    const f = footer();
    const sc = scroller();
    if (!f) { p.push(label + ': no opaque footer holding Set sail and Watch'); return p; }
    if (!sc) { p.push(label + ': no scrolling content area around the ship cards'); return p; }
    if (sc.contains(f)) p.push(label + ': the footer is inside the scrolling content area');
    const fr = c2.rect(f), sr = c2.rect(sc), v = vp();
    if (fr.top < -0.5 || fr.left < -0.5 || fr.right > innerWidth + 0.5 || fr.bottom > innerHeight + 0.5) p.push(label + ': footer ' + JSON.stringify(fr) + ' not inside the viewport');
    if (Math.abs(fr.bottom - innerHeight) > 1) p.push(label + ': footer bottom ' + fr.bottom.toFixed(1) + ', viewport ' + innerHeight);
    if (sr.bottom > fr.top + 1) p.push(label + ': content area bottom ' + sr.bottom.toFixed(1) + ' below the footer top ' + fr.top.toFixed(1));
    for (const b of [start(), watch()]) {
      const r = c2.rect(b);
      if (!f.contains(b)) p.push(label + ': ' + b.dataset.action + ' not in the footer');
      if (r.top < -0.5 || r.left < -0.5 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5) p.push(label + ': ' + b.dataset.action + ' ' + JSON.stringify(r) + ' not inside the viewport');
      if (!hits(b)) p.push(label + ': elementFromPoint at the centre of ' + b.dataset.action + ' is not the button');
    }
    const ctrls = [...sc.querySelectorAll('button, input, select, [role="switch"]')].filter((e) => !f.contains(e) && c2.shown(e));
    for (const e of ctrls) {
      const vis = c2.inter(c2.inter(c2.rect(e), sr) || { left: 0, top: 0, right: 0, bottom: 0 }, v);
      if (vis && c2.overlap(vis, fr)) p.push(label + ': visible part of ' + (e.dataset.ship || e.dataset.action || e.dataset.difficulty || e.dataset.teammateClass || e.tagName) + ' ' + JSON.stringify(vis) + ' enters the footer ' + JSON.stringify(fr));
    }
    return p;
  };
  const hint = (want) => {
    const all = [...root().querySelectorAll('*')].filter((e) => c2.norm(e.textContent) === c2.norm(want) && c2.shown(e) && c2.eff(e) > 0.05);
    return all.filter((e) => !all.some((o) => o !== e && e.contains(o)));
  };
  const scrollTo = (where) => { const sc = scroller(); if (!sc) return null; const max = sc.scrollHeight - sc.clientHeight; sc.scrollTop = where === 'top' ? 0 : where === 'middle' ? Math.round(max / 2) : max; return { top: sc.scrollTop, max }; };
  window.__c2f = { footer, scroller, check, hint, scrollTo, start, watch };
})();
`;
const raf = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

describe('C2.7 touch landscape menu footer', { concurrency: SIZE_CONCURRENCY }, () => {
  for (const size of PHONES) {
    it(`C2.7 [${sizeName(size)} touch] opaque footer with Set sail and Watch at the viewport bottom, fully visible and hit at scroll top / middle / bottom and after portrait -> landscape; scrolling the menu leaves window.scrollY unchanged; no visible content control enters it`, async () => {
      const { page, context, errors } = await openMenuAt(size);
      try {
        const p = [];
        const y0 = await page.evaluate(() => window.scrollY);
        for (const where of ['top', 'middle', 'bottom']) {
          const sc = await page.evaluate((w) => window.__c2f.scrollTo(w), where);
          await raf(page);
          p.push(...(await page.evaluate((l) => window.__c2f.check(l), `${where} ${JSON.stringify(sc)}`)));
          const y = await page.evaluate(() => window.scrollY);
          if (Math.abs(y - y0) > 0.5) p.push(`${where}: scrolling the menu moved the page (window.scrollY ${y0} -> ${y})`);
        }
        await page.setViewportSize({ width: size.height, height: size.width });
        await waitPhase(page, 'rotate', 3000);
        await page.setViewportSize(size);
        await waitPhase(page, 'menu', 3000);
        await installC2(page);
        await page.evaluate(FOOT);
        await raf(page);
        p.push(...(await page.evaluate(() => window.__c2f.check('after portrait -> landscape'))));
        assert.deepEqual(p.slice(0, 15), [], `${p.length} problems`);
        assert.deepEqual(errors, []);
      } finally {
        await closeAll(context);
      }
    });

    it(`C2.7 [${sizeName(size)} touch] scroll hint "Scroll for more \\u2193" above the footer and centred while more content is below; hidden at the bottom; compact layout: title 26 px, no ship descriptions`, async () => {
      const { page, context } = await openMenuAt(size);
      try {
        const C = await loadGameCopy();
        const p = [];
        await page.evaluate(() => window.__c2f.scrollTo('top'));
        await raf(page);
        let h = await page.evaluate((t) => {
          const hs = window.__c2f.hint(t);
          const f = window.__c2f.footer();
          return { n: hs.length, r: hs[0] ? window.__c2.rect(hs[0]) : null, f: f ? window.__c2.rect(f) : null };
        }, C2_SCROLL_MORE);
        if (h.n !== 1) p.push(`scroll top: ${h.n} shown scroll hints`);
        else if (h.f) {
          if (h.r.bottom > h.f.top + 1) p.push(`scroll hint bottom ${h.r.bottom.toFixed(1)} below the footer top ${h.f.top.toFixed(1)}`);
          const cx = (h.r.left + h.r.right) / 2, fx = (h.f.left + h.f.right) / 2;
          if (Math.abs(cx - fx) > 2) p.push(`scroll hint centre x ${cx.toFixed(1)}, footer centre ${fx.toFixed(1)}`);
        } else p.push('no footer');
        await page.evaluate(() => window.__c2f.scrollTo('bottom'));
        await raf(page);
        await page.waitForTimeout(300);
        h = await page.evaluate((t) => window.__c2f.hint(t).length, C2_SCROLL_MORE);
        if (h !== 0) p.push(`scroll bottom: ${h} shown scroll hints`);
        const compact = await page.evaluate((descs) => {
          const root = window.__gh.root();
          const h2 = [...root.querySelectorAll('h2')].find((e) => window.__c2.shown(e));
          const shownDesc = descs.filter((d) => [...root.querySelectorAll('button[data-ship] *')].some((e) => window.__c2.norm(e.textContent) === d && window.__c2.shown(e)));
          return { h2: h2 ? parseFloat(getComputedStyle(h2).fontSize) : null, shownDesc };
        }, ['DD', 'CA', 'BB'].map((c) => C.ships[c].description));
        if (compact.h2 === null || Math.abs(compact.h2 - 26) > 0.5) p.push(`menu title font-size ${compact.h2}, expected 26 px`);
        if (compact.shownDesc.length) p.push(`ship descriptions shown: ${JSON.stringify(compact.shownDesc)}`);
        assert.deepEqual(p, []);
      } finally {
        await closeAll(context);
      }
    });
  }
});

for (const size of [PHONES[0]]) {
  test(`C2.7 [${sizeName(size)} touch] after Clear: Set sail disabled but shown in the footer; after Random: a real touch tap on Set sail starts the match`, async () => {
    const { page, context, errors } = await openMenuAt(size);
    try {
      await clicks(page, [ACT('clear-teammates')]);
      await raf(page);
      const st = await page.evaluate(() => {
        const s = window.__c2f.start();
        const f = window.__c2f.footer();
        return { disabled: s.disabled || s.getAttribute('aria-disabled') === 'true', shown: window.__c2.shown(s), inFooter: !!f && f.contains(s) };
      });
      assert.deepEqual(st, { disabled: true, shown: true, inFooter: true }, 'Set sail after Clear');
      await clicks(page, [ACT('random-teammates')]);
      await raf(page);
      const c = await page.evaluate(() => { const r = window.__c2f.start().getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
      await page.touchscreen.tap(c.x, c.y);
      await waitPhase(page, 'playing', 5000);
      assert.deepEqual(errors, []);
    } finally {
      await closeAll(context);
    }
  });
}

test('C2.7 [1180x820 touch] ship card descriptions are shown (compact layout only at height <= 500)', async () => {
  const { page, context } = await openGame({ path: devUrl({ seed: 2, launch: 1, debug: 1 }), size: { width: 1180, height: 820 }, touch: true });
  try {
    await ensureLaunched(page);
    await waitPhase(page, 'menu', 5000);
    await installC2(page);
    const C = await loadGameCopy();
    const shown = await page.evaluate((descs) => {
      const root = window.__gh.root();
      return descs.filter((d) => [...root.querySelectorAll('button[data-ship] *')].some((e) => window.__c2.norm(e.textContent) === d && window.__c2.shown(e)));
    }, ['DD', 'CA', 'BB'].map((c) => C.ships[c].description));
    assert.equal(shown.length, 3, `descriptions shown: ${JSON.stringify(shown)}`);
  } finally {
    await closeAll(context);
  }
});

test('C2.7 GAME_COPY holds the scroll hint text', async () => {
  const C = await loadGameCopy();
  assert.ok(stringLeaves(C).includes(C2_SCROLL_MORE), `no GAME_COPY string equals ${JSON.stringify(C2_SCROLL_MORE)}`);
});
