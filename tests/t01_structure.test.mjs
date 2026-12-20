// T1 (A1): sections and project order. Plan v6 sections 4.2 and 4.3 (v6: sections must not be nested).
// Plan v2-6: new pages (T1 row), main ids, #off-duty, and the section 4.2 home structure (end of file).
// Checked twice: on the static HTML of out/index.html (JavaScript disabled) and on the rendered DOM.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { makeSite, loadCopy, PAGES, waitForJsReady, sleep } from './helpers/site.mjs';

const copy = loadCopy();
const site = makeSite();
after(() => site.close());

const SECTIONS = [
  { id: 'hero', tag: 'section' },
  { id: 'projects', tag: 'section', title: copy.sectionTitles.projects },
  { id: 'more-projects', tag: 'section', title: copy.sectionTitles.moreProjects },
  { id: 'experience', tag: 'section', title: copy.sectionTitles.experience },
  { id: 'education', tag: 'section', title: copy.sectionTitles.education },
  { id: 'skills', tag: 'section', title: copy.sectionTitles.skills },
  { id: 'contact', tag: 'footer' },
];
const FEATURED = ['portfolio-assistant', 'appointment-scheduling', 'forecasting-patient-volumes'];
const MORE = ['sunnybrook-simulation', 'waste-classification'];

const reports = {};
async function report(mode) {
  if (!reports[mode]) {
    reports[mode] = (async () => {
      const { page, context } = await site.open({ javaScriptEnabled: mode === 'rendered' });
      try {
        return await page.evaluate((sections) => {
          const els = sections.map((s) => document.querySelectorAll(`[id="${s.id}"]`));
          const found = sections.map((s, i) => ({
            id: s.id,
            count: els[i].length,
            tag: els[i][0] ? els[i][0].tagName.toLowerCase() : null,
            h2: els[i][0] ? [...els[i][0].querySelectorAll('h2')].map((h) => window.__norm(h.textContent)) : null,
          }));
          const present = sections.map((s, i) => els[i][0]).filter(Boolean);
          let inOrder = true;
          const nested = [];
          for (let k = 1; k < present.length; k++) {
            const pos = present[k - 1].compareDocumentPosition(present[k]);
            if (!(pos & Node.DOCUMENT_POSITION_FOLLOWING)) inOrder = false;
            if (pos & Node.DOCUMENT_POSITION_CONTAINED_BY) nested.push(`#${present[k].id} is inside #${present[k - 1].id}`);
          }
          // any pair, not only adjacent ones, for a clearer message
          for (const a of present) for (const b of present) if (a !== b && a.contains(b) && !nested.includes(`#${b.id} is inside #${a.id}`)) nested.push(`#${b.id} is inside #${a.id}`);
          const slugs = (sel) => {
            const root = document.querySelector(sel);
            return root ? [...root.querySelectorAll('article[data-project]')].map((a) => a.getAttribute('data-project')) : null;
          };
          return {
            found,
            inOrder,
            nested,
            h1: [...document.querySelectorAll('h1')].map((h) => window.__norm(h.textContent)),
            projects: slugs('#projects'),
            more: slugs('#more-projects'),
            allArticles: [...document.querySelectorAll('article[data-project]')].map((a) => ({
              slug: a.getAttribute('data-project'),
              inProjects: !!a.closest('#projects'),
              inMore: !!a.closest('#more-projects'),
            })),
          };
        }, SECTIONS);
      } finally {
        await context.close();
      }
    })();
  }
  return reports[mode];
}

