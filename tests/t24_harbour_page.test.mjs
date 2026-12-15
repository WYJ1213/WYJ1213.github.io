// T24 Harbour page (plan v2-6 T24 row, 4.1, 4.2, 4.4).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeSite, loadCopy, OUT, requireOut, waitForJsReady } from './helpers/site.mjs';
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
      return await page.evaluate((texts) => {
        const norm = window.__norm;
        const main = document.querySelector('main#harbour-page');
        const frame = document.querySelector('[data-game-frame]');
        const launch = frame ? [...frame.querySelectorAll('[aria-disabled="true"]')] : [];
        return {
          main: !!main,
          h1: main ? [...main.querySelectorAll('h1')].map((h) => norm(h.textContent)) : [],
          badges: main ? [...main.querySelectorAll('[data-badge]')].map((b) => ({ text: norm(b.textContent), hidden: b.getAttribute('aria-hidden') })) : [],
          frameInMain: !!(main && frame && main.contains(frame)),
          frameInteractive: frame ? [...frame.querySelectorAll('a, button, [tabindex], [role="button"], [role="link"]')].map((e) => window.__path(e)) : null,
          frameTexts: frame ? [...frame.querySelectorAll('*')].map((e) => norm(e.textContent)) : [],
          launch: launch.map((e) => ({ tag: e.tagName.toLowerCase(), text: norm(e.textContent) })),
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

test('T24 [data-game-frame] in main holds "CIC . Harbour", "Naval skirmish", the building sentence and a <span aria-disabled="true"> with "Launch" and "coming soon"; it contains no a, button or other focusable/interactive element', async () => {
  const s = await structure();
  assert.ok(s.frameInMain, '[data-game-frame] not inside main#harbour-page');
  for (const t of [H.kicker, H.gameTitle, H.gameText, H.launch, H.comingSoon]) assert.ok(s.frameTexts.includes(t), `frame has no element with text ${JSON.stringify(t)}`);
  assert.deepEqual(s.frameInteractive, [], 'interactive elements inside [data-game-frame]');
  assert.equal(s.launch.length, 1, `[aria-disabled="true"] inside the frame: ${JSON.stringify(s.launch)}`);
  assert.equal(s.launch[0].tag, 'span');
  assert.ok(s.launch[0].text.includes(H.launch) && s.launch[0].text.includes(H.comingSoon), `aria-disabled span text ${JSON.stringify(s.launch[0].text)}`);
});

test('T24 main#harbour-page has button[data-chibi="captain"] with data-base "helm" and button[data-chibi="cardinal"] (plan v2-6 4.2, D13)', async () => {
  const s = await structure();
  assert.deepEqual(s.chibi.map((c) => c[0]).sort(), ['captain', 'cardinal']);
  assert.deepEqual(s.chibi.find((c) => c[0] === 'captain'), ['captain', 'helm']);
});

test('T24 the page has no "How to play", "Your fleet" or "Best score" (rendered body text and out/harbour/index.html)', async () => {
  const s = await structure();
  assert.deepEqual(s.absent, []);
  requireOut();
  const f = path.join(OUT, 'harbour', 'index.html');
  assert.ok(fs.existsSync(f), 'out/harbour/index.html missing');
  const html = fs.readFileSync(f, 'utf8');
  assert.deepEqual(H.absent.filter((t) => html.includes(t)), []);
});
