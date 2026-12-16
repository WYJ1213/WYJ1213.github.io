// T31 nav auto-hide works before the page has finished loading (plan: "nav bar does not wait for load", v2 revision,
// 2026-12-16). Every image request (request.resourceType() === 'image') is held: never answered, never aborted, so the
// load event never fires and document.readyState never becomes 'complete'. Pages are opened with waitUntil 'commit'
// and then html[data-js-ready="true"] is awaited.
// Preconditions (a failure here is not a failure of the tested behaviour): at least one image request was held and
// readyState is not 'complete' when the check starts and when it ends.
//   A1       home and /resume/, 1280x800 (hasTouch) and 390x844 (isMobile, hasTouch, dsf 3): right after js-ready,
//            scroll down with scrollTo in 10 px steps to nav bottom + 400 (or the end): the nav is hidden within
//            1500 ms (regression only: a static nav also scrolls away); scroll up 80 px: the nav is shown within 1500 ms.
//   A1-wheel the same on home 1280x800, driven by real wheel input (page.mouse.wheel).
//   A1c      on /resume/ click (1280) or tap (390) Home in the nav (client-side page change), then on the home page
//            scroll down: hidden; scroll up 80 px: shown.
//   A1b      home 1280x800 and 390x844: scroll to 1500, reload (waitUntil 'commit'); an init script logs every animation
//            frame {t, y, navTop, navBottom, readyState}; the log covers at least 1.5 s after js-ready. Precondition:
//            scroll restoration happened (some frame has y >= 600). No frame with y >= 600 shows the nav
//            (navBottom <= 0.5); readyState is never 'complete'.
// hidden / shown / scrollSteps / STATE are copied from T30 (same definitions as N2 / N3).
import { test, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { makeSite, waitForJsReady, sleep } from './helpers/site.mjs';

const site = makeSite();
after(() => site.close());

const DESKTOP = { width: 1280, height: 800 };
const PHONE = { width: 390, height: 844 };
const TWO = [DESKTOP, PHONE];
const vpName = (vp) => `${vp.width}x${vp.height}`;
const touchOptions = (vp) => (vp.width < 1024 ? { isMobile: true, hasTouch: true, deviceScaleFactor: 3 } : { hasTouch: true });

// Open `path` with every image request held. Returns the page, its context and the held-request counter.
async function openHeld(path, vp, extra = {}) {
  const { server, browser } = await site.get();
  const context = await browser.newContext({ viewport: vp, colorScheme: 'light', ...touchOptions(vp), ...extra });
  // held.routes keeps the pending image routes; held.release() (used by A1f only) answers them and lets later
  // image requests through. Tests that never call release() keep every image request pending.
  const held = { count: 0, urls: [], routes: [], released: false };
  held.release = async () => {
    held.released = true;
    const pending = held.routes.splice(0);
    await Promise.all(pending.map((r) => r.continue().catch(() => {})));
    return pending.length;
  };
  await context.route('**/*', (route) => {
    const req = route.request();
    if (req.resourceType() === 'image' && !held.released) {
      held.count += 1;
      held.urls.push(req.url());
      held.routes.push(route);
      return; // not answered: the request stays pending, so the load event never fires
    }
    return route.continue();
  });
  const page = await context.newPage();
  try {
    const resp = await page.goto(server.url + path, { waitUntil: 'commit' });
    if (!resp || resp.status() !== 200) throw new Error(`GET ${path} returned ${resp ? resp.status() : 'no response'}`);
    await waitForJsReady(page);
  } catch (e) {
    await closeHeld(context);
    throw e;
  }
  return { page, context, held, url: server.url };
}

async function closeHeld(context) {
  await context.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => {});
  await context.close().catch(() => {});
}

const readyState = (page) => page.evaluate(() => document.readyState);

// Precondition: images are really held and the page has not finished loading.
async function assertHeldPrecondition(page, held, where) {
  if (held.count < 1) {
    const t0 = Date.now();
    while (held.count < 1 && Date.now() - t0 < 2000) await sleep(25);
  }
  assert.ok(held.count >= 1, `precondition (${where}): no image request was held, so this test does not exercise "load never fires"`);
  const rs = await readyState(page);
  assert.notEqual(rs, 'complete', `precondition (${where}): document.readyState is already 'complete' although ${held.count} image request(s) are held`);
}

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
    links, rs: document.readyState,
  };
};
const read = (page) => page.evaluate(STATE);
const hidden = (s) => s.bottom <= 0.5 && s.stripHits === 0;
const shown = (s) => s.top >= -0.5 && s.top <= 24 && s.bottom <= s.ih + 0.5 && s.links.every((l) => l.hit);
const fmt = (s) => `scrollY ${s.y.toFixed(0)}/${s.max.toFixed(0)}, nav top ${s.top.toFixed(1)} bottom ${s.bottom.toFixed(1)}, strip hits ${s.stripHits}, links not hit: ${s.links.filter((l) => !l.hit).map((l) => l.href).join(' ') || 'none'}, readyState ${s.rs}`;
async function waitFor(page, pred, timeout = 1500) {
  const t0 = Date.now();
  let s;
  for (;;) {
    s = await read(page);
    if (pred(s) || Date.now() - t0 > timeout) return s;
    await sleep(50);
  }
}