for (const mode of ['static', 'rendered']) {
  test(`T1 [${mode}] the 7 sections exist once each, with the right element type, in DOM order`, async () => {
    const r = await report(mode);
    for (const [i, s] of SECTIONS.entries()) {
      const f = r.found[i];
      assert.equal(f.count, 1, `expected exactly one element with id="${s.id}", found ${f.count}`);
      assert.equal(f.tag, s.tag, `#${s.id} must be a <${s.tag}>, got <${f.tag}>`);
    }
    assert.ok(r.inOrder, `sections not in order ${SECTIONS.map((s) => '#' + s.id).join(', ')}`);
  });

  test(`T1 [${mode}] the 7 sections are not nested in each other (plan v6)`, async () => {
    const r = await report(mode);
    for (const [i, s] of SECTIONS.entries()) assert.equal(r.found[i].count, 1, `#${s.id} missing or duplicated`);
    assert.deepEqual(r.nested, [], r.nested.join('\n'));
  });

  test(`T1 [${mode}] each section except hero has exactly one <h2> with the plan's section title`, async () => {
    const r = await report(mode);
    for (const [i, s] of SECTIONS.entries()) {
      if (!s.title) continue;
      assert.notEqual(r.found[i].h2, null, `#${s.id} missing`);
      assert.deepEqual(r.found[i].h2, [s.title], `#${s.id} <h2> texts`);
    }
  });

  test(`T1 [${mode}] exactly one <h1> on the page, text "${copy.hero.lines[0]}"`, async () => {
    const r = await report(mode);
    assert.deepEqual(r.h1, [copy.hero.lines[0]]);
  });

  test(`T1 [${mode}] #projects article[data-project] slugs in DOM order`, async () => {
    const r = await report(mode);
    assert.notEqual(r.projects, null, '#projects missing');
    assert.deepEqual(r.projects, FEATURED);
  });

  test(`T1 [${mode}] #more-projects article[data-project] slugs in DOM order`, async () => {
    const r = await report(mode);
    assert.notEqual(r.more, null, '#more-projects missing');
    assert.deepEqual(r.more, MORE);
  });

  test(`T1 [${mode}] no article[data-project] elsewhere and no duplicate slugs`, async () => {
    const r = await report(mode);
    const stray = r.allArticles.filter((a) => !(FEATURED.includes(a.slug) && a.inProjects && !a.inMore) && !(MORE.includes(a.slug) && a.inMore));
    assert.deepEqual(stray, [], 'article[data-project] outside its section');
    const slugs = r.allArticles.map((a) => a.slug);
    assert.equal(new Set(slugs).size, slugs.length, `duplicate slugs: ${slugs.join(', ')}`);
    assert.equal(slugs.length, FEATURED.length + MORE.length, `total article[data-project] count`);
  });
}

// ---------- plan v2-6: T1 row (new pages), section 4.2 (home page structure) ----------

const NEW_PAGES = [
  { key: 'resume', heading: copy.resumePage.heading },
  { key: 'contact', heading: copy.contactPage.heading },
  { key: 'harbour', heading: copy.harbourPage.heading },
];

for (const mode of ['static', 'rendered']) {
  for (const p of NEW_PAGES) {
    const { path: urlPath, main } = PAGES[p.key];
    test(`T1 [${mode}] ${urlPath} (out/${PAGES[p.key].file}) has exactly one <h1> "${p.heading}" and one <main id="${main}"> (plan v2-6 T1)`, async () => {
      const { page, context } = await site.open({ path: urlPath, javaScriptEnabled: mode === 'rendered' });
      try {
        const r = await page.evaluate(() => ({
          h1: [...document.querySelectorAll('h1')].map((h) => window.__norm(h.textContent)),
          mains: [...document.querySelectorAll('main')].map((m) => m.id),
        }));
        assert.deepEqual(r.h1, [p.heading], 'h1 texts');
        assert.deepEqual(r.mains, [main], '<main> ids');
      } finally {
        await context.close();
      }
    });
  }

  test(`T1 [${mode}] home page: exactly one <main id="home-page">; #off-duty is a <section> after #skills and before footer#contact, not nested, with one <h2> "${copy.offDuty.heading}" (plan v2-6 4.2)`, async () => {
    const { page, context } = await site.open({ javaScriptEnabled: mode === 'rendered' });
    try {
      const r = await page.evaluate(() => {
        const od = document.querySelectorAll('[id="off-duty"]');
        const skills = document.getElementById('skills');
        const footer = document.getElementById('contact');
        const o = od[0];
        const ids = ['hero', 'projects', 'more-projects', 'experience', 'education', 'skills', 'contact'].map((id) => document.getElementById(id)).filter(Boolean);
        return {
          mains: [...document.querySelectorAll('main')].map((m) => m.id),
          count: od.length,
          tag: o ? o.tagName.toLowerCase() : null,
          afterSkills: !!(o && skills && (skills.compareDocumentPosition(o) & Node.DOCUMENT_POSITION_FOLLOWING) && !skills.contains(o)),
          beforeFooter: !!(o && footer && (o.compareDocumentPosition(footer) & Node.DOCUMENT_POSITION_FOLLOWING) && !o.contains(footer)),
          nested: o ? ids.filter((e) => e.contains(o) || o.contains(e)).map((e) => e.id) : [],
          h2: o ? [...o.querySelectorAll('h2')].map((h) => window.__norm(h.textContent)) : null,
        };
      });
      assert.deepEqual(r.mains, ['home-page'], '<main> ids on /');
      assert.equal(r.count, 1, `elements with id="off-duty": ${r.count}`);
      assert.equal(r.tag, 'section', '#off-duty element type');
      assert.ok(r.afterSkills, '#off-duty must come after #skills (and not inside it)');
      assert.ok(r.beforeFooter, '#off-duty must come before footer#contact (and not contain it)');
      assert.deepEqual(r.nested, [], '#off-duty nested with other sections');
      assert.deepEqual(r.h2, [copy.offDuty.heading]);
    } finally {
      await context.close();
    }
  });
}

