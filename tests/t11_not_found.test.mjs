// T11 (A7, A9; plan v6): the 404 page out/404.html, opened in Chrome as /404.html.
// Contrast of this page is checked in t07. Plan v2-6 T11: the visible text is still only the two v1 lines, nav text
// excepted (the nav is hidden with an injected style before body.innerText is read); the nav has no aria-current;
// plan 4.2: <main id="not-found-page"> and button[data-chibi="captain"][data-base="binoculars"] below the text.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { makeSite, loadCopy, normalize } from './helpers/site.mjs';

const copy = loadCopy();
const site = makeSite();
after(() => site.close());

const VIEWPORTS = [{ width: 1280, height: 800 }, { width: 375, height: 812 }];

const cache = new Map();
function report(vp) {
  const key = `${vp.width}x${vp.height}`;
  if (!cache.has(key)) {
    cache.set(key, (async () => {
      const { page, context } = await site.open({ viewport: vp, path: '/404.html' });
      try {
        return await page.evaluate(() => ({
          innerText: (() => {
            const st = document.createElement('style');
            st.textContent = 'nav[data-nav]{display:none !important}';
            document.head.appendChild(st);
            const t = document.body.innerText;
            st.remove();
            return t;
          })(),
          mains: [...document.querySelectorAll('main')].map((m) => m.id),
          navs: document.querySelectorAll('nav[data-nav]').length,
          ariaCurrent: [...document.querySelectorAll('[aria-current]')].map((e) => window.__path(e)),
          captain: [...document.querySelectorAll('button[data-chibi="captain"]')].map((b) => ({
            base: b.getAttribute('data-base'),
            afterLink: (() => { const a = document.querySelector('a[data-home]'); return !!(a && (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)); })(),
          })),
          h1: [...document.querySelectorAll('h1')].map((h) => window.__norm(h.textContent)),
          home: [...document.querySelectorAll('a[data-home]')].map((a) => ({
            href: a.getAttribute('href'),
            text: window.__norm(a.textContent),
            target: a.getAttribute('target'),
          })),
          lang: document.documentElement.getAttribute('lang'),
        }));
      } finally {
        await context.close();
      }
    })());
  }
  return cache.get(key);
}

for (const vp of VIEWPORTS) {
  const tag = `[${vp.width}x${vp.height}]`;
  test(`T11 ${tag} /404.html visible text outside nav[data-nav], line by line, is exactly "${copy.notFound.heading}" then "${copy.notFound.link}" (plan v2-6)`, async () => {
    const r = await report(vp);
    const lines = r.innerText.split('\n').map(normalize).filter(Boolean);
    assert.deepEqual(lines, [copy.notFound.heading, copy.notFound.link]);
  });
}

test(`T11 /404.html has exactly one <h1>, text "${copy.notFound.heading}"`, async () => {
  const r = await report(VIEWPORTS[0]);
  assert.deepEqual(r.h1, [copy.notFound.heading]);
});

test(`T11 /404.html has exactly one a[data-home], href="/", text "${copy.notFound.link}", no target`, async () => {
  const r = await report(VIEWPORTS[0]);
  assert.equal(r.home.length, 1, `a[data-home] count ${r.home.length}`);
  assert.equal(r.home[0].href, '/');
  assert.equal(r.home[0].text, copy.notFound.link);
  assert.equal(r.home[0].target, null, `a[data-home] has target=${JSON.stringify(r.home[0].target)}`);
});

test('T11 /404.html has <html lang="en">', async () => {
  const r = await report(VIEWPORTS[0]);
  assert.equal(r.lang, 'en');
});

test('T11 (plan v2-6 4.2) /404.html has one <main id="not-found-page">, one nav[data-nav] and no aria-current anywhere', async () => {
  const r = await report(VIEWPORTS[0]);
  assert.deepEqual(r.mains, ['not-found-page']);
  assert.equal(r.navs, 1, 'nav[data-nav] count');
  assert.deepEqual(r.ariaCurrent, [], 'elements with aria-current on the 404 page');
});

test('T11 (plan v2-6 4.2, D13) /404.html has one button[data-chibi="captain"] with data-base="binoculars" after the text', async () => {
  const r = await report(VIEWPORTS[0]);
  assert.equal(r.captain.length, 1, 'button[data-chibi="captain"] count');
  assert.equal(r.captain[0].base, 'binoculars');
  assert.ok(r.captain[0].afterLink, 'the captain button must come after a[data-home] in document order');
});
