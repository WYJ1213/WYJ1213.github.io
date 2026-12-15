// T2 (A2): verbatim text, per plan v7 "T2 matching rules" 1-7, plus the 4.2 structure the matching relies on
// (project title in <h3>, project bullets as <li> under <ul data-bullets>).
// v6: rule 4 (visible) and rule 6 (no extra text) are checked at 1280x800 and at 375x812;
// rule 6 whitelist tightened; rule 7 (no ::before/::after content) on / and /404.html.
// v7: number elements (01-09) only in the 5 non-hero sections, at most one per section, strictly increasing.
// Plan v2-6 (T2 row, sections 4.1, 4.4): hero lines start with the quote and its attribution; every non-hero section
// has its subtitle after the h2; new partition #off-duty; nav[data-nav] is excluded; the v7 number rule is replaced by
// the [data-badge] whitelist (01-06, exactly one per non-hero section, 6 sections) plus the <text> "YW" inside
// svg[data-crest] (planner answer Q2); ::before/::after content may also
// be the empty string; rule 7 runs on the four pages and the 404 page.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { makeSite, loadCopy } from './helpers/site.mjs';
import { EXPERIENCE_LINES, EDUCATION_LINES } from './helpers/expected.mjs';

const copy = loadCopy();
const site = makeSite();
after(() => site.close());

const VIEWPORTS = [{ width: 1280, height: 800 }, { width: 375, height: 812 }];
const vpName = (vp) => `${vp.width}x${vp.height}`;
const FEATURED = copy.projects.map((p) => p.slug);
const MORE = copy.moreProjects.map((p) => p.slug);
const SECTION_H2_IDS = ['projects', 'more-projects', 'experience', 'education', 'skills', 'off-duty'];
const { quote, subtitles, offDuty } = copy;

// Rule 1: partitions. Order of partitions follows T1. Plan v2-6: subtitles and #off-duty added.
const PARTITIONS = [
  { name: 'hero', selector: '#hero', lines: [quote.text, quote.attribution, ...copy.hero.lines] },
  { name: 'projects-subtitle', selector: '#projects', lines: [subtitles.projects] },
  ...copy.projects.map((p) => ({ name: p.slug, selector: `article[data-project="${p.slug}"]`, lines: p.lines })),
  { name: 'more-projects-subtitle', selector: '#more-projects', lines: [subtitles.moreProjects] },
  ...copy.moreProjects.map((p) => ({ name: p.slug, selector: `article[data-project="${p.slug}"]`, lines: p.lines })),
  // Plan row A2: timeline entries in the order date -> title -> detail (dated fixture lines split at the last " · ").
  { name: 'experience', selector: '#experience', lines: [subtitles.experience, ...EXPERIENCE_LINES] },
  { name: 'education', selector: '#education', lines: [subtitles.education, ...EDUCATION_LINES] },
  { name: 'skills', selector: '#skills', lines: [subtitles.skills, ...copy.skills.lines] },
  {
    name: 'off-duty',
    selector: '#off-duty',
    // TEST_RECORD Q1: the T2 row says "5 captions", plan 4.1/4.2 list 7 (captain and intel added); 7 are used here.
    lines: [offDuty.heading, subtitles.offDuty, ...offDuty.captions, offDuty.console.kicker, offDuty.console.title, offDuty.console.text, offDuty.console.launch],
  },
  { name: 'footer', selector: '#contact', lines: copy.footer.lines },
];