// Home structure (plan v2-6 4.2), rendered at 1280x800.
let homeStructure;
function structureReport() {
  homeStructure ??= (async () => {
    const { page, context } = await site.open({});
    try {
      await waitForJsReady(page).catch(() => {});
      return await page.evaluate((sectionIds) => {
        const norm = window.__norm;
        const q = (s, r = document) => r.querySelector(s);
        const hero = q('#hero');
        const fig = hero ? hero.querySelectorAll('figure[data-quote]') : [];
        const h1 = q('h1');
        const f = fig[0];
        const porthole = hero ? hero.querySelectorAll('[data-porthole]') : [];
        const ph = porthole[0];
        const heads = sectionIds.map((id) => {
          const sec = document.getElementById(id);
          const hs = sec ? [...sec.querySelectorAll('header[data-section-head]')] : [];
          const h = hs[0];
          const kids = h ? [...h.querySelectorAll('[data-badge], h2, p[data-subtitle]')] : [];
          return {
            id,
            heads: hs.length,
            order: kids.map((k) => (k.hasAttribute('data-badge') ? 'badge' : k.tagName.toLowerCase() === 'h2' ? 'h2' : 'subtitle')),
            badgeHidden: h ? [...h.querySelectorAll('[data-badge]')].map((b) => b.getAttribute('aria-hidden')) : [],
            subtitle: h ? [...h.querySelectorAll('p[data-subtitle]')].map((p) => norm(p.textContent)) : [],
            chibi: h ? [...h.querySelectorAll('button[data-chibi]')].map((b) => b.getAttribute('data-chibi')) : [],
          };
        });
        const dividers = [...document.querySelectorAll('[data-divider]')];
        const pos = (a, b) => !!(a && b && (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING));
        const between = (d, beforeId, afterId) => pos(document.getElementById(beforeId), d) && pos(d, document.getElementById(afterId))
          && !document.getElementById(beforeId).contains(d) && !document.getElementById(afterId).contains(d);
        const od = document.getElementById('off-duty');
        const footer = document.getElementById('contact');
        const timeline = (id) => {
          const sec = document.getElementById(id);
          const ols = sec ? [...sec.querySelectorAll('ol[data-timeline]')] : [];
          return { ols: ols.length, pills: ols.reduce((n, o) => n + o.querySelectorAll('[data-pill]').length, 0) };
        };
        return {
          figures: fig.length,
          figureBeforeH1: pos(f, h1),
          blockquote: f ? [...f.querySelectorAll('blockquote')].map((b) => norm(b.textContent)) : [],
          figcaption: f ? [...f.querySelectorAll('figcaption')].map((b) => norm(b.textContent)) : [],
          portholes: porthole.length,
          portholeImgs: ph ? [...ph.querySelectorAll('img')].map((i) => new URL(i.getAttribute('src') || '', location.href).pathname) : [],
          portholeChibi: ph ? [...ph.querySelectorAll('button[data-chibi]')].map((b) => b.getAttribute('data-chibi')) : [],
          heads,
          dividers: dividers.map((d) => ({
            hidden: d.getAttribute('aria-hidden'),
            beforeProjects: between(d, 'hero', 'projects'),
            beforeExperience: between(d, 'more-projects', 'experience'),
            beforeOffDuty: od ? between(d, 'skills', 'off-duty') : false,
          })),
          timelines: { experience: timeline('experience'), education: timeline('education') },
          offDutyChibi: od ? [...od.querySelectorAll('button[data-chibi]')].map((b) => b.getAttribute('data-chibi')) : null,
          consoles: od ? [...od.querySelectorAll('a[data-console]')].map((a) => a.getAttribute('href')) : null,
          consolesPage: document.querySelectorAll('a[data-console]').length,
          footerCrest: footer ? [...footer.querySelectorAll('svg[data-crest]')].map((s) => ({ hidden: s.getAttribute('aria-hidden'), role: s.getAttribute('role') })) : null,
          footerChibi: footer ? [...footer.querySelectorAll('button[data-chibi]')].map((b) => b.getAttribute('data-chibi')) : null,
        };
      }, ['projects', 'more-projects', 'experience', 'education', 'skills', 'off-duty']);
    } finally {
      await context.close();
    }
  })();
  return homeStructure;
}