// Shared body of A1 and A1c once the page is ready: scroll down (hidden), scroll up 80 px (shown).
async function downThenUp(page, held, where, scrollDown, scrollUp80) {
  const s0 = await read(page);
  assert.ok(s0.max >= s0.bottom + 90, `precondition (${where}): page scrolls only ${s0.max.toFixed(0)} px (nav bottom ${s0.bottom.toFixed(0)})`);
  const down = await scrollDown(s0.bottom + 400);
  const s1 = await waitFor(page, hidden);
  assert.ok(hidden(s1), `${where}: hidden after scrolling down to ${down.toFixed(0)} (regression check): ${fmt(s1)}`);
  const up = await scrollUp80(down);
  assert.ok(down - up >= 60 && down - up <= 100, `precondition (${where}): scrolled up ${(down - up).toFixed(0)} px instead of about 80 (from ${down.toFixed(0)} to ${up.toFixed(0)})`);
  const s2 = await waitFor(page, shown);
  assert.ok(shown(s2), `${where}: nav not shown within 1500 ms after scrolling up ${(down - up).toFixed(0)} px while the page is still loading: ${fmt(s2)}`);
  assert.notEqual(s2.rs, 'complete', `precondition (${where}): readyState became 'complete' during the check (held ${held.count})`);
}

describe('T31 A1 nav auto-hide before load (images held), scrollTo steps', { concurrency: 4 }, () => {
  for (const path of ['/', '/resume/']) {
    for (const vp of TWO) {
      test(`T31 A1 [${path} ${vpName(vp)}] images held, right after js-ready: scroll down hides the nav, scroll up 80 px shows it within 1500 ms; readyState never 'complete'`, async () => {
        const { page, context, held } = await openHeld(path, vp);
        try {
          await assertHeldPrecondition(page, held, `A1 ${path} ${vpName(vp)}`);
          // Fit plan round 2: /resume/ now fits one screen, so a fixed 2000 px spacer at the end of main keeps the
          // scroll precondition independent of the page height (assertions unchanged).
          if (path === '/resume/') {
            await page.evaluate(() => {
              const d = document.createElement('div');
              d.setAttribute('data-t31-spacer', '');
              d.style.height = '2000px';
              document.querySelector('main').appendChild(d);
            });
          }
          await downThenUp(page, held, `A1 ${path} ${vpName(vp)}`,
            (to) => scrollSteps(page, to),
            (from) => scrollSteps(page, from - 80));
        } finally { await closeHeld(context); }
      });
    }
  }
});

// Real wheel input. Waits until scrollY has stopped changing (wheel scrolling may be animated).
async function settle(page, timeout = 2000) {
  let last = await page.evaluate(() => scrollY);
  let same = 0;
  const t0 = Date.now();
  while (same < 3 && Date.now() - t0 < timeout) {
    await sleep(50);
    const y = await page.evaluate(() => scrollY);
    if (Math.abs(y - last) < 0.5) same += 1; else { same = 0; last = y; }
  }
  return last;
}
async function wheelTo(page, vp, to, step) {
  await page.mouse.move(vp.width / 2, vp.height / 2);
  const max = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  to = Math.max(0, Math.min(max, to));
  let y = await page.evaluate(() => scrollY);
  for (let i = 0; i < 200 && (step > 0 ? y < to - 0.5 : y > to + 0.5); i++) {
    const d = step > 0 ? Math.min(step, to - y) : Math.max(step, to - y);
    await page.mouse.wheel(0, d);
    await sleep(40);
    y = await page.evaluate(() => scrollY);
  }
  return settle(page);
}

describe('T31 A1-wheel nav auto-hide before load (images held), real wheel input', () => {
  test(`T31 A1-wheel [/ ${vpName(DESKTOP)}] images held, right after js-ready: mouse wheel down hides the nav, wheel up 80 px shows it within 1500 ms; readyState never 'complete'`, async () => {
    const { page, context, held } = await openHeld('/', DESKTOP);
    try {
      await assertHeldPrecondition(page, held, `A1-wheel / ${vpName(DESKTOP)}`);
      await downThenUp(page, held, `A1-wheel / ${vpName(DESKTOP)}`,
        (to) => wheelTo(page, DESKTOP, to, 40),
        (from) => wheelTo(page, DESKTOP, from - 80, -20));
    } finally { await closeHeld(context); }
  });
});

describe('T31 A1c client-side page change before load (images held)', { concurrency: 2 }, () => {
  for (const vp of TWO) {
    test(`T31 A1c [/resume/ ${vpName(vp)}] images held: ${vp.width < 1024 ? 'tap' : 'click'} Home in the nav, then on the home page scroll down hides the nav and scroll up 80 px shows it within 1500 ms`, async () => {
      const { page, context, held } = await openHeld('/resume/', vp);
      try {
        await assertHeldPrecondition(page, held, `A1c /resume/ ${vpName(vp)}`);
        const link = page.locator('nav[data-nav] a[data-nav-link="home"]');
        if (vp.width < 1024) await link.tap(); else await link.click();
        await page.waitForURL((u) => new URL(u).pathname === '/', { timeout: 5000, waitUntil: 'commit' });
        const ok = await page.waitForFunction(() => !!document.querySelector('main#home-page'), null, { timeout: 5000 }).then(() => true, () => false);
        assert.ok(ok, 'precondition (A1c): main#home-page did not appear after the page change');
        const s0 = await waitFor(page, (s) => s.y === 0, 3000);
        assert.equal(s0.y, 0, `precondition (A1c): scrollY after the page change: ${fmt(s0)}`);
        await page.waitForTimeout(300);
        await assertHeldPrecondition(page, held, `A1c after the page change ${vpName(vp)}`);
        await downThenUp(page, held, `A1c / after page change ${vpName(vp)}`,
          (to) => scrollSteps(page, to),
          (from) => scrollSteps(page, from - 80));
      } finally { await closeHeld(context); }
    });
  }
});

