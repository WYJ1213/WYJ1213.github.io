// T20 chibi click, browser part (plan v2-6 T20 row (1)-(5), D13 incl. the toy carrier exception of change 2c). Viewport 1280x800 (the carrier is shown at >= 1024).
// Clock: page.clock.install() before navigation; right after data-js-ready, page.clock.pauseAt(now + 1000); from then
// on simulated time only moves with page.clock.runFor. Waiting for the DOM is done by polling from Node in real time.
// CSS motion is sampled as the plan says: [data-chibi-figure].getAnimations(), all paused, currentTime = 300, then the
// computed transform (afterwards the animations are resumed). Random choices are never asserted; (2) forces each
// action by replacing Math.random for one .click() with the R that the unit-tested interval mapping gives.
// Pose-image branches are decided from the file names in CHIBI_SHA_FILE.
// Toy carrier (D13 exception): never one of the 11 random actions; every click plays the fixed "launch" action with
// exactly 3 [data-chibi-plane]. (1)/(4) keep the structural checks and the 1700 ms lifecycle for it, expecting
// "launch" (D13: removed after 1700 ms, clicks ignored meanwhile); (2), (3) and the forced part of (4) exclude it; (5) is
// its own check.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { makeSite, loadCopy, PAGES, waitForJsReady, pollUntil, loadChibiSha, POSE_FOR_ACTION } from './helpers/site.mjs';

const copy = loadCopy();
const site = makeSite();
after(() => site.close());

const ACTIONS = copy.chibi.actions;
const LABEL = Object.fromEntries(copy.chibi.roles.map((r) => [r.key, r.label]));
const BUBBLES = copy.chibi.bubbles;
const LAUNCH = 'launch';

// Buttons per page in document order is not fixed by the plan; these are the roles per page (T7 row, 4.2).
const ROLES = {
  home: ['captain', 'radar', 'intel', 'navigator', 'signals', 'engineer', 'cardinal', 'whale', 'carrier'],
  resume: ['engineer', 'carrier'],
  contact: ['signals', 'carrier'],
  harbour: ['captain', 'cardinal', 'carrier'],
  notFound: ['captain', 'carrier'],
};
const BUTTON_COUNT = { home: 12, resume: 2, contact: 2, harbour: 3, notFound: 2 };
const baseOf = (pageKey, role) => (role === 'captain' && pageKey === 'harbour' ? 'helm' : role === 'captain' && pageKey === 'notFound' ? 'binoculars' : 'base');

// The R that makes pickAction(prev, R, exclude) return `action` (unit-tested interval mapping of D13): candidates are
// CHIBI_ACTIONS without prev and without exclude; R is the midpoint of the action's interval.
export function rFor(prev, action, exclude = []) {
  const c = ACTIONS.filter((a) => a !== prev && !exclude.includes(a));
  const j = c.indexOf(action);
  if (j < 0) throw new Error(`cannot force ${action} after ${prev} (exclude ${JSON.stringify(exclude)})`);
  return (j + 0.5) / c.length;
}
// D13 (user 2026-12-15 08:29): captain buttons pass ["fan"]; other roles pass nothing.
const EXCLUDE = (role) => (role === 'captain' ? ['fan'] : []);

test('T20 helper: rFor gives the interval midpoints of D13', () => {
  assert.equal(rFor(null, 'jump'), 0.5 / 11);
  assert.equal(rFor(null, 'sleep'), 10.5 / 11);
  assert.equal(rFor('jump', 'spin'), 0.05);
  assert.equal(rFor('spin', 'fan'), 0.65);
  assert.equal(rFor('fan', 'talk'), 0.85);
  assert.throws(() => rFor('jump', 'jump'));
  assert.equal(rFor(null, 'jump', ['fan']), 0.5 / 10);
  assert.equal(rFor(null, 'pop', ['fan']), 7.5 / 10);
  assert.equal(rFor('jump', 'pop', ['fan']), 6.5 / 9);
  assert.throws(() => rFor('jump', 'fan', ['fan']));
});