test('4.2 hero: one figure[data-quote] before the h1, its <blockquote> is the quote and its <figcaption> the attribution (plan v2-6)', async () => {
  const r = await structureReport();
  assert.equal(r.figures, 1, 'figure[data-quote] in #hero');
  assert.ok(r.figureBeforeH1, 'figure[data-quote] must come before the h1');
  assert.deepEqual(r.blockquote, [copy.quote.text]);
  assert.deepEqual(r.figcaption, [copy.quote.attribution]);
});

test('4.2 hero: one [data-porthole] holding the photo /headshot_800.jpg and button[data-chibi="captain"] (plan v2-6)', async () => {
  const r = await structureReport();
  assert.equal(r.portholes, 1, '[data-porthole] in #hero');
  assert.ok(r.portholeImgs.includes('/headshot_800.jpg'), `photo not inside [data-porthole]: ${JSON.stringify(r.portholeImgs)}`);
  assert.deepEqual(r.portholeChibi, ['captain']);
});

test('4.2 every non-hero section has one header[data-section-head] with [data-badge aria-hidden=true], h2, p[data-subtitle] in this order and the 4.1 subtitle (plan v2-6)', async () => {
  const r = await structureReport();
  const want = { projects: copy.subtitles.projects, 'more-projects': copy.subtitles.moreProjects, experience: copy.subtitles.experience, education: copy.subtitles.education, skills: copy.subtitles.skills, 'off-duty': copy.subtitles.offDuty };
  const bad = [];
  for (const h of r.heads) {
    if (h.heads !== 1) { bad.push(`#${h.id}: ${h.heads} header[data-section-head]`); continue; }
    if (JSON.stringify(h.order) !== JSON.stringify(['badge', 'h2', 'subtitle'])) bad.push(`#${h.id}: header children order ${JSON.stringify(h.order)}`);
    if (JSON.stringify(h.badgeHidden) !== JSON.stringify(['true'])) bad.push(`#${h.id}: [data-badge] aria-hidden ${JSON.stringify(h.badgeHidden)}`);
    if (JSON.stringify(h.subtitle) !== JSON.stringify([want[h.id]])) bad.push(`#${h.id}: subtitle ${JSON.stringify(h.subtitle)}`);
  }
  assert.deepEqual(bad, [], bad.join('\n'));
});

test('4.2 section heads: button[data-chibi="radar"] in the Projects head, button[data-chibi="intel"] in the Experience head, no chibi in the other heads (plan v2-6)', async () => {
  const r = await structureReport();
  const got = Object.fromEntries(r.heads.map((h) => [h.id, h.chibi]));
  assert.deepEqual(got, { projects: ['radar'], 'more-projects': [], experience: ['intel'], education: [], skills: [], 'off-duty': [] });
});

