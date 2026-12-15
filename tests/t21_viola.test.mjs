// T21 viola cursor (plan v2-6 T21 row; D14). Home page.
// Desktop: 1280x800, hasTouch false: exactly one svg[data-viola][aria-hidden="true"] with pointer-events none; after
// the mouse rests at (600, 400) for 1 s its box top-left is within 8 px (Euclidean) of (614, 416).
// Mobile (hasTouch, isMobile) and reduced motion: no svg[data-viola].
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { makeSite, waitForJsReady, sleep } from './helpers/site.mjs';

const site = makeSite();
after(() => site.close());

const violas = (page) => page.evaluate(() => [...document.querySelectorAll('svg[data-viola]')].map((s) => {
  const b = s.getBoundingClientRect();
  return { hidden: s.getAttribute('aria-hidden'), pe: getComputedStyle(s).pointerEvents, left: b.left, top: b.top };
}));

test('T21 [/ 1280x800 hasTouch false] exactly one svg[data-viola][aria-hidden="true"], pointer-events none; mouse at (600, 400) for 1 s -> box top-left within 8 px of (614, 416)', async () => {
  const { page, context } = await site.open({ contextOptions: { hasTouch: false } });
  try {
    await waitForJsReady(page);
    const v0 = await violas(page);
    assert.equal(v0.length, 1, `svg[data-viola] count ${v0.length}`);
    assert.equal(v0[0].hidden, 'true', 'aria-hidden');
    assert.equal(v0[0].pe, 'none', 'pointer-events');
    await page.mouse.move(300, 200);
    await page.mouse.move(600, 400, { steps: 10 });
    await sleep(1000);
    const v1 = await violas(page);
    assert.equal(v1.length, 1, `svg[data-viola] count after moving ${v1.length}`);
    const d = Math.hypot(v1[0].left - 614, v1[0].top - 416);
    assert.ok(d <= 8, `top-left (${v1[0].left.toFixed(1)}, ${v1[0].top.toFixed(1)}) is ${d.toFixed(1)} px from (614, 416)`);
  } finally {
    await context.close();
  }
});

for (const [name, opts] of [
  ['mobile 375x812 hasTouch isMobile', { viewport: { width: 375, height: 812 }, contextOptions: { hasTouch: true, isMobile: true } }],
  ['1280x800 reduced motion', { contextOptions: { reducedMotion: 'reduce' } }],
]) {
  test(`T21 [/ ${name}] no svg[data-viola]`, async () => {
    const { page, context } = await site.open(opts);
    try {
      await waitForJsReady(page);
      if (!opts.contextOptions.hasTouch) { await page.mouse.move(600, 400, { steps: 5 }); }
      await sleep(500);
      const v = await violas(page);
      assert.equal(v.length, 0, `svg[data-viola] count ${v.length}`);
    } finally {
      await context.close();
    }
  });
}

// Review rows R4 and R5 (plan v2-6, D14). Opacity is the product of the computed opacity of svg[data-viola] and its
// ancestors (what the user sees); the angle is read from the computed transform of svg[data-viola] itself.
const violaState = (page) => page.evaluate(() => {
  const s = document.querySelector('svg[data-viola]');
  if (!s) return null;
  let o = 1;
  for (let e = s; e; e = e.parentElement) o *= Number(getComputedStyle(e).opacity);
  const t = getComputedStyle(s).transform;
  let angle = 0;
  const m = /^matrix\(([^)]+)\)$/.exec(t) || /^matrix3d\(([^)]+)\)$/.exec(t);
  if (m) { const v = m[1].split(',').map(Number); angle = Math.atan2(v[1], v[0]) * 180 / Math.PI; }
  return { opacity: o, transform: t, angle };
});

test('T21 (R4) [/ 1280x800] before any mouse movement the viola has opacity 0, and a pointermove with pointerType "touch" keeps it at 0', async () => {
  const { page, context } = await site.open({ contextOptions: { hasTouch: false } });
  try {
    await waitForJsReady(page);
    const s0 = await violaState(page);
    assert.ok(s0, 'no svg[data-viola]');
    assert.ok(s0.opacity === 0, `opacity before any movement ${s0.opacity}`);
    await page.evaluate(() => {
      const t = document.elementFromPoint(300, 300) || document.body;
      for (const [x, y] of [[300, 300], [320, 310], [340, 320]]) {
        t.dispatchEvent(new PointerEvent('pointermove', { pointerType: 'touch', pointerId: 2, isPrimary: true, clientX: x, clientY: y, bubbles: true, composed: true }));
      }
    });
    await sleep(600);
    const s1 = await violaState(page);
    assert.ok(s1.opacity === 0, `opacity after touch pointermove ${s1.opacity}`);
  } finally {
    await context.close();
  }
});

test('T21 (R5) [/ 1280x800] at rest after 1 s opacity >= 0.9 and angle 18 deg (D14); during a fast move to the right the angle is not 18 deg; 500 ms after the mouse leaves the window opacity is 0', async () => {
  const { page, context } = await site.open({ contextOptions: { hasTouch: false } });
  try {
    await waitForJsReady(page);
    await page.mouse.move(300, 400);
    await page.mouse.move(600, 400, { steps: 10 });
    await sleep(1000);
    const rest = await violaState(page);
    assert.ok(rest.opacity >= 0.9, `opacity at rest ${rest.opacity}`);
    assert.ok(Math.abs(rest.angle - 18) <= 1, `angle at rest ${rest.angle.toFixed(1)} (transform ${rest.transform}), D14 says 18 deg`);
    await page.mouse.move(1150, 400, { steps: 3 });
    let maxDev = 0;
    const samples = [];
    for (let k = 0; k < 6; k++) {
      const s = await violaState(page);
      samples.push(s.angle.toFixed(1));
      maxDev = Math.max(maxDev, Math.abs(s.angle - 18));
      await sleep(16);
    }
    assert.ok(maxDev > 1, `angle stayed at 18 deg while moving right: ${samples.join(', ')}`);
    await sleep(1000);
    await page.mouse.move(-20, -20, { steps: 5 });
    await sleep(500);
    const out = await violaState(page);
    assert.ok(out.opacity === 0, `opacity 500 ms after the mouse left the window ${out.opacity}`);
  } finally {
    await context.close();
  }
});
