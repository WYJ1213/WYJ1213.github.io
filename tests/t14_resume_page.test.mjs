// T14 Resume page (plan v2-6 T14 row, sections 4.1, 4.2, 4.4).
// Visible text inside main#resume-page, line by line (4.4: normalized textContent, nav excluded, decoration whitelist
// [data-badge] = "CV"): h1, subtitle, "Download PDF", "Open in a new tab", then the three cards (title, content).
// Card contents reuse existing copy lines (4.1): the hero degree line, the hero looking-for sentence and the list
// after the colon of the Skills "Software" line (planner answer Q4, plan 4.1).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { makeSite, loadCopy, ROOT, OUT, requireOut, waitForJsReady } from './helpers/site.mjs';
import { rootTextReport, textProblems } from './helpers/text.mjs';
import { RESUME_LINES, RESUME_DECORATIONS } from './helpers/expected.mjs';

const copy = loadCopy();
const site = makeSite();
after(() => site.close());

const R = copy.resumePage;
const PDF = '/Yanjie_Wen_Resume.pdf';
// v4 preview (plan v2-6 section 1, user decision 2026-12-15 08:55; the earlier preview is void).
const PREVIEW_SHA = '0a554c444f0c8f9e55239ed631ab0e0d2b81f4ae484ec606c7a550427f6c0901';
const DEGREE = copy.hero.lines[1];
const SEARCH = copy.hero.lines[3];
const SOFTWARE = copy.skills.lines[0];
const WORK_WITH = R.cards[2].content; // planner answer Q4: only the list after "Software: "
const VIEWPORTS = [{ width: 1280, height: 800 }, { width: 375, height: 812 }];

test('T14 fixture sanity: the reused lines are the hero degree line, the looking-for sentence and the Software line', () => {
  assert.ok(DEGREE.startsWith('MEng Industrial Engineering'), DEGREE);
  assert.ok(SEARCH.startsWith('I am looking for'), SEARCH);
  assert.ok(SOFTWARE.startsWith('Software: '), SOFTWARE);
  assert.equal(WORK_WITH, SOFTWARE.slice('Software: '.length), 'Work with content is the list after the colon (plan 4.1)');
  assert.equal(WORK_WITH, 'Python, R, Java, MATLAB, Simio, MS Excel, SQL');
  assert.deepEqual(RESUME_LINES, [R.heading, R.subtitle, R.download, R.openPdf, R.cards[0].title, DEGREE, R.cards[1].title, SEARCH, R.cards[2].title, WORK_WITH]);
});

for (const vp of VIEWPORTS) {
  test(`T14 [${vp.width}x${vp.height}] main#resume-page visible text is exactly, in order: h1, subtitle, Download PDF, Open in a new tab, 3 card titles and contents; only decoration [data-badge] "CV" (plan v2-6 4.4)`, async () => {
    const { page, context } = await site.open({ viewport: vp, path: '/resume/' });
    try {
      await waitForJsReady(page, 5000).catch(() => {});
      const r = await page.evaluate(rootTextReport, { root: 'main#resume-page', lines: RESUME_LINES, decorations: RESUME_DECORATIONS });
      const p = textProblems(r, '/resume/');
      assert.deepEqual(p, [], p.join('\n'));
    } finally {
      await context.close();
    }
  });
}

let cached;
function structure() {
  cached ??= (async () => {
    const { page, context } = await site.open({ path: '/resume/' });
    try {
      return await page.evaluate(() => {
        const main = document.querySelector('main#resume-page');
        if (!main) return null;
        const norm = window.__norm;
        const a = (sel) => [...main.querySelectorAll(sel)].map((e) => ({
          href: e.getAttribute('href'), download: e.hasAttribute('download'), target: e.getAttribute('target'),
          rel: (e.getAttribute('rel') || '').toLowerCase().split(/\s+/).filter(Boolean), text: norm(e.textContent),
        }));
        return {
          h1: [...main.querySelectorAll('h1')].map((h) => norm(h.textContent)),
          badges: [...main.querySelectorAll('[data-badge]')].map((b) => norm(b.textContent)),
          previews: [...main.querySelectorAll('img[data-resume-preview]')].map((i) => ({
            src: new URL(i.getAttribute('src') || '', location.href).pathname,
            alt: i.getAttribute('alt'),
            link: i.closest('a') ? i.closest('a').getAttribute('href') : null,
          })),
          download: a('a[data-download]'),
          open: a('a[data-open-pdf]'),
          chibi: [...main.querySelectorAll('button[data-chibi]')].map((b) => b.getAttribute('data-chibi')),
        };
      });
    } finally {
      await context.close();
    }
  })();
  return cached;
}

test('T14 structure: main#resume-page, h1 "Resume", [data-badge] "CV" (plan v2-6 4.2)', async () => {
  const s = await structure();
  assert.notEqual(s, null, 'main#resume-page not found');
  assert.deepEqual(s.h1, [R.heading]);
  assert.deepEqual(s.badges, [R.badge]);
});

test(`T14 structure: one img[data-resume-preview] src /resume-preview.png, alt ${JSON.stringify(R.previewAlt)}, inside <a href="${PDF}"> (plan v2-6 4.2)`, async () => {
  const s = await structure();
  assert.notEqual(s, null, 'main#resume-page not found');
  assert.deepEqual(s.previews, [{ src: '/resume-preview.png', alt: R.previewAlt, link: PDF }]);
});

test(`T14 a[data-download] has the download attribute, href ${PDF}, text "${R.download}" (plan v2-6 T14)`, async () => {
  const s = await structure();
  assert.notEqual(s, null, 'main#resume-page not found');
  assert.equal(s.download.length, 1, 'a[data-download] count');
  assert.deepEqual([s.download[0].href, s.download[0].download, s.download[0].text], [PDF, true, R.download]);
});

test(`T14 a[data-open-pdf] href ${PDF}, target _blank, rel contains noopener, text "${R.openPdf}" (plan v2-6 4.2)`, async () => {
  const s = await structure();
  assert.notEqual(s, null, 'main#resume-page not found');
  assert.equal(s.open.length, 1, 'a[data-open-pdf] count');
  assert.deepEqual([s.open[0].href, s.open[0].target, s.open[0].rel.includes('noopener'), s.open[0].text], [PDF, '_blank', true, R.openPdf]);
});

test('T14 the three PDF links (preview, download, open) all point to /Yanjie_Wen_Resume.pdf', async () => {
  const s = await structure();
  assert.notEqual(s, null, 'main#resume-page not found');
  const hrefs = [...s.previews.map((p) => p.link), ...s.download.map((d) => d.href), ...s.open.map((o) => o.href)];
  assert.deepEqual(hrefs, [PDF, PDF, PDF]);
});

test('T14 main#resume-page has button[data-chibi="engineer"] (plan v2-6 4.2)', async () => {
  const s = await structure();
  assert.notEqual(s, null, 'main#resume-page not found');
  assert.deepEqual(s.chibi, ['engineer']);
});

const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');

test('T14 public/resume-preview.png sha256 matches plan v2-6 section 1', () => {
  const f = path.join(ROOT, 'public', 'resume-preview.png');
  assert.ok(fs.existsSync(f), 'public/resume-preview.png missing');
  assert.equal(sha(f), PREVIEW_SHA);
});

test('T14 out/resume-preview.png sha256 matches plan v2-6 section 1', () => {
  requireOut();
  const f = path.join(OUT, 'resume-preview.png');
  assert.ok(fs.existsSync(f), 'out/resume-preview.png missing');
  assert.equal(sha(f), PREVIEW_SHA);
});