describe('T31 A1b reload in the middle of the page with images held: the nav never flashes', { concurrency: 2 }, () => {
  for (const vp of TWO) {
    test(`T31 A1b [/ ${vpName(vp)}] images held, reload at scrollY 1500: no frame with scrollY >= 600 shows the nav (observed >= 1.5 s after js-ready); readyState never 'complete'`, async (t) => {
      const { page, context, held } = await openHeld('/', vp);
      try {
        await assertHeldPrecondition(page, held, `A1b first load ${vpName(vp)}`);
        const at = await scrollSteps(page, 1500, 50);
        assert.ok(at >= 1400, `precondition (A1b): could only scroll to ${at} before the reload`);
        await page.waitForTimeout(300);
        await page.addInitScript(() => {
          window.__navLog = [];
          window.__jsReadyT = null;
          const t0 = performance.now();
          const tick = () => {
            const t = Math.round(performance.now() - t0);
            const root = document.documentElement;
            if (window.__jsReadyT === null && root && root.getAttribute('data-js-ready') === 'true') window.__jsReadyT = t;
            const nav = document.querySelector('nav[data-nav]');
            if (nav) {
              const r = nav.getBoundingClientRect();
              window.__navLog.push({ t, y: scrollY, navTop: r.top, navBottom: r.bottom, readyState: document.readyState });
            } else {
              window.__navLog.push({ t, y: scrollY, navTop: null, navBottom: null, readyState: document.readyState });
            }
            if (performance.now() - t0 < 20000) requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        });
        const heldBefore = held.count;
        await page.reload({ waitUntil: 'commit' });
        await waitForJsReady(page);
        await page.waitForTimeout(1800);
        const { log, jsReadyT, rs } = await page.evaluate(() => ({ log: window.__navLog, jsReadyT: window.__jsReadyT, rs: document.readyState }));
        assert.ok(held.count > heldBefore, `precondition (A1b): no image request was held after the reload (held ${heldBefore} before, ${held.count} after)`);
        assert.ok(Array.isArray(log) && log.length > 0, 'precondition (A1b): the frame log is empty (init script did not run)');
        assert.ok(jsReadyT !== null, 'precondition (A1b): the frame log never saw html[data-js-ready="true"]');
        const lastT = log[log.length - 1].t;
        assert.ok(lastT >= jsReadyT + 1500, `precondition (A1b): frames observed only up to ${lastT} ms, js-ready at ${jsReadyT} ms (need >= 1500 ms after js-ready)`);
        const restored = log.filter((f) => f.y >= 600);
        assert.ok(restored.length > 0, `scroll restoration did not happen with images held: not reproducible (max scrollY seen ${Math.max(...log.map((f) => f.y))}, ${log.length} frames, js-ready at ${jsReadyT} ms)`);
        t.diagnostic(`A1b ${vpName(vp)}: ${log.length} frames up to ${lastT} ms; js-ready at ${jsReadyT} ms; first frame with scrollY >= 600 at ${restored[0].t} ms (y ${restored[0].y}); held ${held.count}`);
        const complete = log.filter((f) => f.readyState === 'complete');
        assert.equal(complete.length, 0, `precondition (A1b): readyState became 'complete' at ${complete.length ? complete[0].t : '?'} ms although images are held`);
        assert.notEqual(rs, 'complete', 'precondition (A1b): readyState is complete at the end');
        const seen = restored.filter((f) => f.navBottom === null || f.navBottom > 0.5);
        assert.deepEqual(seen.map((f) => `${f.t}ms y${f.y} nav ${f.navTop === null ? 'missing' : `${f.navTop.toFixed(0)}..${f.navBottom.toFixed(0)}`}`), []);
      } finally { await closeHeld(context); }
    });
  }
});

// A1d (planner 2026-12-16, counted under plan v2 L3): scroll restoration that happens only after the nav script has
// started. A1b cannot exercise this locally (the browser restores within ~30 ms, before or at js-ready), so it is
// simulated: images held, home at scrollY 0, js-ready, wait 300 ms, then one instant window.scrollTo(1500) issued
// inside an animation frame (a single jump, like a late restoration). Every frame is sampled after it has been
// rendered (setTimeout 0 from requestAnimationFrame, so all rAF callbacks of that frame, including the page's own,
// have run) for about 1 s around the jump. At least one frame has y >= 600 (precondition), and no frame with
// y >= 600 shows the nav (navBottom <= 0.5).
describe('T31 A1d late scroll jump after the nav script started (images held): the nav never flashes', { concurrency: 2 }, () => {
  for (const vp of TWO) {
    test(`T31 A1d [/ ${vpName(vp)}] images held, js-ready at scrollY 0, +300 ms one instant jump to 1500: no rendered frame with scrollY >= 600 shows the nav`, async (t) => {
      const { page, context, held } = await openHeld('/', vp);
      try {
        await assertHeldPrecondition(page, held, `A1d ${vpName(vp)}`);
        const y0 = await page.evaluate(() => scrollY);
        assert.equal(y0, 0, `precondition (A1d): scrollY ${y0} at js-ready`);
        await page.waitForTimeout(300);
        const max = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
        assert.ok(max >= 1500, `precondition (A1d): page scrolls only ${max} px`);
        const log = await page.evaluate(() => new Promise((resolve) => {
          const nav = document.querySelector('nav[data-nav]');
          const out = [];
          const t0 = performance.now();
          let n = 0;
          let jumped = false;
          const tick = () => {
            n += 1;
            if (n === 10) { window.scrollTo({ top: 1500, left: 0, behavior: 'instant' }); jumped = true; }
            const j = jumped;
            setTimeout(() => {
              const r = nav.getBoundingClientRect();
              out.push({ t: Math.round(performance.now() - t0), y: scrollY, navTop: r.top, navBottom: r.bottom, jumped: j, rs: document.readyState });
            }, 0);
            if (performance.now() - t0 < 1000) requestAnimationFrame(tick); else setTimeout(() => resolve(out), 50);
          };
          requestAnimationFrame(tick);
        }));
        const restored = log.filter((f) => f.y >= 600);
        assert.ok(restored.length > 0, `precondition (A1d): no frame reached scrollY >= 600 after the jump (max ${Math.max(...log.map((f) => f.y))}, ${log.length} frames)`);
        t.diagnostic(`A1d ${vpName(vp)}: ${log.length} frames, ${log.filter((f) => !f.jumped).length} before the jump, first frame with y >= 600 at ${restored[0].t} ms, held ${held.count}`);
        const complete = log.filter((f) => f.rs === 'complete');
        assert.equal(complete.length, 0, `precondition (A1d): readyState became 'complete' at ${complete.length ? complete[0].t : '?'} ms although images are held`);
        const seen = restored.filter((f) => f.navBottom > 0.5);
        assert.deepEqual(seen.map((f) => `${f.t}ms y${f.y} nav ${f.navTop.toFixed(0)}..${f.navBottom.toFixed(0)}`), []);
      } finally { await closeHeld(context); }
    });
  }
});

// ---------- Round 2 (planner 2026-12-16; counted under plan L3 and the no-regression rows) ----------

// Sample every frame after it has been rendered (setTimeout 0 from requestAnimationFrame, as in A1d).
// vis = height of the nav inside the viewport; running = transitions/animations currently running on the nav itself.
const startSampler = (page) => page.evaluate(() => {
  const nav = document.querySelector('nav[data-nav]');
  const out = [];
  window.__smp = out;
  window.__smpStop = false;
  const t0 = performance.now();
  const tick = () => {
    setTimeout(() => {
      const r = nav.getBoundingClientRect();
      const running = nav.getAnimations()
        .filter((a) => a.playState === 'running' && Number((a.effect && a.effect.getTiming().duration) || 0) > 0)
        .map((a) => a.transitionProperty || a.animationName || 'animation');
      out.push({
        t: Math.round(performance.now() - t0), y: scrollY, top: r.top, bottom: r.bottom,
        vis: Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0)),
        animAttr: nav.hasAttribute('data-animate'), running, rs: document.readyState,
      });
    }, 0);
    if (!window.__smpStop) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});
