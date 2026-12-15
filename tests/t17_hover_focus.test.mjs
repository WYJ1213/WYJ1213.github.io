// T17 hover and focus on the project cards (plan v2-6 T17 row; D10). Viewport 1280x800, a new page per scenario.
// Preparation (every scenario): wait for data-js-ready, scrollIntoView({block: 'center'}) the target card, wait
// 500 ms, move the mouse to (0, 0), assert the card matches neither :hover nor :focus-within, record the baseline
// box top and computed box-shadow.
// Positions are compared in document coordinates (box top + scrollY): Tab may scroll the page on its way to the
// link, and the plan's "top changes by -4px" is the card's own translateY (TEST_RECORD I27).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { makeSite, loadCopy, waitForJsReady, sleep } from './helpers/site.mjs';

const copy = loadCopy();
const site = makeSite();
after(() => site.close());

const SLUGS = [...copy.projects, ...copy.moreProjects].map((p) => p.slug);
const LINK_CARD = 'waste-classification';
const LINK_TEXT = 'Code on GitHub';

async function prepare(page, slug) {
  await waitForJsReady(page);
  const ok = await page.evaluate((s) => {
    const a = document.querySelector(`article[data-project="${s}"]`);
    if (!a) return false;
    a.scrollIntoView({ block: 'center' });
    return true;
  }, slug);
  assert.ok(ok, `article[data-project="${slug}"] not found`);
  await sleep(500);
  await page.mouse.move(0, 0);
  await sleep(50);
  const base = await state(page, slug);
  assert.ok(!base.hover, 'card matches :hover after moving the mouse to (0, 0)');
  assert.ok(!base.focusWithin, 'card matches :focus-within before the scenario');
  return base;
}

function state(page, slug) {
  return page.evaluate((s) => {
    const a = document.querySelector(`article[data-project="${s}"]`);
    const r = a.getBoundingClientRect();
    const link = [...a.querySelectorAll('a')].find((x) => window.__norm(x.textContent) === 'Code on GitHub');
    const ls = link ? getComputedStyle(link) : null;
    return {
      docTop: r.top + window.scrollY,
      cx: r.left + r.width / 2,
      cy: r.top + r.height / 2,
      shadow: getComputedStyle(a).boxShadow,
      hover: a.matches(':hover'),
      focusWithin: a.matches(':focus-within'),
      linkFocused: !!link && document.activeElement === link,
      linkOutline: ls ? ls.outlineStyle : null,
      linkShadow: ls ? ls.boxShadow : null,
    };
  }, slug);
}

// Poll for up to 1 s until cond(sample) holds; returns the last sample and whether it held.
async function within1s(page, slug, cond) {
  const t0 = Date.now();
  let s;
  do {
    s = await state(page, slug);
    if (cond(s)) return { ok: true, s };
    await sleep(25);
  } while (Date.now() - t0 < 1000);
  return { ok: false, s };
}

// Sample for 1 s; returns the largest |docTop - base| seen.
async function maxShift(page, slug, base) {
  const t0 = Date.now();
  let worst = 0;
  let last;
  do {
    last = await state(page, slug);
    worst = Math.max(worst, Math.abs(last.docTop - base.docTop));
    await sleep(25);
  } while (Date.now() - t0 < 1000);
  return { worst, last };
}

async function tabTo(page) {
  for (let i = 0; i < 300; i++) {
    await page.keyboard.press('Tab');
    const hit = await page.evaluate((txt) => {
      const a = document.activeElement;
      return !!(a && a.tagName === 'A' && window.__norm(a.textContent) === txt && a.closest('article[data-project="waste-classification"]'));
    }, LINK_TEXT);
    if (hit) return true;
  }
  return false;
}

