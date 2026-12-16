// T30 game guard (the nav auto-hide plan row N7; coordinator 2026-12-15: the game frame in play must never be covered
// by the nav). Test build (out-naval-test/, `npm run build:naval-test`), /harbour/?launch=1&debug=1, via the game
// helpers. Mouse sizes 1280x800, 1440x900, 1024x768, 1920x1080; touch landscape sizes 812x375, 667x375, 956x440,
// 1180x820, 1366x1024. In each of the phases playing, paused, menu, at scroll positions top / middle / end and after
// scrolling up 80 px from the end and from the middle:
//   - no point of a 9x7 grid over the visible part of [data-naval-game] hit-tests to the nav;
//   - when the game is not fullscreen, the visible nav box does not intersect the visible game box;
//   - N7: the nav moves with the page (its top equals its top at scrollY 0 minus scrollY, within 1 px).
// Review 1: production build, 1280x800 mouse, 812x375 and 390x844 touch: scroll down (nav hides), scroll up 80 px
// to the end, then up 80 px (when the page scrolls at least nav bottom + 90 px the nav must now float at the top:
// sticky, top 0..24), then click Launch (Playwright scrolls the button into view): once [data-naval-game] exists, the same three checks hold at the current scroll
// position, at the end and after scrolling up 80 px.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDebug, openGame, closeAll, waitPhase, rootFocus, sizeName, pollUntil } from './game/helpers/browser.mjs';
import { clicks, ACT } from './game/helpers/menu.mjs';

const SIZES = [
  ...[[1280, 800], [1440, 900], [1024, 768], [1920, 1080]].map(([width, height]) => ({ size: { width, height }, touch: false })),
  ...[[812, 375], [667, 375], [956, 440], [1180, 820], [1366, 1024]].map(([width, height]) => ({ size: { width, height }, touch: true })),
];

const scrollSteps = (page, to, step = 10) => page.evaluate(async ([to, step]) => {
  const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
  const max = document.documentElement.scrollHeight - innerHeight;
  to = Math.max(0, Math.min(max, to));
  let y = scrollY;
  while (Math.abs(to - y) > 0.5) {
    y = to > y ? Math.min(to, y + step) : Math.max(to, y - step);
    window.scrollTo({ top: y, left: 0, behavior: 'instant' });
    await frame(); await frame();
  }
  await frame(); await frame();
  return scrollY;
}, [to, step]);

const PROBE = () => {
  const nav = document.querySelector('nav[data-nav]');
  const g = document.querySelector('[data-naval-game]');
  const n = nav.getBoundingClientRect();
  const r = g.getBoundingClientRect();
  const v = { l: Math.max(0, r.left), t: Math.max(0, r.top), r: Math.min(innerWidth, r.right), b: Math.min(innerHeight, r.bottom) };
  const navVisible = nav.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
  const ix = Math.max(0, Math.min(n.right, v.r) - Math.max(n.left, v.l));
  const iy = Math.max(0, Math.min(n.bottom, v.b) - Math.max(n.top, v.t));
  const hits = [];
  if (v.r > v.l && v.b > v.t) {
    for (let i = 0; i < 9; i++) for (let j = 0; j < 7; j++) {
      const x = v.l + (v.r - v.l) * (i + 0.5) / 9;
      const y = v.t + (v.b - v.t) * (j + 0.5) / 7;
      const h = document.elementFromPoint(x, y);
      if (h && nav.contains(h)) hits.push(`${x.toFixed(0)},${y.toFixed(0)}`);
    }
  }
  return {
    y: scrollY, max: document.documentElement.scrollHeight - innerHeight, navTop: n.top, navBottom: n.bottom,
    area: navVisible ? ix * iy : 0, hits, fullscreen: g.getAttribute('data-fullscreen'), phase: g.getAttribute('data-phase'),
  };
};

async function checkPhase(page, label, top0, problems) {
  const at = async (what) => {
    await page.waitForTimeout(450);
    const p = await page.evaluate(PROBE);
    const tag = `${label} ${what} (phase ${p.phase}, fullscreen ${p.fullscreen}, scrollY ${p.y.toFixed(0)}/${p.max.toFixed(0)})`;
    if (p.hits.length) problems.push(`${tag}: nav hit-tests at ${p.hits.length} grid points of the game, e.g. ${p.hits.slice(0, 3).join(' ')}`);
    if (p.fullscreen !== 'true' && p.area > 0.5) problems.push(`${tag}: nav box overlaps the visible game box by ${p.area.toFixed(0)} px^2 (nav ${p.navTop.toFixed(0)}..${p.navBottom.toFixed(0)})`);
    if (Math.abs(p.navTop - (top0 - p.y)) > 1) problems.push(`${tag}: N7 nav top ${p.navTop.toFixed(1)}, expected ${(top0 - p.y).toFixed(1)} (moves with the page)`);
    return p;
  };
  await scrollSteps(page, 0, 40);
  await at('top');
  const max = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  if (max <= 0) return;
  const mid = await scrollSteps(page, max / 2);
  await at('middle');
  await scrollSteps(page, mid - 80);
  await at('middle, then up 80 px');
  const end = await scrollSteps(page, max);
  await at('end');
  await scrollSteps(page, end - 80);
  await at('end, then up 80 px');
}

