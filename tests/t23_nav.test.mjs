// T23 nav bar (plan v2-6 T23 row, 4.1, 4.2). Checked item by item (4.4: the nav is excluded from the page text checks).
// Every page: one nav[data-nav]; brand <a href="/"> with an inline svg[data-crest][role="img"][aria-label="YW crest"]
// and an element whose text is "Yanjie Wen"; 4 a[data-nav-link] home, resume, harbour, contact with texts Home,
// Resume, Harbour, Contact and hrefs /, /resume/, /harbour/, /contact/; aria-current="page" exactly once on the current
// page's link (none on the 404 page).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { makeSite, loadCopy, PAGES, FIVE_PAGES } from './helpers/site.mjs';

const copy = loadCopy();
const site = makeSite();
after(() => site.close());

const N = copy.nav;

function navReport() {
  const navs = [...document.querySelectorAll('nav[data-nav]')];
  const nav = navs[0];
  if (!nav) return { navs: 0 };
  const norm = window.__norm;
  const brand = [...nav.querySelectorAll('a[href="/"]')].filter((a) => !a.hasAttribute('data-nav-link'));
  const b = brand[0];
  return {
    navs: navs.length,
    brandCount: brand.length,
    crest: b ? [...b.querySelectorAll('svg[data-crest]')].map((s) => ({ role: s.getAttribute('role'), label: s.getAttribute('aria-label'), hidden: s.getAttribute('aria-hidden') })) : [],
    brandTexts: b ? [...b.querySelectorAll('*')].filter((e) => !e.closest('svg')).map((e) => norm(e.textContent)) : [],
    brandText: b ? norm([...b.childNodes].filter((n) => !(n.nodeType === 1 && n.closest && n.matches('svg'))).map((n) => n.textContent).join(' ')) : null,
    links: [...nav.querySelectorAll('a[data-nav-link]')].map((a) => ({ key: a.getAttribute('data-nav-link'), text: norm(a.textContent), href: a.getAttribute('href'), current: a.getAttribute('aria-current'), visible: window.__visible(a) })),
    currentAll: [...document.querySelectorAll('[aria-current]')].map((e) => `${window.__path(e)}=${e.getAttribute('aria-current')}`),
  };
}

for (const key of FIVE_PAGES) {
  const pg = PAGES[key];
  for (const vp of [{ width: 1280, height: 800 }, { width: 375, height: 812 }]) {
    test(`T23 [${pg.path} ${vp.width}x${vp.height}] one nav[data-nav]: brand link "/" with svg[data-crest] role=img aria-label "${N.crestLabel}" and "${N.brand}"; 4 links in order with 4.1 texts and 4.2 hrefs; aria-current="page" ${pg.nav ? `only on ${pg.nav}` : 'nowhere'}`, async () => {
      const { page, context } = await site.open({ path: pg.path, viewport: vp });
      try {
        const r = await page.evaluate(navReport);
        assert.equal(r.navs, 1, `nav[data-nav] count ${r.navs}`);
        assert.equal(r.brandCount, 1, 'brand a[href="/"] (without data-nav-link) count');
        assert.deepEqual(r.crest, [{ role: 'img', label: N.crestLabel, hidden: null }], 'svg[data-crest] in the brand link');
        assert.ok(r.brandText === N.brand || r.brandTexts.includes(N.brand), `brand text: ${JSON.stringify(r.brandText)} / ${JSON.stringify(r.brandTexts)}`);
        assert.deepEqual(r.links.map((l) => [l.key, l.text, l.href]), N.links.map((l) => [l.key, l.text, l.href]));
        const cur = r.links.filter((l) => l.current === 'page').map((l) => l.key);
        assert.deepEqual(cur, pg.nav ? [pg.nav] : [], 'links with aria-current="page"');
        assert.equal(r.currentAll.length, pg.nav ? 1 : 0, `elements with aria-current on the page: ${r.currentAll.join(', ')}`);
      } finally {
        await context.close();
      }
    });
  }
}
