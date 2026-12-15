// T5 (A5): page metadata, parsed from out/index.html (Chrome with JavaScript disabled, so the static file is what is checked).
// Plan v2-6 T5: the three new pages have the 4.1 <title>, lang="en" and the home page description.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { makeSite, loadCopy, PAGES } from './helpers/site.mjs';

const copy = loadCopy();
const site = makeSite();
after(() => site.close());

const cache = new Map();
function meta(urlPath = '/') {
  if (!cache.has(urlPath)) cache.set(urlPath, (async () => {
    const { page, context } = await site.open({ javaScriptEnabled: false, path: urlPath });
    try {
      return await page.evaluate(() => ({
        titles: [...document.querySelectorAll('title')].map((t) => t.textContent),
        descriptions: [...document.querySelectorAll('meta[name="description"]')].map((m) => m.getAttribute('content')),
        lang: document.documentElement.getAttribute('lang'),
      }));
    } finally {
      await context.close();
    }
  })());
  return cache.get(urlPath);
}

test(`T5 <title> is exactly ${JSON.stringify(copy.meta.title)}`, async () => {
  const m = await meta();
  assert.deepEqual(m.titles, [copy.meta.title]);
});

test('T5 meta[name=description] content equals the copy section 0 text', async () => {
  const m = await meta();
  assert.deepEqual(m.descriptions, [copy.meta.description]);
});

test('T5 <html lang="en">', async () => {
  const m = await meta();
  assert.equal(m.lang, 'en');
});

for (const [key, title] of [['resume', copy.resumePage.title], ['contact', copy.contactPage.title], ['harbour', copy.harbourPage.title]]) {
  const urlPath = PAGES[key].path;
  test(`T5 ${urlPath} <title> is exactly ${JSON.stringify(title)} (plan v2-6)`, async () => {
    const m = await meta(urlPath);
    assert.deepEqual(m.titles, [title]);
  });

  test(`T5 ${urlPath} meta[name=description] equals the home page description (plan v2-6)`, async () => {
    const m = await meta(urlPath);
    assert.deepEqual(m.descriptions, [copy.meta.description]);
  });

  test(`T5 ${urlPath} <html lang="en"> (plan v2-6)`, async () => {
    const m = await meta(urlPath);
    assert.equal(m.lang, 'en');
  });
}