function pageReport({ partitions, featured, more, sectionH2Ids }) {
  const norm = window.__norm;
  const used = new Set();
  const results = [];
  for (const part of partitions) {
    const root = document.querySelector(part.selector);
    const r = { name: part.name, rootFound: !!root, lines: [] };
    results.push(r);
    if (!root) continue;
    const all = [root, ...root.querySelectorAll('*')];
    let prev = null;
    for (const line of part.lines) {
      // Rule 2: innermost element whose normalized textContent equals the line.
      const cands = all.filter((el) => norm(el.textContent) === line && ![...el.children].some((c) => norm(c.textContent) === line));
      // Rule 3: first unused candidate after the previous match, in document order.
      const pick = cands.find((el) => !used.has(el) && (!prev || (prev.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)));
      const entry = { line, found: !!pick, candidates: cands.length };
      if (pick) {
        used.add(pick);
        prev = pick;
        entry.visible = window.__visible(pick); // Rule 4 (in this viewport)
        entry.path = window.__path(pick);
      } else {
        entry.containedIn = all.filter((el) => norm(el.textContent).includes(line)).length;
      }
      r.lines.push(entry);
    }
  }
  // Rule 5: tags.
  const tags = {};
  for (const slug of [...featured, ...more]) {
    const a = document.querySelector(`article[data-project="${slug}"]`);
    tags[slug] = a ? [...a.querySelectorAll('li[data-tag]')].map((li) => norm(li.textContent)) : null;
  }
  // 4.2 structure: h3 titles and ul[data-bullets] > li bullets per project.
  const structure = {};
  for (const slug of [...featured, ...more]) {
    const a = document.querySelector(`article[data-project="${slug}"]`);
    structure[slug] = a
      ? {
          h3: [...a.querySelectorAll('h3')].map((h) => norm(h.textContent)),
          bullets: [...a.querySelectorAll('ul[data-bullets] > li')].map((li) => norm(li.textContent)),
        }
      : null;
  }
  // Rule 6 whitelist (v6).
  const hero = document.getElementById('hero');
  const projects = document.getElementById('projects');
  const featuredArticles = featured
    .map((slug) => document.querySelector(`article[data-project="${slug}"]`))
    .filter((a) => a && projects && projects.contains(a));
  const allowedTags = new Set(featuredArticles.flatMap((a) => [...a.querySelectorAll('li[data-tag]')]));
  const allowedCtas = new Set(hero ? [...hero.querySelectorAll('a[data-cta]')] : []);
  const allowedH2 = new Set(sectionH2Ids.map((id) => document.getElementById(id)).filter(Boolean).flatMap((s) => [...s.querySelectorAll('h2')]));
  const allCtas = [...document.querySelectorAll('a[data-cta]')];
  const allTags = [...document.querySelectorAll('li[data-tag]')];
  const pageWide = {
    ctaCount: allCtas.length,
    ctasOutsideHero: allCtas.filter((a) => !allowedCtas.has(a)).map((a) => window.__path(a)),
    tagsOutsideFeatured: allTags.filter((li) => !allowedTags.has(li)).map((li) => `${window.__path(li)} ${JSON.stringify(norm(li.textContent))}`),
  };
  // Plan v2-6 4.4: [data-badge] elements, in document order, with the section each one is in.
  const badges = [...document.querySelectorAll('[data-badge]')].filter((el) => !el.closest('nav[data-nav]')).map((el) => ({
    el,
    value: norm(el.textContent),
    section: sectionH2Ids.find((id) => { const s = document.getElementById(id); return s && s.contains(el); }) || null,
  }));
  const allowedBadges = new Set();
  for (const [i, id] of sectionH2Ids.entries()) {
    const inSec = badges.filter((b) => b.section === id);
    if (inSec.length === 1 && inSec[0].value === String(i + 1).padStart(2, '0')) allowedBadges.add(inSec[0].el);
  }
  const extra = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const t = norm(n.data);
    if (!t) continue;
    const parent = n.parentElement;
    if (!parent || parent.closest('script,style,noscript,template')) continue;
    if (parent.closest('nav[data-nav]')) continue; // plan v2-6 4.4: the nav is checked by T23
    if (!window.__visible(parent)) continue;
    let ok = false;
    for (let e = parent; !ok && e; e = e.parentElement) {
      if (used.has(e) || allowedTags.has(e) || allowedCtas.has(e) || allowedH2.has(e) || allowedBadges.has(e)) ok = true;
      // Plan v2-6 4.4 (planner answer Q2): a <text> inside svg[data-crest] whose text is exactly "YW".
      if (e.tagName.toLowerCase() === 'text' && e.closest('svg[data-crest]') && norm(e.textContent) === 'YW' && t === 'YW') ok = true;
    }
    if (!ok) extra.push({ text: t.slice(0, 100), path: window.__path(parent) });
  }
  const badgeList = badges.map((b) => ({ value: b.value, section: b.section, path: window.__path(b.el) }));
  return { results, tags, structure, extra, pageWide, badges: badgeList };
}



// Rule 7 (plan v2-6 4.4): ::before / ::after computed content must be none, normal or the empty string "".
export const PSEUDO_CONTENT_OK = ['none', 'normal', '""'];
function pseudoContent(ok) {
  const bad = [];
  for (const el of document.querySelectorAll('*')) {
    for (const pseudo of ['::before', '::after']) {
      const c = getComputedStyle(el, pseudo).content;
      if (!ok.includes(c)) bad.push(`${window.__path(el)}${pseudo} content: ${c.slice(0, 60)}`);
    }
  }
  return bad;
}