for (const { size, touch } of SIZES) {
  test(`T30 game [/harbour/ ${sizeName(size)} ${touch ? 'touch' : 'mouse'}] playing, paused and menu: the nav never covers the game and moves with the page (N7)`, async () => {
    const { page, context } = await openDebug({ seed: 1, ship: 'DD' }, { size, touch }, 'playing');
    try {
      const problems = [];
      await scrollSteps(page, 0, 40);
      const top0 = await page.evaluate(() => document.querySelector('nav[data-nav]').getBoundingClientRect().top);
      await checkPhase(page, 'playing', top0, problems);
      await rootFocus(page);
      await page.keyboard.press('Escape');
      await waitPhase(page, 'paused', 3000);
      await checkPhase(page, 'paused', top0, problems);
      await clicks(page, [`[data-pause] ${ACT('quit')}`]);
      await waitPhase(page, 'menu', 3000);
      await checkPhase(page, 'menu', top0, problems);
      assert.deepEqual(problems, []);
    } finally { await closeAll(context); }
  });
}

for (const { size, touch } of [{ size: { width: 1280, height: 800 }, touch: false }, { size: { width: 812, height: 375 }, touch: true }, { size: { width: 390, height: 844 }, touch: true }]) {
  test(`T30 game [/harbour/ production ${sizeName(size)} ${touch ? 'touch' : 'mouse'}] scroll, show the nav, then Launch: the nav stops floating and never covers the game (N7)`, async (t) => {
    const { page, context } = await openGame({ prod: true, size, touch });
    try {
      const problems = [];
      const top0 = await page.evaluate(() => document.querySelector('nav[data-nav]').getBoundingClientRect().top);
      const nb = await page.evaluate(() => document.querySelector('nav[data-nav]').getBoundingClientRect().bottom);
      const y = await scrollSteps(page, 1e6);
      if (y >= nb + 90) {
        await scrollSteps(page, y - 80);
        await page.waitForTimeout(300);
        const pre = await page.evaluate(() => {
          const nav = document.querySelector('nav[data-nav]');
          const r = nav.getBoundingClientRect();
          return { pos: getComputedStyle(nav).position, top: r.top, y: scrollY };
        });
        assert.ok(pre.pos === 'sticky' && pre.top >= -0.5 && pre.top <= 24, `precondition: before Launch the nav floats at the top (position ${pre.pos}, top ${pre.top.toFixed(1)}, scrollY ${pre.y.toFixed(0)})`);
      } else {
        t.diagnostic(`page scrolls only ${y.toFixed(0)} px: the floating-nav precondition is not applicable`);
      }
      await page.locator('button[data-action="launch"]').click({ timeout: 5000 });
      const ok = await pollUntil(page, () => !!document.querySelector('[data-naval-game]'), null, { timeout: 10000 });
      assert.ok(ok, '[data-naval-game] did not appear after Launch');
      const at = async (what) => {
        await page.waitForTimeout(450);
        const p = await page.evaluate(PROBE);
        const tag = `${what} (phase ${p.phase}, fullscreen ${p.fullscreen}, scrollY ${p.y.toFixed(0)}/${p.max.toFixed(0)})`;
        if (p.hits.length) problems.push(`${tag}: nav hit-tests at ${p.hits.length} grid points of the game`);
        if (p.fullscreen !== 'true' && p.area > 0.5) problems.push(`${tag}: nav box overlaps the visible game box by ${p.area.toFixed(0)} px^2`);
        if (Math.abs(p.navTop - (top0 - p.y)) > 1) problems.push(`${tag}: N7 nav top ${p.navTop.toFixed(1)}, expected ${(top0 - p.y).toFixed(1)}`);
      };
      await at('right after Launch');
      const end = await scrollSteps(page, 1e6);
      await at('end');
      await scrollSteps(page, end - 80);
      await at('end, then up 80 px');
      assert.deepEqual(problems, []);
    } finally { await closeAll(context); }
  });
}
