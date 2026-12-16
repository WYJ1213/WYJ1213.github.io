// Stage C2, plan C v3.9 C2.8: touch portrait -> "Watch only" banner at the top in the rotate state and in watch
// matches. ASCII-only.
// banner = the deepest shown element in the game root whose text contains the sentence
//   "Watch only. Turn your phone sideways to play." (exactly one such element; the sentence appears once in the
//   root's rendered text).
// Checks (v26.2, plan v3.11 C2.8 position: the top of the game frame, not of the viewport): banner top between the
//   game root's top and 20 % of the root height below it, and its bottom above the root's middle; it holds a red circle
//   (an element or SVG shape whose background-color / fill is red: r >= 180, g <= 110, b <= 110, roughly square
//   10-40 px, round: border-radius >= 40 % or an SVG circle) and a white "!" (a text glyph "!" whose colour has all
//   channels >= 230, or an SVG shape with a white stroke / fill inside the red circle's box); a turning-phone icon
//   animation runs once (some element in the banner has animation-name not none with iteration count "1", none with
//   "infinite"); with prefers-reduced-motion no element in the banner has a running animation (animation-name none or
//   duration 0).
// Rotate state: copy.rotate ("Turn your phone sideways to play.") still shown as the rotate panel heading.
// Watch match (portrait): banner effective opacity 0.6 (+- 0.02) and pointer-events none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openGame, closeAll, devUrl, waitPhase, ensureLaunched, sizeName, sleep } from './helpers/browser.mjs';
import { installC2, C2_WATCH_ONLY } from './helpers/c2.mjs';
import { loadGameCopy, stringLeaves } from './helpers/copy_expected.mjs';

const SIZES = [{ width: 375, height: 812 }, { width: 430, height: 932 }];

const BANNER = `
(() => {
  const c2 = window.__c2;
  const want = ${JSON.stringify(C2_WATCH_ONLY)};
  const find = () => {
    const root = window.__gh.root();
    const all = [...root.querySelectorAll('*')].filter((e) => c2.norm(e.textContent).includes(want) && c2.shown(e));
    return all.filter((e) => !all.some((o) => o !== e && e.contains(o)));
  };
  const red = (c) => { const v = c2.rgb(c); return !!v && c2.alpha(c) > 0.5 && v[0] >= 180 && v[1] <= 110 && v[2] <= 110; };
  const white = (c) => { const v = c2.rgb(c); return !!v && c2.alpha(c) > 0.5 && v.every((x) => x >= 230); };
  const describe = () => {
    const bs = find();
    const text = (window.__gh.root().innerText || '');
    const count = text.split(want).length - 1;
    if (bs.length !== 1) return { n: bs.length, count };
    const b = bs[0];
    const r = c2.rect(b);
    const els = [b, ...b.querySelectorAll('*')].filter((e) => c2.shown(e));
    let circle = null;
    for (const e of els) {
      const cs = getComputedStyle(e);
      const er = e.getBoundingClientRect();
      const sq = er.width >= 10 && er.width <= 40 && Math.abs(er.width - er.height) <= 2;
      if (!sq && e.tagName.toLowerCase() !== 'circle') continue;
      const isSvg = e instanceof SVGElement;
      const fill = isSvg ? cs.fill : cs.backgroundColor;
      const round = e.tagName.toLowerCase() === 'circle' || parseFloat(cs.borderTopLeftRadius) >= 0.4 * er.width || /%/.test(cs.borderTopLeftRadius) && parseFloat(cs.borderTopLeftRadius) >= 40;
      if (red(fill) && round) { circle = e; break; }
    }
    let bang = false;
    if (circle) {
      const cr = circle.getBoundingClientRect();
      const inside = (e) => { const q = e.getBoundingClientRect(); return q.left >= cr.left - 2 && q.right <= cr.right + 2 && q.top >= cr.top - 2 && q.bottom <= cr.bottom + 2; };
      for (const e of els) {
        if (e === circle) continue;
        const cs = getComputedStyle(e);
        const own = [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data).join('').trim();
        if (own === '!' && white(cs.color)) { bang = true; break; }
        if (e instanceof SVGElement && inside(e) && (white(cs.stroke) || white(cs.fill)) && e.tagName.toLowerCase() !== 'svg') { bang = true; break; }
      }
      if (!bang && circle.textContent.trim() === '!' && white(getComputedStyle(circle).color)) bang = true;
    }
    const anims = els.map((e) => { const cs = getComputedStyle(e); return { name: cs.animationName, it: cs.animationIterationCount, dur: cs.animationDuration }; }).filter((a) => a.name && a.name !== 'none');
    const running = anims.filter((a) => a.dur.split(',').some((d) => parseFloat(d) > 0.01));
    const rr = c2.rect(window.__gh.root());
    return { n: 1, count, top: r.top, bottom: r.bottom, rootTop: rr.top, rootH: rr.height, circle: !!circle, bang, anims, running, opacity: c2.eff(b), pe: getComputedStyle(b).pointerEvents };
  };
  window.__c2b = { describe };
})();
`;

