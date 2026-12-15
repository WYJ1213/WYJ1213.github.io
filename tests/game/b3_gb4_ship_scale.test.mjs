// Stage B3, GB4 small-screen ship scale (B plan section 4.2 and section 5, 12:59 UTC addendum). ASCII-only.
// On the interaction subset (touch) and mouse 1280x800, in a started match: window.__naval.getRenderInfo() returns
// { unitPx, shipScale } with unitPx = canvas CSS width / 1600 and shipScale = min(1.8, max(1, 15 / (22 * unitPx))),
// both within 0.001. Then the viewport is changed (to another landscape size, so the match stays in `playing`) and
// the check is repeated; the values must follow the new canvas width (polled up to 3 s).
import { describe, it, test } from 'node:test';
import assert from 'node:assert/strict';
import { openDebug, closeAll, naval, sizeName, sleep } from './helpers/browser.mjs';
import { INTERACTION, SIZE_CONCURRENCY } from './helpers/devices.mjs';

const TOL = 0.001;
export const shipScaleFor = (unitPx) => Math.min(1.8, Math.max(1, 15 / (22 * unitPx)));

async function renderProblems(page, label) {
  const cssW = await page.evaluate(() => {
    const c = window.__gh.root().querySelector('canvas[data-naval-canvas]') || document.querySelector('canvas[data-naval-canvas]');
    return c ? c.getBoundingClientRect().width : null;
  });
  if (cssW === null) return [`${label}: canvas[data-naval-canvas] missing`];
  const info = await naval(page, 'getRenderInfo');
  if (!info || typeof info.unitPx !== 'number' || typeof info.shipScale !== 'number') return [`${label}: getRenderInfo() returned ${JSON.stringify(info)}`];
  const wantU = cssW / 1600;
  const wantS = shipScaleFor(wantU);
  const out = [];
  if (Math.abs(info.unitPx - wantU) > TOL) out.push(`${label}: unitPx ${info.unitPx}, canvas CSS width ${cssW} / 1600 = ${wantU.toFixed(5)}`);
  if (Math.abs(info.shipScale - wantS) > TOL) out.push(`${label}: shipScale ${info.shipScale}, formula gives ${wantS.toFixed(5)} (unitPx ${wantU.toFixed(5)})`);
  return out;
}

async function checkWithPoll(page, label) {
  const end = Date.now() + 3000;
  for (;;) {
    const last = await renderProblems(page, label);
    if (last.length === 0 || Date.now() > end) return last;
    await sleep(50);
  }
}

test('B3 GB4 helper: shipScale formula (pure) is 1.8 for tiny canvases, 1 at unitPx >= 15/22, continuous in between', () => {
  assert.equal(shipScaleFor(0.2), 1.8);
  assert.equal(shipScaleFor(0.8), 1);
  assert.ok(Math.abs(shipScaleFor(15 / 22) - 1) < 1e-12);
  for (let u = 0.1; u < 1.5; u += 0.01) {
    const k = shipScaleFor(u);
    assert.ok(k >= 1 && k <= 1.8 && Math.abs(shipScaleFor(u + 1e-6) - k) < 1e-4, `u ${u}`);
  }
  assert.ok(Math.abs(shipScaleFor(0.5) - 15 / 11) < 1e-12);
});

describe('B3 GB4 getRenderInfo on the touch interaction subset and mouse 1280x800', { concurrency: SIZE_CONCURRENCY }, () => {
  const cases = [
    ...INTERACTION.map((size, i) => ({ size, touch: true, next: INTERACTION[(i + 3) % INTERACTION.length] })),
    { size: { width: 1280, height: 800 }, touch: false, next: { width: 1024, height: 640 } },
  ];
  for (const c of cases) {
    it(`B3 GB4 [${sizeName(c.size)} ${c.touch ? 'touch' : 'mouse'}] unitPx = canvas CSS width / 1600, shipScale = min(1.8, max(1, 15 / (22 unitPx))); again after resizing to ${sizeName(c.next)}`, async () => {
      const { page, context } = await openDebug({ seed: 5, ship: 'DD' }, { size: c.size, touch: c.touch });
      try {
        const problems = await checkWithPoll(page, sizeName(c.size));
        await page.setViewportSize(c.next);
        problems.push(...(await checkWithPoll(page, `after resize to ${sizeName(c.next)}`)));
        const phase = await page.evaluate(() => window.__gh.phase());
        if (phase !== 'playing') problems.push(`phase after a landscape resize: ${phase}`);
        assert.deepEqual(problems, []);
      } finally {
        await closeAll(context);
      }
    });
  }
});