test('4.2 exactly 3 [data-divider aria-hidden=true]: before #projects, before #experience, before #off-duty (plan v2-6)', async () => {
  const r = await structureReport();
  assert.equal(r.dividers.length, 3, `[data-divider] count ${r.dividers.length}`);
  assert.ok(r.dividers.every((d) => d.hidden === 'true'), 'every divider has aria-hidden="true"');
  assert.ok(r.dividers[0].beforeProjects, 'divider 1 must lie between #hero and #projects');
  assert.ok(r.dividers[1].beforeExperience, 'divider 2 must lie between #more-projects and #experience');
  assert.ok(r.dividers[2].beforeOffDuty, 'divider 3 must lie between #skills and #off-duty');
});

test('4.2 #experience and #education each have an ol[data-timeline] with time pills [data-pill] (plan v2-6)', async () => {
  const r = await structureReport();
  for (const id of ['experience', 'education']) {
    assert.equal(r.timelines[id].ols, 1, `#${id} ol[data-timeline] count`);
    assert.ok(r.timelines[id].pills >= 1, `#${id} has no [data-pill] inside its timeline`);
  }
});

test('4.2 #off-duty: 7 button[data-chibi] in order captain, radar, navigator, signals, engineer, intel, cardinal; one a[data-console] with href "/harbour/" (plan v2-6)', async () => {
  const r = await structureReport();
  assert.notEqual(r.offDutyChibi, null, '#off-duty missing');
  assert.deepEqual(r.offDutyChibi, ['captain', 'radar', 'navigator', 'signals', 'engineer', 'intel', 'cardinal']);
  assert.deepEqual(r.consoles, ['/harbour/']);
  assert.equal(r.consolesPage, 1, 'a[data-console] on the page');
});

test('4.2 footer#contact: one svg[data-crest] with aria-hidden="true" and one button[data-chibi="whale"] (plan v2-6)', async () => {
  const r = await structureReport();
  assert.notEqual(r.footerCrest, null, 'footer#contact missing');
  assert.equal(r.footerCrest.length, 1, 'svg[data-crest] in the footer');
  assert.equal(r.footerCrest[0].hidden, 'true', 'footer crest aria-hidden');
  assert.deepEqual(r.footerChibi, ['whale']);
});

// Plan v2-6 4.2: the toy carrier is fixed at the bottom left, shown at viewport width >= 1024.
// [R18, user-approved 2026-12-15 09:06] below 1024 the carrier is not rendered at all (no button in the DOM).
for (const key of ['home', 'resume', 'contact', 'harbour', 'notFound']) {
  for (const width of [1280, 1024, 1023, 375]) {
    const shown = width >= 1024;
    test(`4.2 [${PAGES[key].path} ${width}px] button[data-chibi="carrier"] is ${shown ? 'position:fixed, visible, in the bottom-left quarter' : 'absent from the DOM (R18)'} (plan v2-6, boundary 1024)`, async () => {
      const { page, context } = await site.open({ path: PAGES[key].path, viewport: { width, height: width === 375 ? 812 : 800 } });
      try {
        await waitForJsReady(page).catch(() => {});
        await sleep(100);
        const r = await page.evaluate(() => [...document.querySelectorAll('button[data-chibi="carrier"]')].map((b) => {
          const s = getComputedStyle(b);
          const box = b.getBoundingClientRect();
          return { position: s.position, display: s.display, visible: window.__visible(b), cx: box.left + box.width / 2, cy: box.top + box.height / 2, vw: innerWidth, vh: innerHeight };
        }));
        assert.equal(r.length, shown ? 1 : 0, `button[data-chibi="carrier"] count ${r.length}`); // R18
        if (shown) {
          assert.equal(r[0].position, 'fixed');
          assert.ok(r[0].visible, 'carrier not visible');
          assert.ok(r[0].cx < r[0].vw / 2 && r[0].cy > r[0].vh / 2, `carrier centre (${r[0].cx}, ${r[0].cy}) not in the bottom-left quarter`);
        }
      } finally {
        await context.close();
      }
    });
  }
}