const stopSampler = async (page) => {
  await page.evaluate(() => { window.__smpStop = true; });
  await sleep(80);
  return page.evaluate(() => window.__smp);
};
const fmtFrame = (f) => `${f.t}ms y${Math.round(f.y)} nav ${f.top.toFixed(0)}..${f.bottom.toFixed(0)} vis ${f.vis.toFixed(0)} data-animate ${f.animAttr} running [${f.running.join(',')}]`;

// A1e: two late jumps after the nav script started (simulates Chrome restoring to ~3600 first and correcting to 1500
// later): images held, home at scrollY 0 after js-ready, no user input; frame 10 scrollTo(3600), frame 40 scrollTo(1500);
// about 1.5 s of rendered frames; no frame with y >= 600 shows the nav (navBottom <= 0.5).
describe('T31 A1e two late scroll jumps (3600 then 1500) with images held: the nav never shows below 600', { concurrency: 2 }, () => {
  for (const vp of TWO) {
    test(`T31 A1e [/ ${vpName(vp)}] images held, js-ready at 0, frame 10 jump to 3600, frame 40 jump to 1500: no rendered frame with scrollY >= 600 shows the nav`, async (t) => {
      const { page, context, held } = await openHeld('/', vp);
      try {
        await assertHeldPrecondition(page, held, `A1e ${vpName(vp)}`);
        assert.equal(await page.evaluate(() => scrollY), 0, 'precondition (A1e): scrollY at js-ready');
        await page.waitForTimeout(300);
        const max = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
        assert.ok(max >= 3600, `precondition (A1e): page scrolls only ${max} px (need 3600)`);
        const log = await page.evaluate(() => new Promise((resolve) => {
          const nav = document.querySelector('nav[data-nav]');
          const out = [];
          const t0 = performance.now();
          let n = 0;
          const tick = () => {
            n += 1;
            if (n === 10) window.scrollTo({ top: 3600, left: 0, behavior: 'instant' });
            if (n === 40) window.scrollTo({ top: 1500, left: 0, behavior: 'instant' });
            const frame = n;
            setTimeout(() => {
              const r = nav.getBoundingClientRect();
              out.push({ n: frame, t: Math.round(performance.now() - t0), y: scrollY, navTop: r.top, navBottom: r.bottom, rs: document.readyState });
            }, 0);
            if (performance.now() - t0 < 1500) requestAnimationFrame(tick); else setTimeout(() => resolve(out), 50);
          };
          requestAnimationFrame(tick);
        }));
        const after1500 = log.filter((f) => f.n >= 40);
        assert.ok(log.some((f) => f.y >= 3500), 'precondition (A1e): the jump to 3600 did not happen');
        assert.ok(after1500.length > 0 && Math.abs(after1500[0].y - 1500) <= 1, `precondition (A1e): the jump to 1500 did not happen (${after1500.length ? after1500[0].y : 'no frame'})`);
        t.diagnostic(`A1e ${vpName(vp)}: ${log.length} frames, ${after1500.length} after the second jump, held ${held.count}`);
        const complete = log.filter((f) => f.rs === 'complete');
        assert.equal(complete.length, 0, `precondition (A1e): readyState became 'complete' at ${complete.length ? complete[0].t : '?'} ms although images are held`);
        const seen = log.filter((f) => f.y >= 600 && f.navBottom > 0.5);
        assert.deepEqual(seen.map((f) => `frame ${f.n} ${f.t}ms y${f.y} nav ${f.navTop.toFixed(0)}..${f.navBottom.toFixed(0)}`), []);
      } finally { await closeHeld(context); }
    });
  }
});

