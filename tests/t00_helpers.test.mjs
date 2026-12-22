// Self-tests of the test helpers (they do not depend on the site implementation and pass on the baseline).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { normalize, startStaticServer, httpStatus, ROOT, loadCopy, allExpectedLines } from './helpers/site.mjs';
import { composite, relativeLuminance, contrastRatio, effectiveBackground, effectiveBodyBackground, requiredRatio, WHITE } from './helpers/color.mjs';
import { extractStringLiterals } from './helpers/tsliterals.mjs';

test('helper: normalize collapses whitespace incl. newlines and NBSP, trims, changes nothing else', () => {
  assert.equal(normalize('  a\n\t b  c  '), 'a b c');
  assert.equal(normalize('"x" – y · ~54 ×'), '"x" – y · ~54 ×');
  assert.equal(normalize("Dean's"), "Dean's");
});

test('helper: WCAG colour math', () => {
  assert.equal(relativeLuminance([255, 255, 255]), 1);
  assert.equal(relativeLuminance([0, 0, 0]), 0);
  assert.equal(Number(contrastRatio([0, 0, 0, 1], [255, 255, 255, 1]).toFixed(2)), 21);
  assert.equal(contrastRatio([255, 255, 255, 1], [255, 255, 255, 1]), 1);
  assert.equal(Number(contrastRatio([0x76, 0x76, 0x76, 1], WHITE).toFixed(2)), 4.54);
  assert.deepEqual(composite([0, 0, 0, 0.5], WHITE), [127.5, 127.5, 127.5, 1]);
  const T = [0, 0, 0, 0];
  assert.deepEqual(effectiveBackground(T, T, []), WHITE, 'transparent html and body count as white');
  assert.deepEqual(effectiveBackground(T, [255, 255, 255, 1], [[0, 0, 0, 0], [0, 0, 0, 1]]), [0, 0, 0, 1]);
  assert.deepEqual(effectiveBodyBackground([17, 17, 17, 1], T), [17, 17, 17, 1], 'plan v6: dark html background with transparent body is dark');
  assert.ok(relativeLuminance(effectiveBodyBackground([17, 17, 17, 1], T)) < 0.85);
  assert.deepEqual(effectiveBodyBackground([0, 0, 0, 1], [255, 255, 255, 1]), WHITE, 'opaque body covers html');
  assert.deepEqual(effectiveBodyBackground([0, 0, 0, 0.5], T), [127.5, 127.5, 127.5, 1], 'half-transparent html over white');
  assert.equal(requiredRatio(16, 400), 4.5);
  assert.equal(requiredRatio(24, 400), 3);
  assert.equal(requiredRatio(18.67, 700), 3);
  assert.equal(requiredRatio(18.67, 600), 4.5);
  assert.equal(requiredRatio(18.6, 700), 4.5);
});

test('helper: TypeScript string-literal extraction', () => {
  const src = [
    "// 'not a literal' in a comment",
    '/* "nor this" */',
    "export const a = 'Dean\\'s Honour List (7 terms)';",
    'const b = "say \\"simulation\\" \\u2013 ok";',
    'const c = `plain template`;',
    'const d = `with ${a + "inner"} subst`;',
    "const e = 'line\\",
    "continued';",
  ].join('\n');
  const lits = extractStringLiterals(src);
  assert.ok(lits.includes("Dean's Honour List (7 terms)"));
  assert.ok(lits.includes('say "simulation" – ok'));
  assert.ok(lits.includes('plain template'));
  assert.ok(lits.includes('inner'));
  assert.ok(lits.includes('linecontinued'));
  assert.ok(!lits.some((l) => l.includes('not a literal') || l.includes('nor this') || l.includes('subst')));
});

test('helper: static server serves files, 404s unknown paths and refuses traversal', async () => {
  const s = await startStaticServer(path.join(ROOT, 'tests', 'fixtures'));
  try {
    assert.equal(await httpStatus(`${s.url}/copy.json`), 200);
    assert.equal(await httpStatus(`${s.url}/copy.json?x=1`), 200);
    assert.equal(await httpStatus(`${s.url}/nope.json`), 404);
    assert.equal(await httpStatus(`${s.url}/..%2Fhelpers%2Fsite.mjs`), 404);
    assert.equal(await httpStatus(`${s.url}/%2e%2e/helpers/site.mjs`), 404);
  } finally {
    await s.close();
  }
});

test('fixture: copy.json has the plan 4.1 shape and counts', () => {
  const c = loadCopy();
  // copy v4 (plan v2-6 section 1, user decision 2026-12-15 08:55)
  assert.equal(c.source.sha256, '595ed425aeecbe8e05e9692dd6f2ea1b77600662f5b51266a5cf21c3b51380cd');
  assert.deepEqual(c.projects.map((p) => p.slug), ['portfolio-assistant', 'appointment-scheduling', 'forecasting-patient-volumes']);
  assert.deepEqual(c.moreProjects.map((p) => p.slug), ['sunnybrook-simulation', 'waste-classification']);
  // [R19, user-approved 2026-12-15 09:06] the first hero button text is "Resume" (copy v4 said "Resume (PDF)").
  assert.deepEqual(c.hero.buttons, ['Resume', 'LinkedIn', 'GitHub', 'Email']);
  assert.deepEqual(c.projects.map((p) => p.tags.length), [2, 4, 4]);
  assert.ok(c.moreProjects.every((p) => p.tags.length === 0));
  assert.deepEqual(
    [c.hero.lines.length, ...c.projects.map((p) => p.lines.length), ...c.moreProjects.map((p) => p.lines.length), c.experience.lines.length, c.education.lines.length, c.skills.lines.length, c.footer.lines.length],
    [4, 6, 7, 6, 4, 5, 4, 7, 2, 2], // v4: portfolio-assistant 3 bullets (was 4), sunnybrook-simulation 2 (was 3)
  );
  const all = allExpectedLines(c).map((x) => x.line);
  assert.ok(all.every((l) => l === normalize(l) && l.length > 0), 'every expected line is already normalized and non-empty');
  assert.ok(!all.some((l) => l.startsWith('- ') || l.startsWith('Tags: ') || l.includes('[Resume (PDF)]')));
  assert.equal(c.education.lines.filter((l) => l === 'University of Toronto').length, 2);
  assert.equal(c.notFound.heading, 'Page not found', 'plan v6 section 4.2');
  assert.equal(c.notFound.link, 'Back to home', 'plan v6 section 4.2');
});