async function openClocked(pageKey, reduce) {
  const errors = [];
  const { page, context } = await site.open({
    path: PAGES[pageKey].path,
    contextOptions: reduce ? { reducedMotion: 'reduce' } : {},
    beforeGoto: async (p) => { p.on('pageerror', (e) => errors.push(String(e && e.message ? e.message : e))); await p.clock.install(); },
  });
  try {
    await waitForJsReady(page);
    const now = await page.evaluate(() => Date.now());
    await page.clock.pauseAt(now + 1000);
  } catch (e) {
    await context.close();
    throw e;
  }
  return { page, context, errors };
}

// In-page snapshot of button i (index among all button[data-chibi] in document order).
function snap(i) {
  const b = document.querySelectorAll('button[data-chibi]')[i];
  if (!b) return null;
  const figs = b.querySelectorAll('[data-chibi-figure]');
  const fig = figs[0];
  const imgs = fig ? [...fig.querySelectorAll('img')] : [];
  return {
    tag: b.tagName.toLowerCase(),
    type: b.getAttribute('type'),
    role: b.getAttribute('data-chibi'),
    base: b.getAttribute('data-base'),
    label: b.getAttribute('aria-label'),
    action: b.getAttribute('data-action'),
    figures: figs.length,
    imgs: imgs.length,
    alt: imgs[0] ? imgs[0].getAttribute('alt') : null,
    img: imgs[0] ? new URL(imgs[0].getAttribute('src') || '', location.href).pathname : null,
    overlays: document.querySelectorAll('[data-chibi-overlay], [data-chibi-bubble], [data-chibi-pop], [data-chibi-zz], [data-chibi-plane]').length,
    visible: window.__visible(b),
  };
}

// Sample the figure motion at 300 ms (plan T20) and the overlays of the playing action.
function effect(i) {
  const b = document.querySelectorAll('button[data-chibi]')[i];
  const fig = b && b.querySelector('[data-chibi-figure]');
  const anims = fig ? fig.getAnimations() : [];
  const sample = (pause) => {
    if (pause) for (const a of anims) { try { a.pause(); a.currentTime = 300; } catch (e) { /* keep going */ } }
    const t = fig ? getComputedStyle(fig).transform : 'none';
    if (pause) for (const a of anims) { try { a.play(); } catch (e) { /* keep going */ } }
    return t;
  };
  const img = fig && fig.querySelector('img');
  return {
    action: b ? b.getAttribute('data-action') : null,
    animations: anims.length,
    transformAt300: sample(true),
    img: img ? new URL(img.getAttribute('src') || '', location.href).pathname : null,
    bubbles: [...document.querySelectorAll('[data-chibi-bubble]')].map((e) => window.__norm(e.textContent)),
    pops: document.querySelectorAll('[data-chibi-pop]').length,
    zz: document.querySelectorAll('[data-chibi-zz]').length,
    popTexts: [...document.querySelectorAll('[data-chibi-pop]')].map((e) => window.__norm(e.textContent)),
    zzTexts: [...document.querySelectorAll('[data-chibi-zz]')].map((e) => window.__norm(e.textContent)),
    hand: document.querySelectorAll('[data-chibi-overlay="hand"]').length,
    fan: document.querySelectorAll('[data-chibi-overlay="fan"]').length,
  };
}

// Same as effect() but without touching the animations (reduced motion: they must not exist).
function effectReduced(i) {
  const b = document.querySelectorAll('button[data-chibi]')[i];
  const fig = b && b.querySelector('[data-chibi-figure]');
  const img = fig && fig.querySelector('img');
  return {
    action: b ? b.getAttribute('data-action') : null,
    animations: fig ? fig.getAnimations().length : -1,
    transform: fig ? getComputedStyle(fig).transform : 'none',
    img: img ? new URL(img.getAttribute('src') || '', location.href).pathname : null,
    bubbles: [...document.querySelectorAll('[data-chibi-bubble]')].map((e) => window.__norm(e.textContent)),
    hand: document.querySelectorAll('[data-chibi-overlay="hand"]').length,
    fan: document.querySelectorAll('[data-chibi-overlay="fan"]').length,
  };
}