// A1f: reload at 1500 with images held, release the images 1500 ms after js-ready, record every rendered frame until
// at least 1000 ms after the load event. readyState ends 'complete'; precondition: restoration happened (some frame
// y >= 600); no frame with y >= 600 shows the nav (navBottom <= 0.5).
describe('T31 A1f reload at 1500, images released 1500 ms after js-ready: the nav never shows below 600 through load', { concurrency: 2 }, () => {
  for (const vp of TWO) {
    test(`T31 A1f [/ ${vpName(vp)}] images held, reload at scrollY 1500, images released 1500 ms after js-ready: no rendered frame with scrollY >= 600 shows the nav until load + 1000 ms`, async (t) => {
      const { page, context, held } = await openHeld('/', vp);
      try {
        await assertHeldPrecondition(page, held, `A1f first load ${vpName(vp)}`);
        const at = await scrollSteps(page, 1500, 50);
        assert.ok(at >= 1400, `precondition (A1f): could only scroll to ${at} before the reload`);
        await page.waitForTimeout(300);
        await page.addInitScript(() => {
          window.__navLog = [];
          window.__jsReadyT = null;
          window.__loadT = null;
          const t0 = performance.now();
          window.addEventListener('load', () => { window.__loadT = Math.round(performance.now() - t0); });
          const tick = () => {
            setTimeout(() => {
              const t = Math.round(performance.now() - t0);
              const root = document.documentElement;
              if (window.__jsReadyT === null && root && root.getAttribute('data-js-ready') === 'true') window.__jsReadyT = t;
              const nav = document.querySelector('nav[data-nav]');
              const r = nav ? nav.getBoundingClientRect() : null;
              window.__navLog.push({ t, y: scrollY, navTop: r ? r.top : null, navBottom: r ? r.bottom : null, readyState: document.readyState });
            }, 0);
            if (performance.now() - t0 < 30000) requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        });
        held.routes.length = 0; // routes of the first document are dropped (their requests are cancelled by the reload)
        const heldBefore = held.count;
        await page.reload({ waitUntil: 'commit' });
        await waitForJsReady(page);
        await page.waitForTimeout(1500);
        const rsBefore = await readyState(page);
        assert.notEqual(rsBefore, 'complete', 'precondition (A1f): readyState was already complete before the images were released');
        assert.ok(held.count > heldBefore, `precondition (A1f): no image request was held after the reload (held ${heldBefore} before, ${held.count} after)`);
        const released = await held.release();
        const loaded = await page.waitForFunction(() => document.readyState === 'complete' && window.__loadT !== null, null, { timeout: 15000 }).then(() => true, () => false);
        assert.ok(loaded, `precondition (A1f): the load event did not fire within 15 s after releasing ${released} image request(s)`);
        await page.waitForTimeout(1200);
        const { log, jsReadyT, loadT, rs } = await page.evaluate(() => ({ log: window.__navLog, jsReadyT: window.__jsReadyT, loadT: window.__loadT, rs: document.readyState }));
        assert.equal(rs, 'complete', 'A1f: readyState at the end');
        const lastT = log[log.length - 1].t;
        assert.ok(lastT >= loadT + 1000, `precondition (A1f): frames observed only up to ${lastT} ms, load at ${loadT} ms`);
        const restored = log.filter((f) => f.y >= 600);
        assert.ok(restored.length > 0, `scroll restoration did not happen with images held: not reproducible (max scrollY ${Math.max(...log.map((f) => f.y))})`);
        const beforeLoad = log.filter((f) => f.t < loadT);
        t.diagnostic(`A1f ${vpName(vp)}: ${log.length} frames up to ${lastT} ms; js-ready ${jsReadyT} ms; released ${released} at about js-ready + 1500; load ${loadT} ms; max y before load ${beforeLoad.length ? Math.max(...beforeLoad.map((f) => f.y)) : 'n/a'}; final y ${log[log.length - 1].y}`);
        const seen = restored.filter((f) => f.navBottom === null || f.navBottom > 0.5);
        assert.deepEqual(seen.map((f) => `${f.t}ms y${f.y} ${f.readyState} nav ${f.navTop === null ? 'missing' : `${f.navTop.toFixed(0)}..${f.navBottom.toFixed(0)}`}`), []);
      } finally { await closeHeld(context); }
    });
  }
});

// A2top (images not held): from scrollY 0 scroll down in 4 px steps to 300 (1280x800: mouse.wheel; 390x844: scrollTo),
// every rendered frame sampled. Between two consecutive frames the visible height of the nav may drop by more than
// 12 px only while a transition is running on the nav (in either of the two frames); i.e. no part of the nav that is
// still visible disappears in one frame without a transition. At 300 the nav is hidden within 1500 ms.
describe('T31 A2top scrolling down from the top: no visible part of the nav disappears without a transition', { concurrency: 2 }, () => {
  for (const vp of TWO) {
    test(`T31 A2top [/ ${vpName(vp)}] ${vp.width < 1024 ? 'scrollTo' : 'mouse.wheel'} 4 px steps from 0 to 300: no frame-to-frame drop of the visible nav height > 12 px without a running transition; hidden at 300`, async (t) => {
      const { page, context } = await site.open({ path: '/', viewport: vp, contextOptions: touchOptions(vp) });
      try {
        await waitForJsReady(page);
        await page.waitForTimeout(300);
        assert.equal(await page.evaluate(() => scrollY), 0, 'precondition (A2top): scrollY at the start');
        await startSampler(page);
        if (vp.width < 1024) {
          await page.evaluate(async () => {
            const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
            for (let y = 4; y <= 300; y += 4) { window.scrollTo({ top: y, left: 0, behavior: 'instant' }); await frame(); await frame(); }
          });
        } else {
          await page.mouse.move(vp.width / 2, vp.height / 2);
          for (let i = 0; i < 200 && (await page.evaluate(() => scrollY)) < 300; i++) { await page.mouse.wheel(0, 4); await sleep(30); }
          await settle(page);
        }
        const yEnd = await page.evaluate(() => scrollY);
        assert.ok(yEnd >= 296, `precondition (A2top): reached only scrollY ${yEnd}`);
        const sEnd = await waitFor(page, hidden);
        const log = await stopSampler(page);
        const bad = [];
        for (let i = 1; i < log.length; i++) {
          const a = log[i - 1]; const b = log[i];
          if (a.vis - b.vis > 12 && a.running.length === 0 && b.running.length === 0) bad.push(`${fmtFrame(a)} -> ${fmtFrame(b)}`);
        }
        const drops = log.slice(1).map((f, i) => log[i].vis - f.vis);
        t.diagnostic(`A2top ${vpName(vp)}: ${log.length} frames, largest frame-to-frame drop ${Math.max(0, ...drops).toFixed(1)} px, frames with a running transition ${log.filter((f) => f.running.length).length}`);
        assert.deepEqual(bad, [], 'A2top: visible nav height dropped by more than 12 px in one frame without a transition');
        assert.ok(hidden(sEnd), `A2top: nav not hidden within 1500 ms at scrollY ${yEnd}: ${fmt(sEnd)}`);
      } finally { await context.close(); }
    });
  }
});

// A3anim (images not held, home 1280x800): scroll to 1500 and wait until stable; then three single wheel notches of
// 120 px: down (nav already hidden), up (nav shows), down (nav hides), each sampled frame by frame for 700 ms.
// Down from hidden: the nav stays hidden and (normal motion) either moves between its end positions or carries
// data-animate (planner's wording). Up and down that change state (normal motion): at least one frame shows the nav
// strictly between its start and end positions, or a transition running on the nav. Reduced motion: the same states
// are reached but no frame is in between and no transition runs.
describe('T31 A3anim one wheel notch (120 px) at mid-page animates the nav; reduced motion does not', { concurrency: 2 }, () => {
  for (const reduce of [false, true]) {
    test(`T31 A3anim [/ 1280x800${reduce ? ' reduced motion' : ''}] at 1500: wheel 120 down, 120 up (shows), 120 down (hides): ${reduce ? 'no transition' : 'each state change is animated'}`, async (t) => {
      const vp = DESKTOP;
      const { page, context } = await site.open({ path: '/', viewport: vp, contextOptions: { ...touchOptions(vp), ...(reduce ? { reducedMotion: 'reduce' } : {}) } });
      try {
        await waitForJsReady(page);
        await scrollSteps(page, 1500, 50);
        await settle(page);
        const s0 = await waitFor(page, hidden);
        assert.ok(hidden(s0), `precondition (A3anim): nav not hidden at 1500: ${fmt(s0)}`);
        await page.waitForTimeout(400);
        await page.mouse.move(vp.width / 2, vp.height / 2);
        const notch = async (dy) => {
          const before = await read(page);
          await startSampler(page);
          await page.mouse.wheel(0, dy);
          await sleep(700);
          const log = await stopSampler(page);
          const after = await read(page);
          const lo = Math.min(before.top, after.top) + 1;
          const hi = Math.max(before.top, after.top) - 1;
          const mid = log.filter((f) => f.top > lo && f.top < hi);
          const running = log.filter((f) => f.running.length > 0);
          const at50 = log.find((f) => f.t >= 50) || log[log.length - 1];
          return { before, after, log, mid, running, at50, dy: after.y - before.y };
        };
        const desc = (r) => `scroll ${r.before.y.toFixed(0)} -> ${r.after.y.toFixed(0)}, nav top ${r.before.top.toFixed(0)} -> ${r.after.top.toFixed(0)}, ${r.log.length} frames, in-between frames ${r.mid.length}, frames with a running transition ${r.running.length}, at ~50 ms: ${r.at50 ? fmtFrame(r.at50) : 'none'}`;

        const d1 = await notch(120);
        assert.ok(d1.dy >= 60, `precondition (A3anim): wheel down 120 scrolled only ${d1.dy.toFixed(0)} px`);
        assert.ok(hidden(d1.after), `A3anim: nav not hidden after wheel down from hidden: ${fmt(d1.after)}`);
        if (!reduce) {
          const ok = d1.mid.length > 0 || (d1.at50 && d1.at50.animAttr);
          assert.ok(ok, `A3anim down from hidden: neither in between nor data-animate: ${desc(d1)}`);
        }
        await page.waitForTimeout(300);

        const u = await notch(-120);
        assert.ok(u.dy <= -60, `precondition (A3anim): wheel up 120 scrolled only ${u.dy.toFixed(0)} px`);
        assert.ok(shown(u.after), `A3anim: nav not shown after wheel up 120: ${fmt(u.after)}`);
        await page.waitForTimeout(300);

        const d2 = await notch(120);
        assert.ok(d2.dy >= 60, `precondition (A3anim): second wheel down 120 scrolled only ${d2.dy.toFixed(0)} px`);
        assert.ok(hidden(d2.after), `A3anim: nav not hidden after wheel down 120 from shown: ${fmt(d2.after)}`);

        t.diagnostic(`A3anim${reduce ? ' reduced' : ''} up: ${desc(u)}`);
        t.diagnostic(`A3anim${reduce ? ' reduced' : ''} down: ${desc(d2)}`);
        if (!reduce) {
          assert.ok(u.mid.length > 0 || u.running.length > 0, `A3anim: showing after one wheel notch up was not animated: ${desc(u)}`);
          assert.ok(d2.mid.length > 0 || d2.running.length > 0, `A3anim: hiding after one wheel notch down was not animated: ${desc(d2)}`);
        } else {
          for (const [name, r] of [['down from hidden', d1], ['up', u], ['down', d2]]) {
            assert.ok(r.mid.length === 0 && r.running.length === 0, `A3anim reduced motion ${name}: nav animated: ${desc(r)}; first in-between frame ${r.mid[0] ? fmtFrame(r.mid[0]) : 'none'}`);
          }
        }
      } finally { await context.close(); }
    });
  }
});

// ---------- Round 3 (planner 2026-12-16) ----------

// A4slownav (images not held): every RSC request (URL contains '_rsc' or its path ends with '.txt', prefetches
// included) is delayed 3000 ms before it is continued; the route is installed before the first navigation. After load:
// scroll to 1400, scroll up 80 px so the nav shows, click (1280) or tap (390) a nav link; then, while the new page is
// still loading, scroll the old page to 600 (the user scrolls while waiting); 500 ms after the new page's main
// appears: scrollY is 0, the nav top is within 2 px of its top on the home page at scrollY 0, and focus is inside main.
// The click / tap is sent at the centre of the link with page.mouse.click / page.touchscreen.tap (raw input at the
// link's current position). Round 3 fix: locator.click/tap first scrolls the link "into view" (for this sticky nav it
// jumps the page from about 1320 to about 925) and retries with more scrolls when the link then leaves the viewport,
// so the click could end up at scrollY 0 and late; that harness scroll is not part of the scenario.
// Preconditions: the click reached the link while the page was mid-page (scrollY >= 1000 at the click event); the
// scroll to 600 happened while the old page was still showing (main#home-page present, the new main absent,
// scrollY 600); at least one RSC request was delayed; the new page took at least 1000 ms to appear after the click.
const isRsc = (u) => { const url = new URL(u); return url.search.includes('_rsc') || url.pathname.endsWith('.txt'); };
const SLOW_CASES = [
  { vp: DESKTOP, link: 'resume', main: 'resume-page', path: '/resume/' },
  { vp: PHONE, link: 'resume', main: 'resume-page', path: '/resume/' },
  { vp: DESKTOP, link: 'contact', main: 'contact-page', path: '/contact/' },
];
describe('T31 A4slownav slow page change while the user scrolls the old page', { concurrency: 3 }, () => {
  for (const c of SLOW_CASES) {
    test(`T31 A4slownav [/ ${vpName(c.vp)}] RSC delayed 3000 ms: show the nav mid-page, ${c.vp.width < 1024 ? 'tap' : 'click'} ${c.link}, scroll the old page to 600 while waiting: the new page starts at scrollY 0 with the nav in place and focus in main`, async (t) => {
      const delayed = { count: 0, urls: [] };
      const { page, context } = await site.open({
        path: '/', viewport: c.vp, contextOptions: touchOptions(c.vp),
        beforeGoto: async (pg, ctx) => {
          await ctx.route('**/*', async (route) => {
            if (isRsc(route.request().url())) {
              delayed.count += 1;
              delayed.urls.push(route.request().url());
              await sleep(3000);
              return route.continue().catch(() => {});
            }
            return route.continue();
          });
        },
      });
      try {
        await waitForJsReady(page);
        const s0 = await read(page);
        assert.equal(s0.y, 0, 'precondition (A4slownav): scrollY after load');
        await scrollSteps(page, 1400, 50);
        const s1 = await waitFor(page, hidden);
        assert.ok(hidden(s1), `precondition (A4slownav): nav not hidden at 1400: ${fmt(s1)}`);
        await scrollSteps(page, s1.y - 80);
        const s2 = await waitFor(page, shown);
        assert.ok(shown(s2), `precondition (A4slownav): nav not shown after scrolling up 80 px: ${fmt(s2)}`);
        const delayedBeforeClick = delayed.count;
        const box = await page.evaluate((id) => {
          const a = document.querySelector(`nav[data-nav] a[data-nav-link="${id}"]`);
          const r = a.getBoundingClientRect();
          window.__a4click = null;
          addEventListener('click', (e) => {
            if (window.__a4click) return;
            const hit = e.target && e.target.closest ? e.target.closest('a') : null;
            window.__a4click = { y: scrollY, link: hit ? hit.getAttribute('data-nav-link') : null };
          }, { capture: true });
          return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        }, c.link);
        const tClick = Date.now();
        if (c.vp.width < 1024) await page.touchscreen.tap(box.x, box.y); else await page.mouse.click(box.x, box.y);
        const mid = await page.evaluate((id) => {
          window.scrollTo({ top: 600, left: 0, behavior: 'instant' });
          return { y: scrollY, home: !!document.querySelector('main#home-page'), next: !!document.querySelector(`main#${id}`), path: location.pathname, click: window.__a4click };
        }, c.main);
        const tScroll = Date.now() - tClick;
        assert.ok(mid.click && mid.click.link === c.link, `precondition (A4slownav): the click did not reach the ${c.link} link (click event ${JSON.stringify(mid.click)})`);
        assert.ok(mid.click.y >= 1000, `precondition (A4slownav): the click happened at scrollY ${mid.click.y}, not mid-page`);
        assert.ok(mid.home && !mid.next && Math.abs(mid.y - 600) <= 1, `precondition (A4slownav): the old page was no longer showing when scrolled to 600 (home main ${mid.home}, new main ${mid.next}, scrollY ${mid.y}, path ${mid.path}, ${tScroll} ms after the click)`);
        const appeared = await page.waitForFunction((id) => !!document.querySelector(`main#${id}`), c.main, { timeout: 15000 }).then(() => true, () => false);
        assert.ok(appeared, `precondition (A4slownav): main#${c.main} did not appear within 15 s`);
        const tNew = Date.now() - tClick;
        await page.waitForTimeout(500);
        const s3 = await read(page);
        const focus = await page.evaluate(() => { const a = document.activeElement; return { inMain: !!a && !!a.closest('main'), html: a ? a.outerHTML.slice(0, 80) : 'none' }; });
        const pathNow = await page.evaluate(() => location.pathname);
        t.diagnostic(`A4slownav ${vpName(c.vp)} ${c.link}: ${delayed.count} RSC requests delayed (${delayedBeforeClick} before the click); click at scrollY ${mid.click.y}; old page scrolled to 600 at +${tScroll} ms; main#${c.main} at +${tNew} ms; then ${fmt(s3)}`);
        assert.ok(delayed.count >= 1, 'precondition (A4slownav): no RSC request was delayed');
        assert.ok(tNew >= 1000, `precondition (A4slownav): the new page appeared ${tNew} ms after the click (need >= 1000 ms for a slow page change; prefetch may have finished earlier)`);
        assert.equal(pathNow, c.path, 'A4slownav: path after the page change');
        assert.equal(s3.y, 0, `A4slownav: scrollY on ${c.path}: ${fmt(s3)}`);
        assert.ok(Math.abs(s3.top - s0.top) <= 2, `A4slownav: nav top ${s3.top.toFixed(1)} on ${c.path}, home top at scrollY 0 was ${s0.top.toFixed(1)}: ${fmt(s3)}`);
        assert.ok(focus.inMain, `A4slownav: focus is not inside main after the page change: ${focus.html}`);
      } finally { await context.close(); }
    });
  }
});

// A5settle (images not held, home 1280x800): after load wait 2500 ms with no user input; one scrollTo jump to 1500
// (single large step, like dragging the scroll bar); after 300 ms the nav is hidden; then scrollTo in 10 px steps up
// 80 px: the nav is shown within 1500 ms.
describe('T31 A5settle a large jump without user input after the restoration period still allows show-on-scroll-up', () => {
  test(`T31 A5settle [/ ${vpName(DESKTOP)}] load + 2500 ms, one jump to 1500: hidden after 300 ms; scroll up 80 px in 10 px steps: shown within 1500 ms`, async () => {
    const { page, context } = await site.open({ path: '/', viewport: DESKTOP, contextOptions: touchOptions(DESKTOP) });
    try {
      await waitForJsReady(page);
      await page.waitForTimeout(2500);
      assert.equal(await page.evaluate(() => scrollY), 0, 'precondition (A5settle): scrollY before the jump');
      const y = await page.evaluate(() => { window.scrollTo({ top: 1500, left: 0, behavior: 'instant' }); return scrollY; });
      assert.ok(Math.abs(y - 1500) <= 1, `precondition (A5settle): jump reached ${y}`);
      await page.waitForTimeout(300);
      const s1 = await read(page);
      assert.ok(hidden(s1), `A5settle: nav not hidden 300 ms after the jump to 1500: ${fmt(s1)}`);
      const up = await scrollSteps(page, 1420);
      assert.ok(Math.abs(up - 1420) <= 1, `precondition (A5settle): scrolled up to ${up}`);
      const s2 = await waitFor(page, shown);
      assert.ok(shown(s2), `A5settle: nav not shown within 1500 ms after scrolling up 80 px: ${fmt(s2)}`);
    } finally { await context.close(); }
  });
});
