// T24 Harbour page (plan v2-6 T24 row, 4.1, 4.2, 4.4). Naval game B plan 4.10 item 7 (B7): the frame holds exactly one
// button[data-action="launch"] (no a) instead of the disabled span with "coming soon".
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeSite, loadCopy, OUT, requireOut, waitForJsReady, pollUntil } from './helpers/site.mjs';
import { rootTextReport, textProblems } from './helpers/text.mjs';
import { HARBOUR_LINES, HARBOUR_DECORATIONS } from './helpers/expected.mjs';

const copy = loadCopy();
const site = makeSite();
after(() => site.close());

const H = copy.harbourPage;
const VIEWPORTS = [{ width: 1280, height: 800 }, { width: 375, height: 812 }];

for (const vp of VIEWPORTS) {
  test(`T24 [${vp.width}x${vp.height}] main#harbour-page visible text is exactly the 4.1 Harbour lines in order; only decoration [data-badge] "${H.badge}" (plan v2-6 4.4)`, async () => {
    const { page, context } = await site.open({ viewport: vp, path: '/harbour/' });
    try {
      await waitForJsReady(page, 5000).catch(() => {});
      const r = await page.evaluate(rootTextReport, { root: 'main#harbour-page', lines: HARBOUR_LINES, decorations: HARBOUR_DECORATIONS });
      const p = textProblems(r, '/harbour/');
      assert.deepEqual(p, [], p.join('\n'));
    } finally {
      await context.close();
    }
  });

  test(`T24 [${vp.width}x${vp.height}] [data-game-frame] has aspect ratio 16:9 (+/- 1%)`, async () => {
    const { page, context } = await site.open({ viewport: vp, path: '/harbour/' });
    try {
      const boxes = await page.evaluate(() => [...document.querySelectorAll('[data-game-frame]')].map((f) => { const b = f.getBoundingClientRect(); return { w: b.width, h: b.height }; }));
      assert.equal(boxes.length, 1, '[data-game-frame] count');
      const ratio = boxes[0].w / boxes[0].h / (16 / 9);
      assert.ok(boxes[0].h > 0 && Math.abs(ratio - 1) <= 0.01, `frame ${boxes[0].w} x ${boxes[0].h}: ratio / (16/9) = ${ratio}`);
    } finally {
      await context.close();
    }
  });
}

let cached;
function structure() {
  cached ??= (async () => {
    const { page, context } = await site.open({ path: '/harbour/' });
    try {
      // v21 (B plan 4.11 item 7): before scripts run the frame shows a non-clickable span; the launch button appears
      // after hydration. Wait for scripts (data-js-ready) and up to 10 s for the button; the checks below are unchanged.
      await waitForJsReady(page);
      await pollUntil(page, () => !!document.querySelector('[data-game-frame] button[data-action="launch"]'), null, { timeout: 10000 });
      return await page.evaluate((texts) => {
        const norm = window.__norm;
        const main = document.querySelector('main#harbour-page');
        const frame = document.querySelector('[data-game-frame]');
        const launchButtons = frame ? [...frame.querySelectorAll('button[data-action="launch"]')] : [];
        return {
          main: !!main,
          h1: main ? [...main.querySelectorAll('h1')].map((h) => norm(h.textContent)) : [],
          badges: main ? [...main.querySelectorAll('[data-badge]')].map((b) => ({ text: norm(b.textContent), hidden: b.getAttribute('aria-hidden') })) : [],
          frameInMain: !!(main && frame && main.contains(frame)),
          frameAnchors: frame ? frame.querySelectorAll('a').length : null,
          frameInteractive: frame ? [...frame.querySelectorAll('a, button, [tabindex], [role="button"], [role="link"]')].filter((e) => !launchButtons.includes(e)).map((e) => window.__path(e)) : null,
          frameTexts: frame ? [...frame.querySelectorAll('*')].map((e) => norm(e.textContent)) : [],
          launch: launchButtons.map((e) => ({ text: norm(e.textContent), big: e.classList.contains('big'), disabled: e.disabled || e.getAttribute('aria-disabled') === 'true' })),
          chibi: main ? [...main.querySelectorAll('button[data-chibi]')].map((b) => [b.getAttribute('data-chibi'), b.getAttribute('data-base')]) : [],
          absent: texts.filter((t) => document.body.textContent.includes(t)),
        };
      }, H.absent);
    } finally {
      await context.close();
    }
  })();
  return cached;
}

test('T24 structure: main#harbour-page, h1 "Harbour", one [data-badge] with aria-hidden="true" (plan v2-6 4.2)', async () => {
  const s = await structure();
  assert.ok(s.main, 'main#harbour-page not found');
  assert.deepEqual(s.h1, [H.heading]);
  assert.deepEqual(s.badges, [{ text: H.badge, hidden: 'true' }]);
});

test('T24 [data-game-frame] in main holds "CIC . Harbour", "Naval skirmish" and the status sentence, and exactly one enabled button[data-action="launch"] with class "big" and text "Launch"; no a and no other focusable/interactive element (naval game B plan 4.10 items 1 and 7)', async () => {
  const s = await structure();
  assert.ok(s.frameInMain, '[data-game-frame] not inside main#harbour-page');
  for (const t of [H.kicker, H.gameTitle, H.gameText, H.launch]) assert.ok(s.frameTexts.includes(t), `frame has no element with text ${JSON.stringify(t)}`);
  assert.equal(s.frameAnchors, 0, 'a elements inside [data-game-frame]');
  assert.deepEqual(s.frameInteractive, [], 'interactive elements inside [data-game-frame] other than the launch button');
  assert.deepEqual(s.launch, [{ text: H.launch, big: true, disabled: false }], 'button[data-action="launch"] inside the frame');
});

test('T24 main#harbour-page has button[data-chibi="captain"] with data-base "helm" and button[data-chibi="cardinal"] (plan v2-6 4.2, D13)', async () => {
  const s = await structure();
  assert.deepEqual(s.chibi.map((c) => c[0]).sort(), ['captain', 'cardinal']);
  assert.deepEqual(s.chibi.find((c) => c[0] === 'captain'), ['captain', 'helm']);
});

test('T24 before launch the page has no "How to play", "Your fleet" or "Best score" (rendered body text and out/harbour/index.html)', async () => {
  const s = await structure();
  assert.deepEqual(s.absent, []);
  requireOut();
  const f = path.join(OUT, 'harbour', 'index.html');
  assert.ok(fs.existsSync(f), 'out/harbour/index.html missing');
  const html = fs.readFileSync(f, 'utf8');
  assert.deepEqual(H.absent.filter((t) => html.includes(t)), []);
});