async function openPortrait(size, reducedMotion = 'no-preference') {
  const o = await openGame({ path: devUrl({ seed: 3, launch: 1, debug: 1 }), size, touch: true, reducedMotion });
  try {
    await ensureLaunched(o.page);
    await waitPhase(o.page, 'rotate', 5000);
    await installC2(o.page);
    await o.page.evaluate(BANNER);
  } catch (e) {
    await closeAll(o.context);
    throw e;
  }
  return o;
}
function bannerProblems(b, label) {
  const p = [];
  if (b.n !== 1) return [`${label}: ${b.n} banners holding ${JSON.stringify(C2_WATCH_ONLY)}`];
  if (b.count !== 1) p.push(`${label}: sentence appears ${b.count} times in the rendered text`);
  // v26.2 (plan v3.11 C2.8 position): relative to the game root, not the viewport.
  if (b.top < b.rootTop - 0.5 || b.top > b.rootTop + 0.2 * b.rootH || b.bottom > b.rootTop + 0.5 * b.rootH) p.push(`${label}: banner at ${b.top.toFixed(1)}-${b.bottom.toFixed(1)}, game root top ${b.rootTop.toFixed(1)} height ${b.rootH.toFixed(1)} (not at the top of the game frame)`);
  if (!b.circle) p.push(`${label}: no red circle in the banner`);
  if (!b.bang) p.push(`${label}: no white "!" in the red circle`);
  return p;
}

for (const size of SIZES) {
  test(`C2.8 [${sizeName(size)} touch portrait] rotate state: banner at the top with a red circle, a white "!" and the sentence once; copy.rotate still shown; the phone icon animation plays once`, async () => {
    const { page, context, errors } = await openPortrait(size);
    try {
      const C = await loadGameCopy();
      const b = await page.evaluate(() => window.__c2b.describe());
      const p = bannerProblems(b, 'rotate');
      if (b.n === 1) {
        if (!b.anims.length) p.push('rotate: no animation in the banner (turning phone icon)');
        if (b.anims.some((a) => /infinite/.test(a.it))) p.push(`rotate: infinite animation ${JSON.stringify(b.anims)}`);
        if (b.anims.length && !b.anims.some((a) => a.it.split(',').every((x) => x.trim() === '1'))) p.push(`rotate: no animation with iteration count 1 ${JSON.stringify(b.anims)}`);
      }
      const rot = await page.evaluate((t) => [...window.__gh.root().querySelectorAll('*')].some((e) => window.__c2.norm(e.textContent) === t && window.__c2.shown(e)), C.rotate);
      if (!rot) p.push(`copy.rotate ${JSON.stringify(C.rotate)} not shown on its own in the rotate state`);
      assert.deepEqual(p, []);
      assert.deepEqual(errors, []);
    } finally {
      await closeAll(context);
    }
  });

  test(`C2.8 [${sizeName(size)} touch portrait] watch match: banner at the top, opacity 0.6, pointer-events none`, async () => {
    const { page, context, errors } = await openPortrait(size);
    try {
      const w = await page.evaluate(() => { const b = window.__gh.root().querySelector('[data-rotate-hint] button[data-action="watch"]'); const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
      await page.touchscreen.tap(w.x, w.y);
      await waitPhase(page, 'playing', 5000);
      await sleep(200);
      const b = await page.evaluate(() => window.__c2b.describe());
      const p = bannerProblems(b, 'watch');
      if (b.n === 1) {
        if (Math.abs(b.opacity - 0.6) > 0.02) p.push(`watch: banner opacity ${b.opacity}`);
        if (b.pe !== 'none') p.push(`watch: banner pointer-events ${b.pe}`);
      }
      assert.deepEqual(p, []);
      assert.deepEqual(errors, []);
    } finally {
      await closeAll(context);
    }
  });
}

test('C2.8 [375x812 touch portrait, prefers-reduced-motion] the banner shows with no running animation', async () => {
  const { page, context } = await openPortrait(SIZES[0], 'reduce');
  try {
    const b = await page.evaluate(() => window.__c2b.describe());
    const p = bannerProblems(b, 'reduced motion');
    if (b.n === 1 && b.running.length) p.push(`running animations with reduced motion: ${JSON.stringify(b.running)}`);
    assert.deepEqual(p, []);
  } finally {
    await closeAll(context);
  }
});

test('C2.8 GAME_COPY holds the Watch-only sentence and keeps copy.rotate', async () => {
  const C = await loadGameCopy();
  assert.ok(stringLeaves(C).includes(C2_WATCH_ONLY), `no GAME_COPY string equals ${JSON.stringify(C2_WATCH_ONLY)}`);
  assert.equal(C.rotate, 'Turn your phone sideways to play.');
});