test('fixture: copy.json v2 groups (plan v2-6 section 4.1)', () => {
  const c = loadCopy();
  for (const g of ['nav', 'quote', 'subtitles', 'offDuty', 'chibi', 'resumePage', 'contactPage', 'harbourPage']) assert.ok(c[g], `group ${g} missing`);
  assert.deepEqual(c.nav.links.map((l) => [l.key, l.text, l.href]), [['home', 'Home', '/'], ['resume', 'Resume', '/resume/'], ['harbour', 'Harbour', '/harbour/'], ['contact', 'Contact', '/contact/']]);
  assert.equal(c.quote.text, '“I have done the State some service.”');
  assert.equal(c.quote.attribution, 'USS Enterprise (CV-6) · christening, 1936');
  assert.deepEqual(Object.keys(c.subtitles).filter((k) => k !== 'source'), ['projects', 'moreProjects', 'experience', 'education', 'skills', 'offDuty']);
  assert.equal(c.offDuty.captions.length, 7);
  assert.deepEqual(c.chibi.roles.map((r) => r.key), ['captain', 'radar', 'navigator', 'signals', 'engineer', 'intel', 'cardinal', 'whale', 'carrier']);
  assert.ok(c.chibi.roles.every((r) => r.label === `Play an animation: ${r.name}`));
  assert.deepEqual(c.chibi.actions, ['jump', 'spin', 'shake', 'wobble', 'flip', 'salute', 'wave', 'fan', 'pop', 'talk', 'sleep']);
  assert.equal(c.chibi.bubbles.length, 6);
  assert.equal(c.contactPage.copyFailure, 'Address selected. Press Ctrl+C or ⌘C to copy.');
  assert.equal(c.contactPage.morseReduced, '•••• • •—•• •—•• ———');
  assert.equal(c.harbourPage.badge, '⚓');
  const strings = JSON.stringify(c);
  assert.ok(!/[\u3400-\u9fff\u3000-\u303f\uff00-\uffef]/.test(strings), 'fixture has no CJK characters');
});

test('helper: CHIBI_SHA_FILE parser (plan v2-6 section 1, shasum -a 256 format)', async () => {
  const { parseChibiSha, loadChibiSha } = await import('./helpers/site.mjs');
  const h = 'a'.repeat(64);
  assert.deepEqual(parseChibiSha(`${h}  radar-base.png\n${'b'.repeat(64)}  captain-helm.png\n`), [{ sha: h, name: 'radar-base.png' }, { sha: 'b'.repeat(64), name: 'captain-helm.png' }]);
  for (const bad of [`${h} radar-base.png`, `${'A'.repeat(64)}  x.png`, `${h}  chibi/x.png`, `${h.slice(1)}  x.png`, `${h} *x.png`, '', `${h}  x.png\n${h}  x.png`]) {
    assert.throws(() => parseChibiSha(bad), /CHIBI_SHA_FILE/, JSON.stringify(bad));
  }
  assert.throws(() => loadChibiSha({}), /CHIBI_SHA_FILE is not set/);
  assert.throws(() => loadChibiSha({ CHIBI_SHA_FILE: path.join(ROOT, 'tests', 'fixtures', 'does-not-exist.sha256') }), /does not exist/);
});

test('helper (plan row A2): timelineLines splits every dated fixture line at its last " · " into date, title, detail', async () => {
  const { splitDated, timelineLines, DATE_SEP } = await import('./helpers/expected.mjs');
  const c = loadCopy();
  for (const k of ['experience', 'education']) {
    const src = c[k].lines;
    const out = timelineLines(src);
    const dated = src.filter((l) => splitDated(l));
    assert.ok(dated.length >= 1, `${k}: no dated line`);
    assert.equal(out.length, src.length + dated.length, `${k}: one extra line per dated line`);
    for (const l of dated) {
      const d = splitDated(l);
      assert.equal(d.detail + DATE_SEP + d.date, l, 'detail + separator + date rebuilds the fixture line');
      assert.ok(!d.date.includes(DATE_SEP) && !d.detail.endsWith('·'), 'split at the last separator, no trailing dot');
      const i = out.indexOf(d.date);
      const title = src[src.indexOf(l) - 1];
      assert.deepEqual(out.slice(i, i + 3), [d.date, title, d.detail], `${k}: date -> title -> detail`);
    }
    assert.deepEqual(out.filter((l) => !dated.some((x) => { const d = splitDated(x); return l === d.date || l === d.detail; })), src.filter((l) => !splitDated(l)), `${k}: other lines keep their order`);
  }
  assert.deepEqual(splitDated('A · B · Jun 2023'), { detail: 'A · B', date: 'Jun 2023' });
  assert.equal(splitDated('no date here'), null);
  assert.throws(() => timelineLines(['Title', 'X · no year']), /no year/);
  assert.throws(() => timelineLines(['X · Jun 2023']), /without a title/);
});
