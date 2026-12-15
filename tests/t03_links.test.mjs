// T3 (A3): links and buttons. Plan v6 section 4.2 "links" and the "T3 button table".
// Plan v2-6 T3 row: resume -> /resume/, email -> /contact/ (no target on either); footer e-mail link -> /contact/;
// nav links (4.2); console card href /harbour/; external-link rule and internal 200 check on all pages.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeSite, OUT, listFiles, requireOut, httpStatus, loadCopy, PAGES } from './helpers/site.mjs';
import { decodeEntities } from './helpers/scan.mjs';

const site = makeSite();
after(() => site.close());

const copy = loadCopy();
// Plan "T3 button table", hrefs of resume and email changed by plan v2-6 (T3 row, H8).
const CTA_TABLE = [
  { cta: 'resume', text: 'Resume', href: '/resume/' }, // R19, user-approved 2026-12-15 09:06 (was 'Resume (PDF)')
  { cta: 'linkedin', text: 'LinkedIn', href: 'https://linkedin.com/in/yanjie-wen-0003b0353' },
  { cta: 'github', text: 'GitHub', href: 'https://github.com/WYJ1213' },
  { cta: 'email', text: 'Email', href: '/contact/' },
];
const LINKEDIN = CTA_TABLE[1].href;
const GITHUB = CTA_TABLE[2].href;
const CONTACT = '/contact/';
const WASTE_CODE = 'https://github.com/WYJ1213/APS360_2024_Winter_Project';

let rendered;
function renderedReport() {
  rendered ??= (async () => {
    const { page, context } = await site.open({ viewport: { width: 1280, height: 800 } });
    try {
      return await page.evaluate(() => {
        const norm = window.__norm;
        const hero = document.getElementById('hero');
        const ctas = hero
          ? [...hero.querySelectorAll('a[data-cta]')].map((a) => ({
              cta: a.getAttribute('data-cta'),
              text: norm(a.textContent),
              href: a.getAttribute('href'),
              target: a.getAttribute('target'),
              visible: window.__visible(a),
            }))
          : null;
        const linksIn = (sel) => {
          const root = document.querySelector(sel);
          return root ? [...root.querySelectorAll('a')].map((a) => ({ text: norm(a.textContent), href: a.getAttribute('href') })) : null;
        };
        return {
          ctas,
          waste: linksIn('article[data-project="waste-classification"]'),
          footer: linksIn('#contact'),
          consoles: [...document.querySelectorAll('a[data-console]')].map((a) => ({ href: a.getAttribute('href'), target: a.getAttribute('target') })),
        };
      });
    } finally {
      await context.close();
    }
  })();
  return rendered;
}

async function externalLinkProblems(javaScriptEnabled, urlPath = '/') {
  const { page, context } = await site.open({ javaScriptEnabled, path: urlPath });
  try {
    return await page.evaluate(() =>
      [...document.querySelectorAll('a[href], area[href]')]
        .filter((a) => /^https?:/i.test(a.getAttribute('href').trim()))
        .map((a) => ({
          href: a.getAttribute('href'),
          target: a.getAttribute('target'),
          rel: (a.getAttribute('rel') || '').toLowerCase().split(/\s+/).filter(Boolean),
        }))
        .filter((a) => a.target !== '_blank' || !a.rel.includes('noopener')),
    );
  } finally {
    await context.close();
  }
}

test('T3 #hero has exactly 4 a[data-cta], in table order, with exact text and href, visible with non-zero box', async () => {
  const { ctas } = await renderedReport();
  assert.notEqual(ctas, null, '#hero not found');
  assert.equal(ctas.length, 4, `expected 4 a[data-cta] in #hero, got ${ctas.length}`);
  CTA_TABLE.forEach((row, i) => {
    assert.equal(ctas[i].cta, row.cta, `button ${i + 1} data-cta`);
    assert.equal(ctas[i].text, row.text, `button ${i + 1} (${row.cta}) text`);
    assert.equal(ctas[i].href, row.href, `button ${i + 1} (${row.cta}) href`);
    assert.ok(ctas[i].visible, `button ${i + 1} (${row.cta}) not visible or zero-size`);
  });
});

test('T3 a[data-cta="resume"] and a[data-cta="email"] have no target attribute (plan v2-6 T3)', async () => {
  const { ctas } = await renderedReport();
  assert.notEqual(ctas, null, '#hero not found');
  for (const id of ['resume', 'email']) {
    const a = ctas.filter((c) => c.cta === id);
    assert.equal(a.length, 1, `a[data-cta="${id}"] count`);
    assert.equal(a[0].target, null, `a[data-cta="${id}"] has target=${JSON.stringify(a[0].target)}`);
  }
});

