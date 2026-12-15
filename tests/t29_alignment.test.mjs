// T29 alignment (user 2026-12-15, real iPhone Safari: Off duty names sat about 13 px right of the character rings).
// Cause: `.crew figure { justify-items: center }` on a block container. Chrome honours justify-items in block layout,
// Safari (WebKit) does not, so the ring stayed at the left of each column there while the caption was centred.
// (1) 5 pages x the M3 device table (34 sizes) + 1280x800: no element whose computed display is block-level flow
//     (block, flow-root, list-item) sets justify-items to a non-default value, and no child of such an element sets
//     justify-self; these only work in some engines. Engine-independent, so it fails in Chrome on the old CSS.
// (2) home x the same sizes: every Off duty name (figcaption) is centred under its character (button) within 1 px.
import { test, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { makeSite, PAGES, FIVE_PAGES } from './helpers/site.mjs';

const site = makeSite();
after(() => site.close());

const DEVICE_TABLE = [
  [320, 568], [360, 800], [375, 667], [375, 812], [390, 844], [402, 874], [412, 915], [420, 912], [430, 932], [440, 956], [466, 678],
  [344, 882], [411, 900], [425, 949], [437, 944],
  [791, 820], [813, 747], [875, 971],
  [667, 375], [812, 375], [956, 440], [890, 626], [626, 890],
  [507, 1133], [744, 1133], [768, 1024], [820, 1180], [834, 1210], [1024, 1366], [1032, 1376],
  [1133, 744], [1180, 820], [1210, 834], [1376, 1032], [1280, 800],
].map(([width, height]) => ({ width, height }));
const vpName = (vp) => `${vp.width}x${vp.height}`;
const open = (path, viewport) => site.open({
  path, viewport,
  contextOptions: viewport.width < 1024 ? { isMobile: true, hasTouch: true, deviceScaleFactor: 3 } : { hasTouch: true },
});

const BLOCK_ALIGN_PROBE = () => {
  const flow = new Set(['block', 'flow-root', 'list-item']);
  const dflt = new Set(['normal', 'legacy', 'auto', 'stretch', 'legacy left', 'legacy right', 'legacy center']);
  const name = (el) => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.classList.length ? '.' + [...el.classList].join('.') : '');
  const out = [];
  for (const el of document.querySelectorAll('body *')) {
    const cs = getComputedStyle(el);
    if (!flow.has(cs.display)) continue;
    if (!dflt.has(cs.justifyItems)) out.push(`${name(el)} justify-items:${cs.justifyItems} on display:${cs.display}`);
    for (const ch of el.children) {
      const js = getComputedStyle(ch).justifySelf;
      if (!dflt.has(js)) out.push(`${name(ch)} justify-self:${js} inside display:${cs.display} ${name(el)}`);
    }
  }
  return out;
};

describe('T29 (1) no block-layout justify-items / justify-self', { concurrency: 8 }, () => {
  for (const key of FIVE_PAGES) {
    const path = PAGES[key].path;
    for (const vp of DEVICE_TABLE) {
      test(`T29 (1) [${path} ${vpName(vp)}] no justify-items/justify-self on block-level flow layout`, async () => {
        const { page, context } = await open(path, vp);
        try {
          const bad = await page.evaluate(BLOCK_ALIGN_PROBE);
          assert.deepEqual([...new Set(bad)], []);
        } finally { await context.close(); }
      });
    }
  }
});

describe('T29 (2) Off duty names centred under characters', { concurrency: 8 }, () => {
  for (const vp of DEVICE_TABLE) {
    test(`T29 (2) [/ ${vpName(vp)}] each Off duty name is centred under its character within 1 px`, async () => {
      const { page, context } = await open('/', vp);
      try {
        const rows = await page.evaluate(() => [...document.querySelectorAll('.crew figure')].map((f) => {
          const c = f.querySelector('button[data-chibi], .chibi').getBoundingClientRect();
          const cap = f.querySelector('figcaption').getBoundingClientRect();
          return { name: f.querySelector('figcaption').textContent.trim(), dx: (cap.left + cap.right) / 2 - (c.left + c.right) / 2, w: c.width };
        }));
        assert.ok(rows.length >= 7, `expected at least 7 crew figures, got ${rows.length}`);
        const off = rows.filter((r) => !(r.w > 0) || Math.abs(r.dx) > 1).map((r) => `${r.name}: dx=${r.dx.toFixed(1)} width=${r.w.toFixed(1)}`);
        assert.deepEqual(off, []);
      } finally { await context.close(); }
    });
  }
});