// User request 2026-12-15 09:09 (plan row A1): timeline anchors. The plan names the list ".tl"; 4.2 names the two
// timelines ol[data-timeline]. Both selectors are checked: every ol[data-timeline] > li and every .tl > li
// (TEST_RECORD I26). Line centre x = ol left + half of its left border width (plan formula). Date label = the li's
// [data-pill] (4.2 "time pills").
for (const vp of [{ width: 1280, height: 800 }, { width: 375, height: 812 }]) {
  test(`T1 (A1) [/ ${vp.width}x${vp.height}] every timeline li has exactly one svg[data-tl-anchor][aria-hidden="true"], visible, >= 12 x 12 px (V11), centred on the line (|dx| <= 1 px), centre y within its [data-pill]; li::before content none`, async () => {
    const { page, context } = await site.open({ viewport: vp });
    try {
      await waitForJsReady(page).catch(() => {});
      const r = await page.evaluate(() => {
        const lists = [...new Set([...document.querySelectorAll('ol[data-timeline], .tl')])];
        const out = { lists: document.querySelectorAll('ol[data-timeline]').length, items: [] };
        for (const ol of lists) {
          const ob = ol.getBoundingClientRect();
          const lineX = ob.left + parseFloat(getComputedStyle(ol).borderLeftWidth || '0') / 2;
          for (const li of ol.querySelectorAll(':scope > li')) {
            const anchors = [...li.querySelectorAll('svg[data-tl-anchor]')];
            const pill = li.querySelector('[data-pill]');
            const a = anchors[0] && anchors[0].getBoundingClientRect();
            const p = pill && pill.getBoundingClientRect();
            out.items.push({
              path: window.__path(li),
              anchors: anchors.length,
              size: a ? [a.width, a.height] : null,
              anchorVisible: anchors[0] ? window.__visible(anchors[0]) : false,
              hidden: anchors.map((s) => s.getAttribute('aria-hidden')),
              dx: a ? a.left + a.width / 2 - lineX : null,
              cy: a ? a.top + a.height / 2 : null,
              pill: p ? [p.top, p.bottom] : null,
              before: getComputedStyle(li, '::before').content,
            });
          }
        }
        return out;
      });
      assert.equal(r.lists, 2, 'ol[data-timeline] count');
      assert.ok(r.items.length > 0, 'no timeline li');
      const bad = [];
      for (const it of r.items) {
        if (it.anchors !== 1) { bad.push(`${it.path}: ${it.anchors} svg[data-tl-anchor]`); continue; }
        if (it.hidden[0] !== 'true') bad.push(`${it.path}: anchor aria-hidden ${JSON.stringify(it.hidden[0])}`);
        // review round 2 row V11: the anchor has a real size and is visible
        if (!(it.size[0] >= 12 && it.size[1] >= 12)) bad.push(`${it.path}: anchor box ${it.size[0].toFixed(1)} x ${it.size[1].toFixed(1)} (< 12 px)`);
        if (!it.anchorVisible) bad.push(`${it.path}: anchor not visible`);
        if (!(Math.abs(it.dx) <= 1)) bad.push(`${it.path}: anchor centre x - line centre x = ${it.dx.toFixed(2)}`);
        if (!it.pill) bad.push(`${it.path}: no [data-pill]`);
        else if (!(it.cy >= it.pill[0] && it.cy <= it.pill[1])) bad.push(`${it.path}: anchor centre y ${it.cy.toFixed(1)} outside the pill [${it.pill[0].toFixed(1)}, ${it.pill[1].toFixed(1)}]`);
        if (it.before !== 'none') bad.push(`${it.path}: ::before content ${it.before}`);
      }
      assert.deepEqual(bad, [], bad.join('\n'));
    } finally {
      await context.close();
    }
  });
}

// Review round 2 row V10: the timelines keep list semantics in Safari/VoiceOver.
test('T1 (V10) [/] both ol[data-timeline] have role="list"', async () => {
  const { page, context } = await site.open({});
  try {
    const roles = await page.evaluate(() => [...document.querySelectorAll('ol[data-timeline]')].map((o) => o.getAttribute('role')));
    assert.deepEqual(roles, ['list', 'list']);
  } finally {
    await context.close();
  }
});