// true when a CSS transform value is none or an identity matrix.
export function isIdentity(t) {
  if (!t || t === 'none') return true;
  const m = /^matrix(3d)?\(([^)]*)\)$/.exec(t.trim());
  if (!m) return false;
  const v = m[2].split(',').map(Number);
  const id = m[1] ? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] : [1, 0, 0, 1, 0, 0];
  return v.length === id.length && v.every((x, k) => Math.abs(x - id[k]) < 1e-6);
}

test('T20 helper: identity-transform rule on examples', () => {
  for (const t of ['none', 'matrix(1, 0, 0, 1, 0, 0)', 'matrix3d(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1)']) assert.ok(isIdentity(t), t);
  for (const t of ['matrix(1, 0, 0, 1, 0, -12)', 'matrix(0.9, 0, 0, 0.9, 0, 0)', 'matrix(0.98, 0.17, -0.17, 0.98, 0, 0)', 'rotate(10deg)']) assert.ok(!isIdentity(t), t);
});

const waitAction = (page, i, want = null, timeout = 1000) => pollUntil(page, ({ i: k, want: w }) => {
  const b = document.querySelectorAll('button[data-chibi]')[k];
  const a = b && b.getAttribute('data-action');
  return w === null ? a : a === w ? a : null;
}, { i, want }, { timeout, interval: 20 });

