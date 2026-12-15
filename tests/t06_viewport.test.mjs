// T6 (A6): first screen and horizontal scroll, viewports 375x812 and 1280x800, scroll position 0.
// v6: h1 and CTAs must also be visible (T2 rule 4) and the 4 CTA boxes must not overlap pairwise.
// Plan v2-6 T6: no horizontal scroll also on /resume/, /contact/ and /harbour/ at both viewports.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { makeSite, PAGES, waitForJsReady, sleep } from './helpers/site.mjs';

const site = makeSite();
after(() => site.close());

const VIEWPORTS = [{ width: 375, height: 812 }, { width: 1280, height: 800 }];

async function measure(viewport) {
  const { page, context } = await site.open({ viewport });
  try {
    await page.evaluate(() => window.scrollTo(0, 0));
    return await page.evaluate(() => {
      const de = document.documentElement;
      const vw = de.clientWidth;
      const vh = de.clientHeight;
      const box = (el) => {
        const r = el.getBoundingClientRect();
        return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height, visible: window.__visible(el) };
      };
      const hero = document.getElementById('hero');
      return {
        vw, vh, scrollX: window.scrollX, scrollY: window.scrollY,
        scrollWidth: de.scrollWidth, clientWidth: de.clientWidth,
        h1: [...document.querySelectorAll('h1')].map(box),
        ctas: hero ? [...hero.querySelectorAll('a[data-cta]')].map((a) => ({ cta: a.getAttribute('data-cta'), ...box(a) })) : [],
      };
    });
  } finally {
    await context.close();
  }
}

// Two boxes overlap when their interiors intersect (touching edges do not count).
export const boxesOverlap = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

test('T6 helper: box overlap rule', () => {
  const B = (left, top, right, bottom) => ({ left, top, right, bottom });
  assert.ok(boxesOverlap(B(0, 0, 10, 10), B(5, 5, 15, 15)));
  assert.ok(boxesOverlap(B(0, 0, 10, 10), B(2, 2, 3, 3)));
  assert.ok(!boxesOverlap(B(0, 0, 10, 10), B(10, 0, 20, 10)), 'touching edges');
  assert.ok(!boxesOverlap(B(0, 0, 10, 10), B(0, 12, 10, 20)));
});

const inside = (b, m) => b.width > 0 && b.height > 0 && b.left >= 0 && b.top >= 0 && b.right <= m.vw && b.bottom <= m.vh;

for (const vp of VIEWPORTS) {
  const name = `${vp.width}x${vp.height}`;
  test(`T6 [${name}] h1 and the 4 a[data-cta] boxes lie fully inside the viewport at scroll 0`, async () => {
    const m = await measure(vp);
    assert.equal(m.scrollY, 0);
    assert.equal(m.h1.length, 1, `expected one h1, got ${m.h1.length}`);
    assert.ok(inside(m.h1[0], m), `h1 box ${JSON.stringify(m.h1[0])} not inside ${m.vw}x${m.vh}`);
    assert.equal(m.ctas.length, 4, `expected 4 a[data-cta] in #hero, got ${m.ctas.length}`);
    for (const c of m.ctas) assert.ok(inside(c, m), `a[data-cta=${c.cta}] box ${JSON.stringify(c)} not inside ${m.vw}x${m.vh}`);
  });

  test(`T6 [${name}] h1 and the 4 a[data-cta] are visible (T2 rule 4) and the 4 CTA boxes do not overlap (plan v6)`, async () => {
    const m = await measure(vp);
    assert.equal(m.h1.length, 1, `expected one h1, got ${m.h1.length}`);
    assert.ok(m.h1[0].visible, 'h1 not visible');
    assert.equal(m.ctas.length, 4, `expected 4 a[data-cta] in #hero, got ${m.ctas.length}`);
    for (const c of m.ctas) assert.ok(c.visible, `a[data-cta=${c.cta}] not visible`);
    const overlaps = [];
    for (let a = 0; a < m.ctas.length; a++) {
      for (let b = a + 1; b < m.ctas.length; b++) {
        if (boxesOverlap(m.ctas[a], m.ctas[b])) overlaps.push(`${m.ctas[a].cta} overlaps ${m.ctas[b].cta}`);
      }
    }
    assert.deepEqual(overlaps, [], overlaps.join('\n'));
  });

  test(`T6 [${name}] no horizontal scroll: documentElement.scrollWidth <= clientWidth`, async () => {
    const m = await measure(vp);
    assert.ok(m.scrollWidth <= m.clientWidth, `scrollWidth ${m.scrollWidth} > clientWidth ${m.clientWidth}`);
  });
}

for (const key of ['resume', 'contact', 'harbour']) {
  for (const vp of VIEWPORTS) {
    test(`T6 [${PAGES[key].path} ${vp.width}x${vp.height}] no horizontal scroll: documentElement.scrollWidth <= clientWidth (plan v2-6)`, async () => {
      const { page, context } = await site.open({ viewport: vp, path: PAGES[key].path });
      try {
        await waitForJsReady(page).catch(() => {});
        await sleep(200);
        const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
        assert.ok(m.sw <= m.cw, `scrollWidth ${m.sw} > clientWidth ${m.cw}`);
      } finally {
        await context.close();
      }
    });
  }
}