test('T3 the home page has exactly one a[data-console] with href "/harbour/" and no target (plan v2-6 T3)', async () => {
  const { consoles } = await renderedReport();
  assert.deepEqual(consoles, [{ href: '/harbour/', target: null }]);
});

test('T3 waste-classification card: "Code on GitHub" links to the APS360 repository', async () => {
  const { waste } = await renderedReport();
  assert.notEqual(waste, null, 'article[data-project="waste-classification"] not found');
  const a = waste.filter((l) => l.text === 'Code on GitHub');
  assert.equal(a.length, 1, `expected one link with text "Code on GitHub", got ${a.length}`);
  assert.equal(a[0].href, WASTE_CODE);
});

test('T3 footer: e-mail text links to /contact/ (plan v2-6), LinkedIn and GitHub link to the plan addresses', async () => {
  const { footer } = await renderedReport();
  assert.notEqual(footer, null, '#contact not found');
  const expect = [
    { text: 'wenyanjie1213@gmail.com', href: CONTACT },
    { text: 'LinkedIn', href: LINKEDIN },
    { text: 'GitHub', href: GITHUB },
  ];
  for (const e of expect) {
    const hits = footer.filter((l) => l.text === e.text);
    assert.equal(hits.length, 1, `expected one footer link with text ${JSON.stringify(e.text)}, got ${hits.length}`);
    assert.equal(hits[0].href, e.href, `footer link ${JSON.stringify(e.text)} href`);
  }
});

for (const [mode, js] of [['rendered', true], ['static', false]]) {
  test(`T3 [${mode}] every external (http/https) link has target="_blank" and rel containing noopener`, async () => {
    const bad = await externalLinkProblems(js);
    assert.deepEqual(bad, [], 'external links missing target/rel');
  });
  for (const key of ['resume', 'contact', 'harbour', 'notFound']) {
    test(`T3 [${mode}] ${PAGES[key].path}: every external (http/https) link has target="_blank" and rel containing noopener (plan v2-6)`, async () => {
      const bad = await externalLinkProblems(js, PAGES[key].path);
      assert.deepEqual(bad, [], 'external links missing target/rel');
    });
  }
}

// Plan v2-6 4.2 / T3: the nav on every page (and the 404 page) has 4 a[data-nav-link] with these hrefs.
for (const key of ['home', 'resume', 'contact', 'harbour', 'notFound']) {
  test(`T3 ${PAGES[key].path}: nav[data-nav] a[data-nav-link] hrefs are home "/", resume "/resume/", harbour "/harbour/", contact "/contact/" (plan v2-6)`, async () => {
    const { page, context } = await site.open({ path: PAGES[key].path });
    try {
      const links = await page.evaluate(() => [...document.querySelectorAll('nav[data-nav] a[data-nav-link]')].map((a) => [a.getAttribute('data-nav-link'), a.getAttribute('href')]));
      assert.deepEqual(links, copy.nav.links.map((l) => [l.key, l.href]));
    } finally {
      await context.close();
    }
  });
}

test('T3 every href/src starting with "/" in out/**/*.html returns 200 from the local server', async () => {
  requireOut();
  const { server } = await site.get();
  const refs = new Map();
  for (const rel of listFiles(OUT).filter((f) => f.toLowerCase().endsWith('.html'))) {
    const html = fs.readFileSync(path.join(OUT, rel), 'utf8');
    for (const m of html.matchAll(/\s(?:href|src)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) {
      const v = decodeEntities((m[1] ?? m[2]).trim());
      if (v.startsWith('/') && !v.startsWith('//')) {
        if (!refs.has(v)) refs.set(v, rel);
      }
    }
  }
  assert.ok(refs.size > 0, 'no site-internal href/src found in out/**/*.html');
  // Plan v2-6 T3: the check covers the four pages and the 404 page.
  const files = new Set(listFiles(OUT).filter((f) => f.toLowerCase().endsWith('.html')));
  for (const key of ['home', 'resume', 'contact', 'harbour', 'notFound']) assert.ok(files.has(PAGES[key].file), `out/${PAGES[key].file} missing (plan v2-6 4.2)`);
  for (const p of ['/', '/resume/', '/contact/', '/harbour/']) assert.ok(refs.has(p), `no link to ${p} found in out/**/*.html`);

  const bad = [];
  for (const [ref, from] of refs) {
    const status = await httpStatus(server.url + ref);
    if (status !== 200) bad.push(`${status} ${ref} (from out/${from})`);
  }
  assert.deepEqual(bad, [], 'internal links not 200:\n' + bad.join('\n'));
});
