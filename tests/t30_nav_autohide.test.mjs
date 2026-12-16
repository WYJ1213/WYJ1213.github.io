// T30 nav bar hides on scroll down and comes back on scroll up (user 2026-12-15: "don't make visitors go back to the
// top of the page to change pages"; option 2 chosen). Plan: the nav auto-hide plan (plans folder, outside the repo), rows N1-N6 and N8.
// (1) 5 pages x the T29 device table (34 phone/tablet sizes + 1280x800):
//     N1 at scrollY 0 the nav sits at its usual place: top 20 px (12 px when the viewport is 660 px wide or less).
//     When the page can scroll at least (nav bottom + 90 px):
//     N2 scrolling down (10 px steps) to nav bottom + 400 px (or the end) moves the whole nav above the viewport
//        (rect.bottom <= 0) and the top strip of the viewport does not hit it;
//     N3 scrolling up 80 px brings it back: 0 <= rect.top <= 24, fully inside the viewport, every nav link hit-testable
//        at its centre; scrolling down 200 px again (when possible) hides it again; scrolling back to 0 restores N1
//        (same top and height as at the start, within 1 px).
//     N8 no horizontal scroll at the end of each phase.
// (2) 1280x800 and 375x812, home: N4 after hiding, Tab moves focus into the nav and the nav shows (focused link
//     inside the viewport) without scrolling the page (review 1); N4c with a nav link focused, scrolling down 300 px
//     does not leave that link off screen; N4b Shift+Tab back from the end of the page: no focused element overlaps
//     the nav; N10 reload at scrollY 1500: no animation frame shows the nav while scrollY >= 600; N9 JavaScript off:
//     the nav is static; N5b on /resume/ click (1280) or tap (375) Home, then scroll the home page to 1000: hidden;
//     N5c (review 3) the same page change, then PageDown x4 from 800: still hidden, and focus is not left in the nav;
//     N5d keyboard Tab to Home + Enter: scrollY 0, focus inside main (not in the nav), next Tab inside main, scrolling
//     down hides the nav; N5 after showing mid-page, clicking Resume opens /resume/ at scrollY 0 with the nav at N1.
// (3) N6 1280x800 and 375x812, home, reduced motion: every transition-duration on the nav is 0.
import { test, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { makeSite, PAGES, FIVE_PAGES, pollUntil } from './helpers/site.mjs';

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
const open = (path, viewport, extra = {}) => site.open({
  path, viewport,
  contextOptions: { ...(viewport.width < 1024 ? { isMobile: true, hasTouch: true, deviceScaleFactor: 3 } : { hasTouch: true }), ...extra },
});
const naturalTop = (vp) => (vp.width <= 660 ? 12 : 20);

// Scroll from the current position to `to` in `step` px steps, two animation frames per step (scroll events fire).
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

const STATE = () => {
  const nav = document.querySelector('nav[data-nav]');
  const r = nav.getBoundingClientRect();
  const inNav = (x, y) => { const h = document.elementFromPoint(x, y); return !!h && nav.contains(h); };
  const strip = [[innerWidth / 2, 2], [12, 2], [innerWidth - 12, 2], [innerWidth / 2, 30]];
  const links = [...nav.querySelectorAll('a')].map((a) => {
    const b = a.getBoundingClientRect();
    const h = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
    return { href: a.getAttribute('href'), hit: !!h && (h === a || a.contains(h)) };
  });
  return {
    y: scrollY, max: document.documentElement.scrollHeight - innerHeight, ih: innerHeight, iw: innerWidth,
    top: r.top, bottom: r.bottom, height: r.height,
    stripHits: strip.filter(([x, y]) => inNav(x, y)).length,
    links, sw: document.documentElement.scrollWidth,
  };
};
const read = (page) => page.evaluate(STATE);
const hidden = (s) => s.bottom <= 0.5 && s.stripHits === 0;
const shown = (s) => s.top >= -0.5 && s.top <= 24 && s.bottom <= s.ih + 0.5 && s.links.every((l) => l.hit);
const fmt = (s) => `scrollY ${s.y.toFixed(0)}/${s.max.toFixed(0)}, nav top ${s.top.toFixed(1)} bottom ${s.bottom.toFixed(1)}, strip hits ${s.stripHits}, links not hit: ${s.links.filter((l) => !l.hit).map((l) => l.href).join(' ') || 'none'}`;
async function waitFor(page, pred, timeout = 1500) {
  const t0 = Date.now();
  let s;
  for (;;) {
    s = await read(page);
    if (pred(s) || Date.now() - t0 > timeout) return s;
    await new Promise((r) => setTimeout(r, 50));
  }
}

describe('T30 (1) nav hides on scroll down, shows on scroll up', { concurrency: 8 }, () => {
  for (const key of FIVE_PAGES) {
    const path = PAGES[key].path;
    for (const vp of DEVICE_TABLE) {
      test(`T30 (1) [${path} ${vpName(vp)}] N1 nav at top ${naturalTop(vp)} px; N2 hidden after scrolling down; N3 back after scrolling up 80 px, hidden again on scroll down, N1 again at 0; N8 no horizontal scroll`, async (t) => {
        const { page, context } = await open(path, vp);
        try {
          const s0 = await read(page);
          assert.ok(Math.abs(s0.top - naturalTop(vp)) <= 1, `N1 at load: ${fmt(s0)}`);
          assert.ok(s0.sw <= s0.iw, `N8 at load: scrollWidth ${s0.sw} > ${s0.iw}`);
          if (s0.max < s0.bottom + 90) {
            t.diagnostic(`page scrolls only ${s0.max.toFixed(0)} px (nav bottom ${s0.bottom.toFixed(0)}): N2/N3 not applicable`);
            await scrollSteps(page, s0.max);
            const s = await read(page);
            assert.ok(s.sw <= s.iw, `N8: scrollWidth ${s.sw} > ${s.iw}`);
            return;
          }
          const down = await scrollSteps(page, s0.bottom + 400);
          const s1 = await waitFor(page, hidden);
          assert.ok(hidden(s1), `N2 after scrolling down to ${down}: ${fmt(s1)}`);
          assert.ok(s1.sw <= s1.iw, `N8 hidden: scrollWidth ${s1.sw} > ${s1.iw}`);
          await scrollSteps(page, down - 80);
          const s2 = await waitFor(page, shown);
          assert.ok(shown(s2), `N3 after scrolling up 80 px: ${fmt(s2)}`);
          assert.ok(s2.sw <= s2.iw, `N8 shown: scrollWidth ${s2.sw} > ${s2.iw}`);
          if (s2.max - s2.y >= 200) {
            await scrollSteps(page, s2.y + 200);
            const s3 = await waitFor(page, hidden);
            assert.ok(hidden(s3), `N2 again after scrolling down 200 px: ${fmt(s3)}`);
          }
          await scrollSteps(page, 0, 40);
          const s4 = await waitFor(page, (s) => Math.abs(s.top - s0.top) <= 1 && Math.abs(s.height - s0.height) <= 1);
          assert.ok(Math.abs(s4.top - s0.top) <= 1 && Math.abs(s4.height - s0.height) <= 1, `N1 back at 0: start top ${s0.top.toFixed(1)} height ${s0.height.toFixed(1)}; now top ${s4.top.toFixed(1)} height ${s4.height.toFixed(1)}`);
        } finally { await context.close(); }
      });
    }
  }
});

const TWO = [{ width: 1280, height: 800 }, { width: 375, height: 812 }];

describe('T30 (2) keyboard and page change', { concurrency: 4 }, () => {
  for (const vp of TWO) {
    test(`T30 (2) [/ ${vpName(vp)}] N4 Tab into the hidden nav shows it`, async () => {
      const { page, context } = await open('/', vp);
      try {
        const s0 = await read(page);
        await scrollSteps(page, s0.bottom + 400);
        const s1 = await waitFor(page, hidden);
        assert.ok(hidden(s1), `hidden first: ${fmt(s1)}`);
        await page.evaluate(() => { if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); });
        const yBefore = await page.evaluate(() => scrollY);
        await page.keyboard.press('Tab');
        const inNav = await page.evaluate(() => !!document.activeElement && !!document.activeElement.closest('nav[data-nav]'));
        assert.ok(inNav, `Tab did not move focus into the nav (focus on ${await page.evaluate(() => document.activeElement && document.activeElement.outerHTML.slice(0, 80))})`);
        const ok = await pollUntil(page, () => {
          const nav = document.querySelector('nav[data-nav]').getBoundingClientRect();
          const f = document.activeElement.getBoundingClientRect();
          return nav.top >= -0.5 && f.top >= 0 && f.bottom <= innerHeight;
        }, null, { timeout: 1500 });
        assert.ok(ok, `N4 focused nav link not shown: ${fmt(await read(page))}`);
        await page.waitForTimeout(300);
        const yAfter = await page.evaluate(() => scrollY);
        assert.ok(Math.abs(yAfter - yBefore) <= 1, `N4 Tab into the hidden nav scrolled the page from ${yBefore} to ${yAfter}`);
        // N4c: while a nav link has keyboard focus, scrolling down does not hide the focused link.
        await scrollSteps(page, yAfter + 300);
        await page.waitForTimeout(300);
        const c = await page.evaluate(() => {
          const a = document.activeElement;
          const r = a.getBoundingClientRect();
          return { inNav: !!a.closest('nav[data-nav]'), top: r.top, bottom: r.bottom, ih: innerHeight, y: scrollY };
        });
        assert.ok(!c.inNav || (c.top >= -0.5 && c.bottom <= c.ih + 0.5), `N4c focus stays on a nav link at top ${c.top.toFixed(1)} bottom ${c.bottom.toFixed(1)} (scrollY ${c.y}) but the link is off screen`);
      } finally { await context.close(); }
    });

    test(`T30 (2) [/ ${vpName(vp)}] N4b Shift+Tab back from the end of the page: no focused element is covered by the nav`, async () => {
      const { page, context } = await open('/', vp);
      try {
        await scrollSteps(page, 1e6, 40);
        await page.evaluate(() => { if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); });
        const covered = [];
        let steps = 0;
        for (; steps < 80; steps++) {
          await page.keyboard.press('Shift+Tab');
          await page.waitForTimeout(260);
          const r = await page.evaluate(() => {
            const a = document.activeElement;
            if (!a || a === document.body) return { none: true };
            const nav = document.querySelector('nav[data-nav]');
            if (nav.contains(a)) return { inNav: true };
            const f = a.getBoundingClientRect();
            const n = nav.getBoundingClientRect();
            const ix = Math.max(0, Math.min(f.right, n.right) - Math.max(f.left, n.left));
            const iy = Math.max(0, Math.min(f.bottom, n.bottom) - Math.max(f.top, n.top));
            const label = (a.getAttribute('aria-label') || a.textContent || a.tagName).trim().slice(0, 40);
            return { label, area: ix * iy, ftop: f.top, fbottom: f.bottom, ntop: n.top, nbottom: n.bottom, y: scrollY };
          });
          if (r.none) continue;
          if (r.inNav) break;
          if (r.area > 1) covered.push(`${r.label}: element ${r.ftop.toFixed(0)}..${r.fbottom.toFixed(0)}, nav ${r.ntop.toFixed(0)}..${r.nbottom.toFixed(0)}, scrollY ${r.y.toFixed(0)}`);
        }
        assert.ok(steps < 80, 'Shift+Tab did not reach the nav within 80 presses');
        assert.deepEqual(covered, []);
      } finally { await context.close(); }
    });

    test(`T30 (2) [/ ${vpName(vp)}] N10 reload in the middle of the page: the nav never shows while the page is restored below the top`, async () => {
      const { page, context } = await open('/', vp);
      try {
        await scrollSteps(page, 1500, 50);
        await context.addInitScript(() => {
          window.__navLog = [];
          const t0 = performance.now();
          const tick = () => {
            const nav = document.querySelector('nav[data-nav]');
            if (nav) { const r = nav.getBoundingClientRect(); window.__navLog.push({ t: Math.round(performance.now() - t0), y: scrollY, top: r.top, bottom: r.bottom }); }
            if (performance.now() - t0 < 1500) requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        });
        await page.reload({ waitUntil: 'load' });
        await page.waitForTimeout(1700);
        const log = await page.evaluate(() => window.__navLog);
        const last = log[log.length - 1];
        assert.ok(last && last.y >= 600, `scroll position was not restored after reload (last frame ${JSON.stringify(last)})`);
        const seen = log.filter((f) => f.y >= 600 && f.bottom > 0.5);
        assert.deepEqual(seen.map((f) => `${f.t}ms y${f.y} nav ${f.top.toFixed(0)}..${f.bottom.toFixed(0)}`), []);
      } finally { await context.close(); }
    });

    test(`T30 (2) [/ ${vpName(vp)}] N9 without JavaScript the nav is static (not sticky, not fixed)`, async () => {
      const { page, context } = await site.open({ path: '/', viewport: vp, javaScriptEnabled: false });
      try {
        const pos = await page.evaluate(() => getComputedStyle(document.querySelector('nav[data-nav]')).position);
        assert.ok(pos === 'static' || pos === 'relative', `nav position ${pos}`);
      } finally { await context.close(); }
    });

    test(`T30 (2) [/ ${vpName(vp)}] N5 show mid-page, click Resume: /resume/ at top with the nav in place`, async () => {
      const { page, context } = await open('/', vp);
      try {
        const s0 = await read(page);
        const down = await scrollSteps(page, s0.bottom + 400);
        await waitFor(page, hidden);
        await scrollSteps(page, down - 80);
        const s2 = await waitFor(page, shown);
        assert.ok(shown(s2), `shown first: ${fmt(s2)}`);
        await page.locator('nav[data-nav] a[data-nav-link="resume"]').click();
        await page.waitForURL(/\/resume\/$/, { timeout: 5000 });
        const s3 = await waitFor(page, (s) => s.y === 0 && Math.abs(s.top - naturalTop(vp)) <= 1, 3000);
        assert.ok(s3.y === 0 && Math.abs(s3.top - naturalTop(vp)) <= 1, `N5 on /resume/: ${fmt(s3)}`);
      } finally { await context.close(); }
    });

    test(`T30 (2) [/resume/ ${vpName(vp)}] N5b ${vp.width < 1024 ? 'tap' : 'click'} Home in the nav, then scroll the new page down: the nav hides (the clicked link keeps no hold on it)`, async () => {
      const { page, context } = await open('/resume/', vp);
      try {
        const link = page.locator('nav[data-nav] a[data-nav-link="home"]');
        if (vp.width < 1024) await link.tap(); else await link.click();
        await page.waitForURL((u) => new URL(u).pathname === '/', { timeout: 5000 });
        await waitFor(page, (s) => s.y === 0, 3000);
        await page.waitForTimeout(300);
        await scrollSteps(page, 1000);
        const s = await waitFor(page, hidden);
        assert.ok(hidden(s), `N5b after the page change and scrolling down: ${fmt(s)}`);
      } finally { await context.close(); }
    });

    test(`T30 (2) [/resume/ ${vpName(vp)}] N5c ${vp.width < 1024 ? 'tap' : 'click'} Home, then page down with the keyboard (PageDown x4): the nav stays hidden; focus is no longer in the nav`, async () => {
      const { page, context } = await open('/resume/', vp);
      try {
        const link = page.locator('nav[data-nav] a[data-nav-link="home"]');
        if (vp.width < 1024) await link.tap(); else await link.click();
        await page.waitForURL((u) => new URL(u).pathname === '/', { timeout: 5000 });
        await waitFor(page, (s) => s.y === 0, 3000);
        await page.waitForTimeout(300);
        const inNav = await page.evaluate(() => !!document.activeElement && !!document.activeElement.closest('nav[data-nav]'));
        assert.equal(inNav, false, 'after the page change, focus is still on a nav link');
        await scrollSteps(page, 800);
        const s1 = await waitFor(page, hidden);
        assert.ok(hidden(s1), `hidden at 800 first: ${fmt(s1)}`);
        for (let i = 0; i < 4; i++) { await page.keyboard.press('PageDown'); await page.waitForTimeout(200); }
        const s2 = await waitFor(page, hidden);
        assert.ok(hidden(s2), `N5c after PageDown x4: ${fmt(s2)}`);
      } finally { await context.close(); }
    });

    test(`T30 (2) [/resume/ ${vpName(vp)}] N5d keyboard: Tab to Home, Enter: the new page starts at the top, focus moves into main (not left in the nav), the next Tab lands after the nav, and scrolling down hides the nav`, async () => {
      const { page, context } = await open('/resume/', vp);
      try {
        let ok = false;
        for (let i = 0; i < 6 && !ok; i++) {
          await page.keyboard.press('Tab');
          ok = await page.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-nav-link') === 'home');
        }
        assert.ok(ok, 'Tab did not reach the Home link within 6 presses');
        await page.keyboard.press('Enter');
        await page.waitForURL((u) => new URL(u).pathname === '/', { timeout: 5000 });
        const s0 = await waitFor(page, (s) => s.y === 0, 3000);
        assert.equal(s0.y, 0, 'scrollY after the page change');
        const okFocus = await pollUntil(page, () => { const a = document.activeElement; return !!a && !a.closest('nav[data-nav]') && !!a.closest('main'); }, null, { timeout: 2000 });
        const where = await page.evaluate(() => document.activeElement ? document.activeElement.outerHTML.slice(0, 80) : 'none');
        assert.ok(okFocus, `focus after the page change: ${where}`);
        await page.keyboard.press('Tab');
        const next = await page.evaluate(() => { const a = document.activeElement; return { inNav: !!a.closest('nav[data-nav]'), inMain: !!a.closest('main'), html: a.outerHTML.slice(0, 80) }; });
        assert.ok(!next.inNav && next.inMain, `the next Tab went to ${next.html}`);
        await scrollSteps(page, 1000);
        const s1 = await waitFor(page, hidden);
        assert.ok(hidden(s1), `N5d after scrolling down: ${fmt(s1)}`);
      } finally { await context.close(); }
    });

    test(`T30 (3) [/ ${vpName(vp)}] N6 reduced motion: no transition on the nav`, async () => {
      const { page, context } = await open('/', vp, { reducedMotion: 'reduce' });
      try {
        const s0 = await read(page);
        await scrollSteps(page, s0.bottom + 400);
        const d = await page.evaluate(() => {
          const cs = getComputedStyle(document.querySelector('nav[data-nav]'));
          return { dur: cs.transitionDuration, prop: cs.transitionProperty };
        });
        const secs = d.dur.split(',').map((x) => parseFloat(x) * (x.trim().endsWith('ms') ? 0.001 : 1));
        assert.ok(secs.every((x) => x <= 0.001), `nav transition-duration ${d.dur} (${d.prop})`);
      } finally { await context.close(); }
    });
  }
});