// (1) and (4)-(1): structure and lifecycle of every button on the page, then Enter and Space on one button.
function lifecycleTest(pageKey, reduce) {
  const tag = `[${PAGES[pageKey].path}${reduce ? ' reduce' : ''}]`;
  test(`T20 (${reduce ? '4' : '1'}) ${tag} every button[data-chibi]: <button type=button>, 4.1 aria-label, one [data-chibi-figure] with one <img alt="">, src ends with -<data-base>.png; click -> data-action in CHIBI_ACTIONS (carrier: "launch"); click at +1000 ms ignored; still playing at +1699 ms; at +1700 ms data-action, overlays and pose gone`, async () => {
    const { page, context } = await openClocked(pageKey, reduce);
    try {
      const n = await page.evaluate(() => document.querySelectorAll('button[data-chibi]').length);
      assert.equal(n, BUTTON_COUNT[pageKey], `button[data-chibi] count on ${PAGES[pageKey].path}`);
      const problems = [];
      for (let i = 0; i < n; i++) {
        const s = await page.evaluate(snap, i);
        const name = `button #${i} (data-chibi=${s.role})`;
        const base = baseOf(pageKey, s.role);
        if (s.tag !== 'button' || s.type !== 'button') problems.push(`${name}: <${s.tag} type=${s.type}>`);
        if (!ROLES[pageKey].includes(s.role)) problems.push(`${name}: role not expected on this page`);
        if (s.label !== LABEL[s.role]) problems.push(`${name}: aria-label ${JSON.stringify(s.label)}, expected ${JSON.stringify(LABEL[s.role])}`);
        if (s.base !== base) problems.push(`${name}: data-base ${JSON.stringify(s.base)}, expected ${JSON.stringify(base)}`);
        if (s.figures !== 1 || s.imgs !== 1) { problems.push(`${name}: ${s.figures} [data-chibi-figure], ${s.imgs} img in it`); continue; }
        if (s.alt !== '') problems.push(`${name}: img alt ${JSON.stringify(s.alt)}`);
        if (!s.img || !s.img.endsWith(`-${s.base}.png`)) problems.push(`${name}: img ${s.img} does not end with -${s.base}.png`);
        if (s.action !== null) problems.push(`${name}: data-action before any click`);
        if (s.role === 'carrier' && !s.visible) problems.push(`${name}: carrier not visible at 1280x800`);
        try {
          // Centre the button first (the fixed carrier sits bottom-left; the plan sets no overlap rule, so a click only
          // fails when the button cannot be reached even from the viewport centre; TEST_RECORD I31).
          await page.evaluate((k) => document.querySelectorAll('button[data-chibi]')[k].scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' }), i);
          await page.locator('button[data-chibi]').nth(i).click({ timeout: 5000 });
        } catch (e) {
          problems.push(`${name}: a real mouse click failed: ${String(e.message).split('\n').filter((l) => /intercepts|Timeout|outside/.test(l)).slice(0, 2).join(' | ')}`);
          continue;
        }
        const a = await waitAction(page, i);
        const okAction = s.role === 'carrier' ? a === LAUNCH : ACTIONS.includes(a);
        if (!a || !okAction) { problems.push(`${name}: data-action after click ${JSON.stringify(a)}${s.role === 'carrier' ? ' (expected "launch")' : ''}`); await page.clock.runFor(1700); continue; }
        await page.clock.runFor(1000);
        await page.evaluate((k) => document.querySelectorAll('button[data-chibi]')[k].click(), i);
        const s2 = await page.evaluate(snap, i);
        if (s2.action !== a) problems.push(`${name}: second click at +1000 ms changed data-action ${a} -> ${s2.action}`);
        await page.clock.runFor(699);
        const s3 = await page.evaluate(snap, i);
        if (s3.action !== a) problems.push(`${name}: at +1699 ms data-action is ${JSON.stringify(s3.action)} (expected ${a})`);
        await page.clock.runFor(1);
        const s4 = await pollUntil(page, (k) => { const x = document.querySelectorAll('button[data-chibi]')[k]; return x && !x.hasAttribute('data-action') ? true : null; }, i, { timeout: 300, interval: 20 });
        const s5 = await page.evaluate(snap, i);
        if (!s4) problems.push(`${name}: data-action still ${JSON.stringify(s5.action)} at +1700 ms`);
        if (s5.overlays !== 0) problems.push(`${name}: ${s5.overlays} overlay elements left at +1700 ms`);
        if (!s5.img || !s5.img.endsWith(`-${s.base}.png`)) problems.push(`${name}: img ${s5.img} at +1700 ms, expected -${s.base}.png`);
      }
      assert.deepEqual(problems, [], problems.join('\n'));
    } finally {
      await context.close();
    }
  });

  test(`T20 (${reduce ? '4' : '1'}) ${tag} keyboard: Tab to the first button[data-chibi] that is not the carrier, Enter and Space each start an action that ends at +1700 ms`, async () => {
    const { page, context } = await openClocked(pageKey, reduce);
    try {
      const i = await page.evaluate(() => [...document.querySelectorAll('button[data-chibi]')].findIndex((b) => b.getAttribute('data-chibi') !== 'carrier'));
      assert.ok(i >= 0, 'no button[data-chibi] other than the carrier');
      let focused = false;
      for (let k = 0; k < 300 && !focused; k++) {
        await page.keyboard.press('Tab');
        focused = await page.evaluate((n) => document.activeElement === document.querySelectorAll('button[data-chibi]')[n], i);
      }
      assert.ok(focused, 'Tab never focused the first non-carrier button[data-chibi] in 300 presses');
      for (const key of ['Enter', 'Space']) {
        await page.keyboard.press(key);
        const a = await waitAction(page, i);
        assert.ok(a && ACTIONS.includes(a), `${key}: data-action ${JSON.stringify(a)}`);
        await page.clock.runFor(1700);
        const gone = await pollUntil(page, (n) => !document.querySelectorAll('button[data-chibi]')[n].hasAttribute('data-action') || null, i, { timeout: 300, interval: 20 });
        assert.ok(gone, `${key}: data-action not removed at +1700 ms`);
      }
    } finally {
      await context.close();
    }
  });
}

for (const reduce of [false, true]) for (const key of Object.keys(ROLES)) lifecycleTest(key, reduce);

// (2) and (4)-(2): forced actions, one new page per (page, role); the first button of that role on the page.
function poseFile(names, role, action) {
  const suffix = POSE_FOR_ACTION[action];
  if (!suffix) return null;
  const f = `${role}-${suffix}.png`;
  return names.has(f) ? f : null;
}

async function forceAction(page, i, R) {
  await page.evaluate(({ k, r }) => {
    const orig = Math.random;
    Math.random = () => r;
    try { document.querySelectorAll('button[data-chibi]')[k].click(); } finally { Math.random = orig; }
  }, { k: i, r: R });
}

function forcedTest(pageKey, role, reduce) {
  // The captain never does "fan" (D13 exclude), so its forced list skips fan (TEST_RECORD I24).
  const list = (reduce ? ['jump', 'spin', 'fan', 'talk'] : ACTIONS).filter((a) => !EXCLUDE(role).includes(a));
  test(`T20 (${reduce ? '4' : '2'}) [${PAGES[pageKey].path} ${role}${reduce ? ' reduce' : ''}] forced actions ${list.join(', ')}: data-action as forced; ${reduce ? 'no figure animations and identity transform, ' : 'figure transform at 300 ms for jump/spin/shake/wobble/flip/talk, '}bubbles, pops, zZ, hand/fan overlay or pose image per CHIBI_SHA_FILE; back to -<data-base>.png at +1700 ms`, async () => {
    const names = new Set(loadChibiSha().map((e) => e.name));
    const base = baseOf(pageKey, role);
    const { page, context } = await openClocked(pageKey, reduce);
    try {
      const i = await page.evaluate((r) => [...document.querySelectorAll('button[data-chibi]')].findIndex((b) => b.getAttribute('data-chibi') === r), role);
      assert.ok(i >= 0, `no button[data-chibi="${role}"] on ${PAGES[pageKey].path}`);
      const problems = [];
      let prev = null;
      for (const action of list) {
        const name = `${action}`;
        await forceAction(page, i, rFor(prev, action, EXCLUDE(role)));
        const got = await waitAction(page, i, action);
        if (got !== action) {
          const now = await page.evaluate(snap, i);
          problems.push(`${name}: data-action ${JSON.stringify(now.action)}, expected ${action}`);
          await page.clock.runFor(1700);
          prev = now.action && ACTIONS.includes(now.action) ? now.action : prev;
          continue;
        }
        prev = action;
        const e = await page.evaluate(reduce ? effectReduced : effect, i);
        if (!reduce && ['jump', 'spin', 'shake', 'wobble', 'flip', 'talk'].includes(action) && isIdentity(e.transformAt300)) {
          problems.push(`${name}: [data-chibi-figure] transform at 300 ms is ${e.transformAt300} (${e.animations} animations on the figure)`);
        }
        if (reduce) {
          if (e.animations !== 0) problems.push(`${name}: ${e.animations} animations on [data-chibi-figure] under reduced motion`);
          if (!isIdentity(e.transform)) problems.push(`${name}: transform ${e.transform} under reduced motion`);
        }
        if (action === 'salute' && !e.bubbles.includes('Aye aye!')) problems.push(`${name}: no [data-chibi-bubble] "Aye aye!" (bubbles ${JSON.stringify(e.bubbles)})`);
        if (action === 'talk' && !(e.bubbles.length >= 1 && e.bubbles.every((t) => BUBBLES.includes(t)))) problems.push(`${name}: bubbles ${JSON.stringify(e.bubbles)} not from the 4.1 list`);
        if (!reduce && action === 'pop' && e.pops !== 4) problems.push(`${name}: ${e.pops} [data-chibi-pop] (expected 4)`);
        if (!reduce && action === 'sleep' && e.zz < 1) problems.push(`${name}: no [data-chibi-zz]`);
        // Review row R16: pop symbols carry text and the zZ text is non-empty (symbol-table membership: separate test below, Q7).
        if (!reduce && action === 'pop' && e.popTexts.some((t) => t === '')) problems.push(`${name}: empty [data-chibi-pop] text ${JSON.stringify(e.popTexts)}`);
        if (!reduce && action === 'sleep' && e.zz >= 1 && e.zzTexts.join('') === '') problems.push(`${name}: [data-chibi-zz] text is empty`);
        if (POSE_FOR_ACTION[action]) {
          const pose = poseFile(names, role, action);
          if (pose) {
            if (!e.img || !e.img.endsWith(pose)) problems.push(`${name}: pose image ${pose} listed, but img is ${e.img}`);
            if (e.hand || e.fan) problems.push(`${name}: pose image present, but hand/fan overlays shown (${e.hand}/${e.fan})`);
          } else {
            if (e.img !== `/chibi/${role}-${base}.png`) problems.push(`${name}: no pose image listed, img should stay /chibi/${role}-${base}.png, got ${e.img}`);
            if (action === 'wave' && e.hand < 1) problems.push(`${name}: no [data-chibi-overlay="hand"]`);
            if (action === 'fan' && e.fan < 1) problems.push(`${name}: no [data-chibi-overlay="fan"]`);
          }
        }
        await page.clock.runFor(1700);
        const done = await pollUntil(page, (k) => { const b = document.querySelectorAll('button[data-chibi]')[k]; return b && !b.hasAttribute('data-action') ? true : null; }, i, { timeout: 300, interval: 20 });
        const s = await page.evaluate(snap, i);
        if (!done) problems.push(`${name}: data-action still present at +1700 ms`);
        if (s.overlays !== 0) problems.push(`${name}: ${s.overlays} overlays left at +1700 ms`);
        if (s.img !== `/chibi/${role}-${base}.png`) problems.push(`${name}: img ${s.img} at +1700 ms, expected /chibi/${role}-${base}.png`);
      }
      assert.deepEqual(problems, [], problems.join('\n'));
    } finally {
      await context.close();
    }
  });
}

for (const reduce of [false, true]) for (const [key, roles] of Object.entries(ROLES)) for (const role of roles) if (role !== 'carrier') forcedTest(key, role, reduce);

// (3) real randomness, same button, 20 triggers.
test('T20 (3) [/] the first button[data-chibi] that is not the carrier, 20 real-random clicks (runFor(1700) after each): every data-action is in CHIBI_ACTIONS and no two consecutive are equal', async () => {
  const { page, context } = await openClocked('home', false);
  try {
    const i = await page.evaluate(() => [...document.querySelectorAll('button[data-chibi]')].findIndex((b) => b.getAttribute('data-chibi') !== 'carrier'));
    assert.ok(i >= 0, 'no button[data-chibi] other than the carrier');
    await page.evaluate((n) => document.querySelectorAll('button[data-chibi]')[n].scrollIntoView({ block: 'center', behavior: 'instant' }), i);
    const seq = [];
    for (let k = 0; k < 20; k++) {
      await page.locator('button[data-chibi]').nth(i).click({ timeout: 5000 });
      const a = await waitAction(page, i);
      seq.push(a);
      await page.clock.runFor(1700);
      await pollUntil(page, (n) => !document.querySelectorAll('button[data-chibi]')[n].hasAttribute('data-action') || null, i, { timeout: 300, interval: 20 });
    }
    assert.ok(seq.every((a) => ACTIONS.includes(a)), `sequence ${JSON.stringify(seq)}`);
    const repeats = seq.map((a, k) => (k > 0 && a === seq[k - 1] ? k : -1)).filter((k) => k >= 0);
    assert.deepEqual(repeats, [], `consecutive repeats at ${repeats.join(', ')}: ${JSON.stringify(seq)}`);
  } finally {
    await context.close();
  }
});

// (5) toy carrier "launch" (plan v2-6 T20 row (5), D13 exception). Three consecutive clicks, each with Math.random
// replaced by a different constant (0, 0.5, 0.999999) for that click, so a random choice would show up.
function planes() {
  const ps = [...document.querySelectorAll('[data-chibi-plane]')];
  const b = document.querySelector('button[data-chibi="carrier"]');
  const out = { action: b ? b.getAttribute('data-action') : null, count: ps.length, sampled: [], running: 0 };
  for (const p of ps) {
    const anims = p.getAnimations();
    for (const a of anims) { try { a.pause(); a.currentTime = 300; } catch (e) { /* keep going */ } }
    out.sampled.push({ animations: anims.length, transform: getComputedStyle(p).transform });
    for (const a of anims) { try { a.play(); } catch (e) { /* keep going */ } }
  }
  return out;
}
function planesReduced() {
  const ps = [...document.querySelectorAll('[data-chibi-plane]')];
  const b = document.querySelector('button[data-chibi="carrier"]');
  return {
    action: b ? b.getAttribute('data-action') : null,
    count: ps.length,
    running: ps.reduce((n, p) => n + p.getAnimations({ subtree: true }).filter((a) => a.playState === 'running').length, 0),
  };
}

for (const reduce of [false, true]) for (const pageKey of Object.keys(ROLES)) {
  test(`T20 (5) [${PAGES[pageKey].path}${reduce ? ' reduce' : ''}] button[data-chibi="carrier"]: 3 consecutive clicks (Math.random 0, 0.5, 0.999999) each give data-action "launch" and exactly 3 [data-chibi-plane]; ${reduce ? 'no running animation on the planes' : 'at 300 ms at least one plane has animations and a non-identity transform'}; data-action and planes gone at +1700 ms`, async () => {
    const { page, context } = await openClocked(pageKey, reduce);
    try {
      const i = await page.evaluate(() => [...document.querySelectorAll('button[data-chibi]')].findIndex((b) => b.getAttribute('data-chibi') === 'carrier'));
      assert.ok(i >= 0, `no button[data-chibi="carrier"] on ${PAGES[pageKey].path}`);
      const problems = [];
      for (const [k, R] of [0, 0.5, 0.999999].entries()) {
        const name = `click ${k + 1} (Math.random ${R})`;
        await forceAction(page, i, R);
        const got = await waitAction(page, i, LAUNCH);
        const e = await page.evaluate(reduce ? planesReduced : planes);
        if (got !== LAUNCH) problems.push(`${name}: data-action ${JSON.stringify(e.action)}, expected "launch"`);
        if (e.count !== 3) problems.push(`${name}: ${e.count} [data-chibi-plane], expected 3`);
        if (reduce) {
          if (e.running !== 0) problems.push(`${name}: ${e.running} running animations on the planes under reduced motion`);
        } else if (!e.sampled.some((p) => p.animations > 0 && !isIdentity(p.transform))) {
          problems.push(`${name}: no plane has animations and a non-identity transform at 300 ms: ${JSON.stringify(e.sampled)}`);
        }
        await page.clock.runFor(1700);
        const done = await pollUntil(page, (n) => { const b = document.querySelectorAll('button[data-chibi]')[n]; return b && !b.hasAttribute('data-action') && !document.querySelector('[data-chibi-plane]') ? true : null; }, i, { timeout: 300, interval: 20 });
        if (!done) {
          const s = await page.evaluate(reduce ? planesReduced : planes);
          problems.push(`${name}: at +1700 ms data-action ${JSON.stringify(s.action)}, ${s.count} planes left`);
        }
      }
      assert.deepEqual(problems, [], problems.join('\n'));
    } finally {
      await context.close();
    }
  });
}

// (6) the captain never does "fan" (plan v2-6 D13, user 2026-12-15 08:29). Each captain button (home porthole, home
// Off duty, Harbour helm, 404 binoculars) gets 10 clicks with Math.random stubbed to (j + 0.5) / 10, j = 0..9, and
// runFor(1700) after each: no data-action "fan". Control: the first radar button on / under the same sweep shows "fan"
// (with the D13 formula and no exclude the sweep reaches fan at j = 6).
async function sweep(page, i) {
  const seen = [];
  for (let j = 0; j < 10; j++) {
    await forceAction(page, i, (j + 0.5) / 10);
    seen.push(await waitAction(page, i));
    await page.clock.runFor(1700);
    await pollUntil(page, (k) => { const b = document.querySelectorAll('button[data-chibi]')[k]; return b && !b.hasAttribute('data-action') ? true : null; }, i, { timeout: 300, interval: 20 });
  }
  return seen;
}

const CAPTAINS = [['home', 0, 'porthole'], ['home', 1, 'Off duty'], ['harbour', 0, 'helm'], ['notFound', 0, 'binoculars']];
for (const [pageKey, nth, where] of CAPTAINS) {
  test(`T20 (6) [${PAGES[pageKey].path} captain #${nth + 1} (${where})] Math.random swept over (j + 0.5) / 10, j = 0..9: every data-action is a D13 action, none is "fan"`, async () => {
    const { page, context } = await openClocked(pageKey, false);
    try {
      const idx = await page.evaluate(() => [...document.querySelectorAll('button[data-chibi]')].map((b, k) => [b.getAttribute('data-chibi'), k]).filter(([r]) => r === 'captain').map(([, k]) => k));
      assert.ok(idx.length > nth, `button[data-chibi="captain"] #${nth + 1} not found on ${PAGES[pageKey].path} (${idx.length} captain buttons)`);
      if (where === 'Off duty') assert.ok(await page.evaluate((k) => !!document.querySelectorAll('button[data-chibi]')[k].closest('#off-duty'), idx[nth]), 'second captain is not in #off-duty');
      if (where === 'porthole') assert.ok(await page.evaluate((k) => !!document.querySelectorAll('button[data-chibi]')[k].closest('[data-porthole]'), idx[nth]), 'first captain is not in [data-porthole]');
      const seen = await sweep(page, idx[nth]);
      assert.ok(seen.every((a) => ACTIONS.includes(a)), `actions ${JSON.stringify(seen)}`);
      assert.ok(!seen.includes('fan'), `captain did "fan": ${JSON.stringify(seen)}`);
    } finally {
      await context.close();
    }
  });
}

test('T20 (6) control [/ radar] the same sweep on the first button[data-chibi="radar"] yields "fan" at least once', async () => {
  const { page, context } = await openClocked('home', false);
  try {
    const i = await page.evaluate(() => [...document.querySelectorAll('button[data-chibi]')].findIndex((b) => b.getAttribute('data-chibi') === 'radar'));
    assert.ok(i >= 0, 'no button[data-chibi="radar"] on /');
    const seen = await sweep(page, i);
    assert.ok(seen.includes('fan'), `radar never did "fan": ${JSON.stringify(seen)}`);
  } finally {
    await context.close();
  }
});

// Review row R16, second half: "[data-chibi-pop] texts are all in the D13 symbol table". Planner answer Q7 (written
// into plan row R16): the table is exactly the mockup POPS list U+266A, U+266B, U+2665, U+2605, U+2726 and "!".
const MOCKUP_POPS = ['\u266A', '\u266B', '\u2665', '\u2605', '\u2726', '!'];
test('T20 (2) R16 [/ first non-carrier button] 5 forced pop actions: every [data-chibi-pop] text is in the R16 symbol table (planner answer Q7)', async () => {
  const { page, context } = await openClocked('home', false);
  try {
    const i = await page.evaluate(() => [...document.querySelectorAll('button[data-chibi]')].findIndex((b) => b.getAttribute('data-chibi') !== 'carrier'));
    assert.ok(i >= 0, 'no button[data-chibi] other than the carrier');
    const role = await page.evaluate((k) => document.querySelectorAll('button[data-chibi]')[k].getAttribute('data-chibi'), i);
    const texts = [];
    let prev = null;
    for (let n = 0; n < 5; n++) {
      for (const action of ['pop', 'jump']) {
        await forceAction(page, i, rFor(prev, action, EXCLUDE(role)));
        prev = await waitAction(page, i, action);
        if (action === 'pop') texts.push(...(await page.evaluate(() => [...document.querySelectorAll('[data-chibi-pop]')].map((e) => window.__norm(e.textContent)))));
        await page.clock.runFor(1700);
      }
    }
    assert.ok(texts.length >= 4, `only ${texts.length} [data-chibi-pop] seen`);
    const bad = texts.filter((t) => !MOCKUP_POPS.includes(t));
    assert.deepEqual(bad, [], `pop texts outside the R16 symbol table: ${JSON.stringify(bad)}`);
  } finally {
    await context.close();
  }
});