const cache = new Map();
function run(vp) {
  const key = vpName(vp);
  if (!cache.has(key)) {
    cache.set(key, (async () => {
      const { page, context } = await site.open({ viewport: vp });
      try {
        return await page.evaluate(pageReport, { partitions: PARTITIONS, featured: FEATURED, more: MORE, sectionH2Ids: SECTION_H2_IDS });
      } finally {
        await context.close();
      }
    })());
  }
  return cache.get(key);
}

for (const part of PARTITIONS) {
  test(`T2 rules 1-4 [${part.name}] every expected line matched in order (innermost, one-to-one) and visible at 1280x800 and 375x812`, async () => {
    const problems = [];
    for (const vp of VIEWPORTS) {
      const { results } = await run(vp);
      const r = results.find((x) => x.name === part.name);
      if (!r.rootFound) { problems.push(`partition root ${part.selector} not found`); break; }
      for (const e of r.lines) {
        if (!e.found) problems.push(`NOT MATCHED (${e.candidates} innermost candidates in partition, ${e.containedIn} elements contain it as a substring): ${JSON.stringify(e.line)}`);
        else if (!e.visible) problems.push(`NOT VISIBLE at ${vpName(vp)} (${e.path}): ${JSON.stringify(e.line)}`);
      }
    }
    const uniq = [...new Set(problems)];
    assert.deepEqual(uniq, [], `[${part.name}]\n` + uniq.join('\n'));
  });
}

for (const p of copy.projects) {
  test(`T2 rule 5 [${p.slug}] li[data-tag] count, text and order equal the copy's tags`, async () => {
    const { tags } = await run(VIEWPORTS[0]);
    assert.notEqual(tags[p.slug], null, `article[data-project="${p.slug}"] not found`);
    assert.deepEqual(tags[p.slug], p.tags);
  });
}

for (const p of copy.moreProjects) {
  test(`T2 rule 5 [${p.slug}] More projects card has no li[data-tag]`, async () => {
    const { tags } = await run(VIEWPORTS[0]);
    assert.notEqual(tags[p.slug], null, `article[data-project="${p.slug}"] not found`);
    assert.deepEqual(tags[p.slug], []);
  });
}

for (const vp of VIEWPORTS) {
  test(`T2 rule 6 [${vpName(vp)}] no extra visible text outside matched lines, featured-project tags, the 4 hero CTAs, the 6 section h2, the [data-badge] whitelist and the crest <text> "YW"; nav excluded (plan v2-6 4.4)`, async () => {
    const { extra } = await run(vp);
    assert.deepEqual(extra, [], 'extra visible text nodes:\n' + extra.map((x) => `${x.path}: ${JSON.stringify(x.text)}`).join('\n'));
  });
}

// Plan v2-6 4.4 (replaces the v7 numbering rule): exactly 6 [data-badge] on the home page (nav excluded), in
// document order 01..06, one in each non-hero section in section order. `badges` = [{value, section, path}].
export function badgeRuleProblems(badges, sectionOrder = SECTION_H2_IDS) {
  const problems = [];
  if (badges.length !== sectionOrder.length) problems.push(`expected ${sectionOrder.length} [data-badge], got ${badges.length}`);
  for (const [i, id] of sectionOrder.entries()) {
    const want = String(i + 1).padStart(2, '0');
    const inSec = badges.filter((b) => b.section === id);
    if (inSec.length !== 1) problems.push(`#${id}: expected exactly 1 [data-badge], got ${inSec.length}`);
    else if (inSec[0].value !== want) problems.push(`#${id}: [data-badge] text ${JSON.stringify(inSec[0].value)}, expected ${JSON.stringify(want)}`);
  }
  for (const b of badges) if (!b.section) problems.push(`[data-badge] ${JSON.stringify(b.value)} outside the 6 non-hero sections (${b.path})`);
  const order = badges.map((b) => b.value);
  const sorted = sectionOrder.map((_, i) => String(i + 1).padStart(2, '0'));
  if (badges.length === sectionOrder.length && JSON.stringify(order) !== JSON.stringify(sorted)) problems.push(`[data-badge] texts in document order ${JSON.stringify(order)}, expected ${JSON.stringify(sorted)}`);
  return problems;
}

