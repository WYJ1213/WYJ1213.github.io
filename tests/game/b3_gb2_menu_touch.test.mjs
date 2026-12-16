// Stage B3, GB2 (B plan v4 section 5): the menu on every landscape touch size and with a mouse at 1280x800.
// Touch sizes: every visible menu button >= 44 x 44; each button (enabled or not) can be brought fully into the
// viewport by real CDP touch drags (Input.dispatchTouchEvent; no programmatic scrolling) and elementFromPoint at its
// centre is the button itself; no horizontal scroll. Mouse 1280x800: no horizontal scroll, every button inside the
// viewport after scrollIntoView and not covered. ASCII-only.
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openGame, closeAll, devUrl, waitPhase, ensureLaunched, horizontalScrollProblems, touchScreen, sizeName, targetProblems, boxes, IS_WEBKIT } from './helpers/browser.mjs';
import { LANDSCAPE, SIZE_CONCURRENCY } from './helpers/devices.mjs';
import { dragIntoView, rootStyle } from './helpers/touch.mjs';

function wall(name) {
  let t0 = 0;
  before(() => { t0 = performance.now(); });
  after(() => console.log(`[timing] ${name}: ${((performance.now() - t0) / 1000).toFixed(1)} s wall`));
}

async function openMenuAt(size, touch) {
  const o = await openGame({ path: devUrl({ seed: 2, launch: 1, debug: 1 }), size, touch });
  try {
    await ensureLaunched(o.page);
    await waitPhase(o.page, 'menu', 5000);
    await o.page.evaluate(() => {
      [...window.__gh.root().querySelectorAll('button')].forEach((b, i) => b.setAttribute('data-gb2-id', String(i)));
    });
  } catch (e) {
    await closeAll(o.context);
    throw e;
  }
  return o;
}

const MENU_BUTTONS = '[data-naval-game] button';

describe('B3 GB2 menu by touch drag, landscape touch sizes', { concurrency: SIZE_CONCURRENCY }, () => {
  wall('b3 GB2 touch');
  for (const size of LANDSCAPE) {
    it(`B3 GB2 [${sizeName(size)} touch] every menu button >= 44 x 44, reachable by touch drags (WebKit: scrollIntoView) and not covered; no horizontal scroll`, async () => {
      const { page, context, errors } = await openMenuAt(size, true);
      const touch = await touchScreen(context, page);
      try {
        const rs = await rootStyle(page);
        assert.equal(rs.touch, 'true', 'data-touch');
        const all = await boxes(page, MENU_BUTTONS);
        const visible = all.filter((b) => b.visible);
        assert.ok(visible.length >= 20, `only ${visible.length} visible menu buttons (ships 3, teammates 15, difficulties 4, start, watch, random, clear, reset)`);
        const p = targetProblems(visible);
        const ids = await page.evaluate(() => [...window.__gh.root().querySelectorAll('button')].filter((b) => window.__gh.visible(b)).map((b) => b.getAttribute('data-gb2-id')));
        for (const id of ids) {
          // v26 (C plan v3.9 C2.7): with a scrolling content area above a fixed footer, a button must come into the
          // visible part of its scroll container (container rect within the viewport), not just into the viewport.
          // The rect is given relative to that area (top shifted to 0, vh = area height); without a scrolling
          // ancestor the area is the viewport, as before.
          const getRect = () => page.evaluate((i) => {
            const b = document.querySelector(`[data-gb2-id="${i}"]`);
            if (!b) return null;
            let sc = null;
            for (let e = b.parentElement; e && e !== document.body; e = e.parentElement) { const o = getComputedStyle(e).overflowY; if ((o === 'auto' || o === 'scroll') && e.scrollHeight > e.clientHeight + 1) { sc = e; break; } }
            const a = sc ? sc.getBoundingClientRect() : { top: 0, bottom: innerHeight };
            const top = Math.max(0, a.top), bottom = Math.min(innerHeight, a.bottom);
            const r = window.__gh.rect(b);
            return { rect: { ...r, top: r.top - top, bottom: r.bottom - top }, vw: innerWidth, vh: bottom - top };
          }, id);
          // WebKit: no CDP touch drags, so the button is scrolled with scrollIntoView (layout and cover checks only).
          const r = IS_WEBKIT
            ? await page.evaluate((i) => { const b = document.querySelector(`[data-gb2-id="${i}"]`); b.scrollIntoView({ block: 'center' }); const q = b.getBoundingClientRect(); return q.left >= -0.5 && q.top >= -0.5 && q.right <= innerWidth + 0.5 && q.bottom <= innerHeight + 0.5 ? { ok: true } : { ok: false, why: 'not inside the viewport after scrollIntoView' }; }, id)
            : await dragIntoView(page, touch, getRect);
          const desc = await page.evaluate((i) => window.__gh.desc(document.querySelector(`[data-gb2-id="${i}"]`)), id);
          if (!r.ok) { p.push(`${desc}: ${r.why}`); continue; }
          const hit = await page.evaluate((i) => window.__gh.hitsSelf(document.querySelector(`[data-gb2-id="${i}"]`)), id);
          if (!hit) p.push(`${desc}: covered at its centre after dragging it into view`);
        }
        p.push(...(await horizontalScrollProblems(page, 2)));
        assert.equal(await page.evaluate(() => window.__gh.phase()), 'menu', 'dragging must not leave the menu');
        assert.deepEqual(p, []);
        assert.deepEqual(errors, []);
      } finally {
        await touch.detach();
        await closeAll(context);
      }
    });
  }
});

it('B3 GB2 [1280x800 mouse] menu: no horizontal scroll; every button inside the viewport after scrollIntoView and not covered', async () => {
  const { page, context } = await openMenuAt({ width: 1280, height: 800 }, false);
  try {
    const p = await page.evaluate(() => {
      const out = [];
      for (const b of window.__gh.root().querySelectorAll('button')) {
        if (!window.__gh.visible(b)) continue;
        b.scrollIntoView({ block: 'center', behavior: 'instant' });
        const r = window.__gh.rect(b);
        if (!window.__gh.inViewport(r)) out.push(`${window.__gh.desc(b)} outside the viewport`);
        else if (!window.__gh.hitsSelf(b)) out.push(`${window.__gh.desc(b)} covered`);
      }
      return out;
    });
    p.push(...(await horizontalScrollProblems(page, 2)));
    assert.deepEqual(p, []);
  } finally {
    await closeAll(context);
  }
});
