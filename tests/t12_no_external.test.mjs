// T12 (D7; plan v6): no external requests or references.
// (a) Chrome loads / and /404.html (plan v2-6: and /resume/, /contact/, /harbour/); every network request must go
//     to the local test server.
// (b) In every out/**/*.html: <script src>, <link href>, <img src>, <source src/srcset>, <iframe src>
//     must not start with http://, https:// or //. (<a href> is not covered here.)
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeSite, OUT, listFiles, requireOut } from './helpers/site.mjs';
import { externalRefs, isExternalRef } from './helpers/scan.mjs';

const site = makeSite();
after(() => site.close());

for (const urlPath of ['/', '/404.html', '/resume/', '/contact/', '/harbour/']) {
  test(`T12 loading ${urlPath} makes no request outside the local test server`, async () => {
    const requests = [];
    const { page, context, url } = await site.open({ path: urlPath, onPage: (p) => p.on('request', (req) => requests.push(req.url())) });
    try {
      await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
      const outside = requests.filter((u) => !u.startsWith(url + '/'));
      assert.ok(requests.length > 0, 'no requests recorded at all');
      assert.deepEqual(outside, [], 'requests outside the local server:\n' + outside.join('\n'));
    } finally {
      await context.close();
    }
  });
}

test('T12 no <script src>, <link href>, <img src>, <source src/srcset> or <iframe src> in out/**/*.html points to http://, https:// or //', () => {
  requireOut();
  const bad = [];
  for (const f of listFiles(OUT).filter((x) => x.toLowerCase().endsWith('.html'))) {
    for (const ref of externalRefs(fs.readFileSync(path.join(OUT, f), 'utf8'))) bad.push(`out/${f}: ${ref}`);
  }
  assert.deepEqual(bad, [], bad.join('\n'));
});

test('T12 helper: external reference detection on examples', () => {
  for (const u of ['http://x.com/a.js', 'https://x.com/a.js', '//cdn.x.com/a.js', 'HTTPS://X', ' https://x']) assert.ok(isExternalRef(u), u);
  for (const u of ['/_next/static/a.js', 'a.js', './a.js', '#x', 'data:image/png;base64,AA', 'mailto:a@b.c']) assert.ok(!isExternalRef(u), u);
  const html = [
    '<script src="https://www.googletagmanager.com/gtag/js"></script>',
    '<script>var x = "<img src=\'https://in-script.example\'>";</script>',
    '<link rel="stylesheet" href="//fonts.example.com/css">',
    '<img src="https://example.com/p.jpg" alt="x">',
    '<picture><source srcset="/a.webp 1x, https://example.com/b.webp 2x"></picture>',
    '<iframe src="https://example.com/embed"></iframe>',
    '<a href="https://github.com/WYJ1213">ok</a>',
    '<script src="/_next/static/chunks/a.js"></script><link href="/favicon.ico" rel="icon"><img src="/headshot_800.jpg" alt="p">',
  ].join('');
  assert.deepEqual(externalRefs(html), [
    '<script src="https://www.googletagmanager.com/gtag/js">',
    '<link href="//fonts.example.com/css">',
    '<img src="https://example.com/p.jpg">',
    '<source srcset="https://example.com/b.webp">',
    '<iframe src="https://example.com/embed">',
  ]);
});