test('T2 badge rule helper (plan v2-6 4.4) on examples', () => {
  const ids = SECTION_H2_IDS;
  const B = (value, section) => ({ value, section, path: 'x' });
  const good = ids.map((id, i) => B(String(i + 1).padStart(2, '0'), id));
  assert.deepEqual(badgeRuleProblems(good), []);
  assert.ok(badgeRuleProblems(good.slice(0, 5)).length > 0, 'one missing');
  assert.ok(badgeRuleProblems([...good, B('07', null)]).length > 0, 'extra outside the sections');
  assert.ok(badgeRuleProblems([...good.slice(0, 5), B('06', 'skills')]).length > 0, 'two in one section');
  assert.ok(badgeRuleProblems(good.map((b, i) => (i === 0 ? B('1', b.section) : b))).length > 0, 'text "1" instead of "01"');
  assert.ok(badgeRuleProblems([good[1], good[0], ...good.slice(2)]).length > 0, 'document order swapped');
  assert.ok(badgeRuleProblems(good.map((b) => B(b.value, b.section === 'off-duty' ? null : b.section))).length > 0, 'badge 06 not in #off-duty');
});

for (const vp of VIEWPORTS) {
  test(`T2 rule 6 badges [${vpName(vp)}] exactly 6 [data-badge] 01-06, one in each non-hero section in order (plan v2-6 4.4)`, async () => {
    const { badges } = await run(vp);
    const p = badgeRuleProblems(badges);
    assert.deepEqual(p, [], p.join('\n'));
  });
}

test('T2 rule 6 page-wide: exactly 4 a[data-cta], all in #hero; li[data-tag] only in the 3 featured projects', async () => {
  const { pageWide } = await run(VIEWPORTS[0]);
  assert.equal(pageWide.ctaCount, 4, `a[data-cta] on the page: ${pageWide.ctaCount}`);
  assert.deepEqual(pageWide.ctasOutsideHero, [], 'a[data-cta] outside #hero');
  assert.deepEqual(pageWide.tagsOutsideFeatured, [], 'li[data-tag] outside the 3 featured projects in #projects');
});

for (const urlPath of ['/', '/resume/', '/contact/', '/harbour/', '/404.html']) {
  for (const vp of VIEWPORTS) {
    test(`T2 rule 7 [${urlPath} ${vpName(vp)}] every element's ::before and ::after content is none, normal or "" (plan v2-6 4.4)`, async () => {
      const { page, context } = await site.open({ viewport: vp, path: urlPath });
      try {
        const bad = await page.evaluate(pseudoContent, PSEUDO_CONTENT_OK);
        assert.deepEqual(bad, [], bad.join('\n'));
      } finally {
        await context.close();
      }
    });
  }
}

for (const p of [...copy.projects, ...copy.moreProjects]) {
  test(`T2 / 4.2 [${p.slug}] project title is in an <h3>; bullets are ul[data-bullets] > li in order`, async () => {
    const { structure } = await run(VIEWPORTS[0]);
    const s = structure[p.slug];
    assert.notEqual(s, null, `article[data-project="${p.slug}"] not found`);
    assert.ok(s.h3.includes(p.title), `no <h3> with the project title; h3 texts: ${JSON.stringify(s.h3)}`);
    assert.deepEqual(s.bullets, p.bullets, 'ul[data-bullets] > li texts');
  });
}

// Plan row A2: no org line keeps a trailing "·" after the date was moved to its own row.
for (const vp of VIEWPORTS) {
  test(`T2 (A2) [/ ${vpName(vp)}] at least one .org element (V11) and no .org element's trimmed text ends with "·"`, async () => {
    const { page, context } = await site.open({ viewport: vp });
    try {
      // review round 2 row V11: the check must not pass on an empty set
      assert.ok(await page.evaluate(() => document.querySelectorAll('.org').length) > 0, 'no .org element');
      const bad = await page.evaluate(() => [...document.querySelectorAll('.org')]
        .map((e) => ({ path: window.__path(e), text: window.__norm(e.textContent) }))
        .filter((o) => o.text.trim().endsWith('·'))
        .map((o) => `${o.path}: ${JSON.stringify(o.text)}`));
      assert.deepEqual(bad, [], bad.join('\n'));
    } finally {
      await context.close();
    }
  });
}
