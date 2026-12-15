// T16 reduced motion and JavaScript off (plan v2-6 T16 row; D12, D14, D15).
// (1) reducedMotion 'reduce': on every page (the four pages and the 404 page), after data-js-ready:
//     no running animation in document.getAnimations(); canvas[data-radar] data-state "static" with at least one
//     non-transparent pixel; no svg[data-viola]; on /contact/ all 5 [data-morse-letter] have data-state "done".
// (2) JavaScript disabled: every expected text of the four pages is visible (T2 rule 4); the console card and the
//     nav links are present, visible and lead to the right page.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { makeSite, loadCopy, PAGES, FIVE_PAGES, waitForJsReady, sleep } from './helpers/site.mjs';
import { rootTextReport, textProblems } from './helpers/text.mjs';
import { RESUME_LINES, CONTACT_LINES, HARBOUR_LINES, HOME_LINES } from './helpers/expected.mjs';

const copy = loadCopy();
const site = makeSite();
after(() => site.close());

for (const key of FIVE_PAGES) {
  test(`T16 (1) [${PAGES[key].path} reduce] after data-js-ready: 0 running animations, radar data-state "static" with non-transparent pixels, no svg[data-viola]${key === 'contact' ? ', all 5 [data-morse-letter] done' : ''}`, async () => {
    const { page, context } = await site.open({ path: PAGES[key].path, contextOptions: { reducedMotion: 'reduce' } });
    try {
      await waitForJsReady(page);
      await sleep(300);
      const r = await page.evaluate(async () => {
        const running = document.getAnimations().filter((a) => a.playState === 'running').map((a) => {
          const t = a.effect && a.effect.target;
          return `${a.animationName || a.constructor.name} on ${t ? window.__path(t) : '?'}`;
        });
        const radar = await window.__radar({ opaque: true });
        return {
          running,
          radar,
          violas: document.querySelectorAll('svg[data-viola]').length,
          letters: [...document.querySelectorAll('[data-morse-letter]')].map((l) => l.getAttribute('data-state')),
        };
      });
      const p = [];
      if (r.running.length) p.push(`running animations: ${r.running.join('; ')}`);
      if (r.radar.count !== 1) p.push(`canvas[data-radar] count ${r.radar.count}`);
      else {
        if (r.radar.state !== 'static') p.push(`canvas[data-radar] data-state ${JSON.stringify(r.radar.state)}, expected "static"`);
        if (!r.radar.opaque) p.push('canvas[data-radar] has no non-transparent pixel (no static frame drawn)');
      }
      if (r.violas !== 0) p.push(`svg[data-viola] count ${r.violas}`);
      if (key === 'contact' && JSON.stringify(r.letters) !== JSON.stringify(['done', 'done', 'done', 'done', 'done'])) p.push(`[data-morse-letter] data-state ${JSON.stringify(r.letters)}`);
      assert.deepEqual(p, [], p.join('\n'));
    } finally {
      await context.close();
    }
  });
}

// (2) JavaScript disabled. Home: all T2 lines (with the v2-6 additions); other pages: the T14, T15, T24 lines.
const NO_JS = {
  home: { root: 'main#home-page', lines: HOME_LINES },
  resume: { root: 'main#resume-page', lines: RESUME_LINES },
  contact: { root: 'main#contact-page', lines: CONTACT_LINES },
  harbour: { root: 'main#harbour-page', lines: HARBOUR_LINES },
};
const VIEWPORTS = [{ width: 1280, height: 800 }, { width: 375, height: 812 }];

for (const key of Object.keys(NO_JS)) {
  for (const vp of VIEWPORTS) {
    test(`T16 (2) [${PAGES[key].path} ${vp.width}x${vp.height} JavaScript off] every expected text is present in order and visible (T2 rule 4)`, async () => {
      const { page, context } = await site.open({ path: PAGES[key].path, viewport: vp, javaScriptEnabled: false });
      try {
        // Home: the footer may sit outside <main>; search the whole body, in document order.
        const root = key === 'home' ? 'body' : NO_JS[key].root;
        const r = await page.evaluate(rootTextReport, { root, lines: NO_JS[key].lines, decorations: [] });
        const p = textProblems(r, `${PAGES[key].path} (no JS)`).filter((x) => !x.includes('extra visible text'));
        if (key === 'home') {
          const main = await page.evaluate(() => !!document.querySelector('main#home-page'));
          if (!main) p.unshift('main#home-page not found');
        }
        assert.deepEqual(p, [], p.join('\n'));
      } finally {
        await context.close();
      }
    });
  }
}

test('T16 (2) [JavaScript off] the console card a[data-console] on / is visible and opens /harbour/ (main#harbour-page)', async () => {
  const { page, context } = await site.open({ javaScriptEnabled: false });
  try {
    const c = await page.evaluate(() => [...document.querySelectorAll('a[data-console]')].map((a) => ({ href: a.getAttribute('href'), visible: window.__visible(a) })));
    assert.deepEqual(c, [{ href: '/harbour/', visible: true }]);
    await Promise.all([page.waitForURL('**/harbour/', { timeout: 10000 }), page.click('a[data-console]')]);
    assert.equal(await page.evaluate(() => (document.querySelector('main') || {}).id), 'harbour-page');
  } finally {
    await context.close();
  }
});

for (const vp of VIEWPORTS) {
  test(`T16 (2) [${vp.width}x${vp.height} JavaScript off] the 4 nav links are visible with their hrefs; clicking Contact then Home loads those pages`, async () => {
    const { page, context } = await site.open({ javaScriptEnabled: false, viewport: vp });
    try {
      const links = await page.evaluate(() => [...document.querySelectorAll('nav[data-nav] a[data-nav-link]')].map((a) => ({ key: a.getAttribute('data-nav-link'), href: a.getAttribute('href'), visible: window.__visible(a) })));
      assert.deepEqual(links, copy.nav.links.map((l) => ({ key: l.key, href: l.href, visible: true })));
      await Promise.all([page.waitForURL('**/contact/', { timeout: 10000 }), page.click('nav[data-nav] a[data-nav-link="contact"]')]);
      assert.equal(await page.evaluate(() => (document.querySelector('main') || {}).id), 'contact-page');
      await Promise.all([page.waitForURL((u) => new URL(u).pathname === '/', { timeout: 10000 }), page.click('nav[data-nav] a[data-nav-link="home"]')]);
      assert.equal(await page.evaluate(() => (document.querySelector('main') || {}).id), 'home-page');
    } finally {
      await context.close();
    }
  });
}