for (const reduce of [false, true]) {
  const ctx = reduce ? { reducedMotion: 'reduce' } : {};
  const mode = reduce ? 'reduce' : 'no-preference';
  for (const slug of reduce ? [LINK_CARD] : SLUGS) {
    test(`T17 (${reduce ? '3' : '1'}) hover [${mode}] article[data-project="${slug}"]: ${reduce ? 'no movement (0 +/- 0.5 px) for 1 s' : 'within 1 s the top moves by -4 +/- 0.5 px and box-shadow changes'}`, async () => {
      const { page, context } = await site.open({ contextOptions: ctx });
      try {
        const base = await prepare(page, slug);
        await page.mouse.move(base.cx, base.cy);
        if (!reduce) {
          const { ok, s } = await within1s(page, slug, (x) => Math.abs(x.docTop - base.docTop + 4) <= 0.5 && x.shadow !== base.shadow);
          assert.ok(ok, `after 1 s: shift ${(s.docTop - base.docTop).toFixed(2)} px (want -4 +/- 0.5), box-shadow ${s.shadow === base.shadow ? 'unchanged' : 'changed'}, :hover ${s.hover}`);
        } else {
          const { worst, last } = await maxShift(page, slug, base);
          assert.ok(last.hover, 'card does not match :hover with the mouse at its centre');
          assert.ok(worst <= 0.5, `card moved by up to ${worst.toFixed(2)} px under reduced motion`);
        }
      } finally {
        await context.close();
      }
    });
  }

  test(`T17 (${reduce ? '3' : '2'}) keyboard [${mode}] Tab to "${LINK_TEXT}" in ${LINK_CARD}: link focused, card :focus-within and not :hover, ${reduce ? 'no movement' : 'shift -4 px and box-shadow change within 1 s'}, visible focus style on the link`, async () => {
    const { page, context } = await site.open({ contextOptions: ctx });
    try {
      const base = await prepare(page, LINK_CARD);
      const reached = await tabTo(page);
      assert.ok(reached, `Tab never focused the "${LINK_TEXT}" link in 300 presses`);
      const now = await state(page, LINK_CARD);
      assert.ok(now.linkFocused, 'document.activeElement is not the link');
      assert.ok(now.focusWithin, 'card does not match :focus-within');
      assert.ok(!now.hover, 'card matches :hover although the mouse is at (0, 0)');
      if (!reduce) {
        const { ok, s } = await within1s(page, LINK_CARD, (x) => Math.abs(x.docTop - base.docTop + 4) <= 0.5 && x.shadow !== base.shadow);
        assert.ok(ok, `after 1 s: shift ${(s.docTop - base.docTop).toFixed(2)} px (want -4 +/- 0.5), box-shadow ${s.shadow === base.shadow ? 'unchanged' : 'changed'}`);
      } else {
        const { worst } = await maxShift(page, LINK_CARD, base);
        assert.ok(worst <= 0.5, `card moved by up to ${worst.toFixed(2)} px under reduced motion`);
      }
      const after1 = await state(page, LINK_CARD);
      assert.ok(after1.linkOutline !== 'none' || after1.linkShadow !== base.linkShadow,
        `no visible focus style: outline-style ${after1.linkOutline}, box-shadow unchanged (${after1.linkShadow})`);
    } finally {
      await context.close();
    }
  });
}

test('T17 display-only cards: the 5 article[data-project] and their non-link descendants have no tabindex attribute', async () => {
  const { page, context } = await site.open({});
  try {
    const bad = await page.evaluate(() => {
      const arts = [...document.querySelectorAll('article[data-project]')];
      const out = arts.length === 5 ? [] : [`article[data-project] count ${arts.length}`];
      for (const a of arts) for (const el of [a, ...a.querySelectorAll('*')]) if (el.tagName !== 'A' && el.hasAttribute('tabindex')) out.push(`${window.__path(el)} tabindex=${el.getAttribute('tabindex')}`);
      return out;
    });
    assert.deepEqual(bad, [], bad.join('\n'));
  } finally {
    await context.close();
  }
});

// Review row R6 (plan v2-6): the console card keeps a visible keyboard focus outline.
test('T17 (R6) [/ 1280x800] keyboard focus on the console card a[data-console] (reached with Tab): computed outline-style is not "none" and it matches :focus-visible', async () => {
  const { page, context } = await site.open({});
  try {
    await waitForJsReady(page, 5000).catch(() => {});
    assert.equal(await page.evaluate(() => document.querySelectorAll('a[data-console]').length), 1, 'a[data-console] count');
    let reached = false;
    for (let k = 0; k < 300 && !reached; k++) {
      await page.keyboard.press('Tab');
      reached = await page.evaluate(() => document.activeElement && document.activeElement.matches('a[data-console]'));
    }
    assert.ok(reached, 'Tab never focused a[data-console] in 300 presses');
    const s = await page.evaluate(() => { const a = document.activeElement; const cs = getComputedStyle(a); return { fv: a.matches(':focus-visible'), style: cs.outlineStyle, width: cs.outlineWidth }; });
    assert.ok(s.fv, 'a[data-console] does not match :focus-visible after Tab');
    assert.notEqual(s.style, 'none', `outline-style ${s.style} (width ${s.width})`);
  } finally {
    await context.close();
  }
});
