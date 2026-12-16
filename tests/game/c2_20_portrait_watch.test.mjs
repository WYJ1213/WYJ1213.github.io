// Stage C2, plan C v3.16 C2.14: portrait watch layout stacked top to bottom. ASCII-only.
// Portrait (all 25 portrait sizes of helpers/devices.mjs, touch): Watch tapped in the rotate panel; three states:
//   watch match (frozen), watch paused (pause key tapped), watch result (forceResult). In each state:
//   - boxes: banner (lowest common ancestor of the Watch-only sentence element and the shown "!" element, as c2_16),
//     HUD (the parent element of [data-hud="time"], i.e. label and value), pause key button[data-action="pause"],
//     canvas canvas[data-naval-canvas], roster [data-roster];
//   - each box inside the game root rect (0.5 px); no two intersect (> 0.5 px in both directions; DOM containment
//     skipped);
//   - top to bottom: banner bottom <= HUD / pause top; HUD and pause on one row (their vertical ranges overlap, HUD left
//     of the pause key); HUD / pause bottom <= canvas top; canvas bottom <= roster top (0.5 px each);
//   - canvas 16:9 (|height - width x 9 / 16| <= 1 px) and as wide as the root's content box (clientWidth minus padding,
//     1 px);
//   - roster: every [data-roster-ship] shown, inside the roster box (0.5 px), all on one row (vertical ranges share a
//     line), one per ship of the state, each icon (its svg, else the element) >= 14 CSS px high;
//   - no horizontal scroll (documentElement.scrollWidth <= innerWidth);
//   - paused / result: the pause or result panel is shown and lies entirely on the canvas (0.5 px; v29.1, was: its
//     centre on the canvas);
//   - v29.1: no shown direct child of the root other than the canvas and the pause / result panel intersects the
//     canvas (> 0.5 px both ways), not only the five named boxes.
//   Banner and canvas are required in all three states; HUD, pause key and roster are required in the watch match and
//   checked in the paused / result states when shown (the plan lists the stack for all three states but does not say
//   whether the pause key and the roster stay visible behind the panels; reported as an open point).
//   Across the three states the root rect (document coordinates) and the canvas rect stay the same (1 px).
// Regression (C2.14 last-but-one rule: landscape, desktop and player layouts unchanged): fixed numbers measured on the
//   baseline f89c744 before C2.14 (Chrome 159 and WebKit 27.2 gave identical values): root rect (left, document top,
//   width, height) and canvas rect relative to the root (dx, dy, width, height), 1 px, for 812x375, 932x430, 667x375
//   touch and 1280x800, 1024x768 mouse, watch match (watch=1) and player match (DD). The document top of the desktop
//   root depends on the site content above the game; a change there would show up here too.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openGame, openDebug, closeAll, naval, getState, waitPhase, ensureLaunched, devUrl, sizeName, waitLayoutStill } from './helpers/browser.mjs';
import { PORTRAIT } from './helpers/devices.mjs';
import { installC2, C2_WATCH_ONLY } from './helpers/c2.mjs';

const R0 = Math.round;

const READ = `
(() => {
  const c2 = window.__c2;
  const want = ${JSON.stringify(C2_WATCH_ONLY)};
  const banner = (root) => {
    const all = [...root.querySelectorAll('*')].filter((e) => c2.norm(e.textContent).includes(want) && c2.shown(e));
    const sent = all.filter((e) => !all.some((o) => o !== e && e.contains(o)));
    if (sent.length !== 1) return null;
    const bangs = [...root.querySelectorAll('*')].filter((e) => c2.shown(e) && [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data).join('').trim() === '!');
    if (!bangs.length) return null;
    const q = sent[0].getBoundingClientRect();
    const bang = bangs.sort((a, b) => { const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect(); return Math.hypot(ra.left - q.left, ra.top - q.top) - Math.hypot(rb.left - q.left, rb.top - q.top); })[0];
    let a = sent[0];
    while (a && !a.contains(bang)) a = a.parentElement;
    return a;
  };
  const read = () => {
    const root = window.__gh.root();
    const time = root.querySelector('[data-hud="time"]');
    const els = {
      banner: banner(root),
      hud: time && time.parentElement !== root ? time.parentElement : time,
      pause: root.querySelector('button[data-action="pause"]'),
      canvas: document.querySelector('canvas[data-naval-canvas]'),
      roster: root.querySelector('[data-roster]'),
    };
    const boxes = {};
    const shown = {};
    for (const k of Object.keys(els)) { shown[k] = !!els[k] && c2.shown(els[k]); if (shown[k]) boxes[k] = c2.rect(els[k]); }
    const pairs = [];
    const names = Object.keys(boxes);
    for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) {
      const a = els[names[i]], b = els[names[j]];
      if (a.contains(b) || b.contains(a)) continue;
      const x = c2.inter(boxes[names[i]], boxes[names[j]]);
      if (x && x.width > 0.5 && x.height > 0.5) pairs.push(names[i] + ' x ' + names[j] + ' ' + x.width.toFixed(1) + 'x' + x.height.toFixed(1));
    }
    const cs = getComputedStyle(root);
    const inner = root.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const ships = [...root.querySelectorAll('[data-roster-ship]')].map((e) => { const svg = e.querySelector('svg'); return { shown: c2.shown(e), box: c2.rect(e), icon: c2.rect(svg || e) }; });
    const panelEl = root.querySelector('[data-pause]') || root.querySelector('[data-over]');
    // v29.1: every shown direct child of the root except the canvas and the pause / result panel.
    const cv = els.canvas && c2.shown(els.canvas) ? c2.rect(els.canvas) : null;
    const onCanvas = cv ? [...root.children].filter((e) => e !== els.canvas && !e.matches('[data-pause], [data-over]') && window.__gh.visible(e)).map((e) => ({ d: window.__gh.desc(e).split(' > ').pop(), x: c2.inter(c2.rect(e), cv) })).filter((q) => q.x && q.x.width > 0.5 && q.x.height > 0.5).map((q) => q.d + ' ' + q.x.width.toFixed(1) + 'x' + q.x.height.toFixed(1)) : [];
    const rr = c2.rect(root);
    return { shown, boxes, pairs, onCanvas, root: { ...rr, docTop: rr.top + scrollY }, inner, ships, panel: panelEl && c2.shown(panelEl) ? c2.rect(panelEl) : null, sw: document.documentElement.scrollWidth, iw: innerWidth };
  };
  window.__c2w = { read };
})();
`;
const f1 = (v) => v.toFixed(1);
function stateProblems(r, state, nShips) {
  const p = [];
  const L = (m) => p.push(`${state}: ${m}`);
  const need = state === 'watch' ? ['banner', 'hud', 'pause', 'canvas', 'roster'] : ['banner', 'canvas'];
  for (const k of need) if (!r.shown[k]) L(`${k} missing or not shown`);
  const B = r.boxes;
  const rr = r.root;
  for (const [k, b] of Object.entries(B)) if (b.left < rr.left - 0.5 || b.top < rr.top - 0.5 || b.right > rr.right + 0.5 || b.bottom > rr.bottom + 0.5) L(`${k} [${f1(b.left)}, ${f1(b.top)}, ${f1(b.right)}, ${f1(b.bottom)}] outside the root [${f1(rr.left)}, ${f1(rr.top)}, ${f1(rr.right)}, ${f1(rr.bottom)}]`);
  for (const x of r.pairs) L(`overlap ${x}`);
  for (const x of r.onCanvas) L(`root child over the canvas: ${x}`);
  const row = ['hud', 'pause'].filter((k) => B[k]);
  if (B.banner) for (const k of row) if (B[k].top < B.banner.bottom - 0.5) L(`${k} top ${f1(B[k].top)} above the banner bottom ${f1(B.banner.bottom)}`);
  if (B.canvas) {
    for (const k of row) if (B[k].bottom > B.canvas.top + 0.5) L(`${k} bottom ${f1(B[k].bottom)} below the canvas top ${f1(B.canvas.top)}`);
    if (B.banner && B.banner.bottom > B.canvas.top + 0.5) L(`banner bottom ${f1(B.banner.bottom)} below the canvas top ${f1(B.canvas.top)}`);
    if (B.roster && B.roster.top < B.canvas.bottom - 0.5) L(`roster top ${f1(B.roster.top)} above the canvas bottom ${f1(B.canvas.bottom)}`);
    if (Math.abs(B.canvas.height - (B.canvas.width * 9) / 16) > 1) L(`canvas ${f1(B.canvas.width)} x ${f1(B.canvas.height)} not 16:9`);
    if (Math.abs(B.canvas.width - r.inner) > 1) L(`canvas width ${f1(B.canvas.width)}, root inner width ${f1(r.inner)}`);
  }
  if (B.hud && B.pause) {
    if (!(Math.min(B.hud.bottom, B.pause.bottom) > Math.max(B.hud.top, B.pause.top))) L(`HUD [${f1(B.hud.top)}, ${f1(B.hud.bottom)}] and pause [${f1(B.pause.top)}, ${f1(B.pause.bottom)}] not on one row`);
    if (B.hud.right > B.pause.left + 0.5) L(`HUD right ${f1(B.hud.right)} not left of the pause key ${f1(B.pause.left)}`);
  }
  if (r.shown.roster) {
    const s = r.ships;
    if (s.length !== nShips) L(`${s.length} roster icons, ${nShips} ships`);
    const R = B.roster;
    s.forEach((x, i) => {
      if (!x.shown) { L(`roster icon ${i} not shown`); return; }
      if (x.box.left < R.left - 0.5 || x.box.right > R.right + 0.5 || x.box.top < R.top - 0.5 || x.box.bottom > R.bottom + 0.5) L(`roster icon ${i} outside the roster box`);
      if (x.icon.height < 14) L(`roster icon ${i} ${f1(x.icon.height)} px high (< 14)`);
    });
    const shownS = s.filter((x) => x.shown);
    if (shownS.length && !(Math.min(...shownS.map((x) => x.box.bottom)) > Math.max(...shownS.map((x) => x.box.top)))) L('roster icons not on one row');
  }
  if (state !== 'watch') {
    if (!r.panel) L('pause / result panel not shown');
    // v29.1: the whole panel lies on the canvas (was: its centre).
    else if (B.canvas) { const P = r.panel, C = B.canvas; if (P.left < C.left - 0.5 || P.top < C.top - 0.5 || P.right > C.right + 0.5 || P.bottom > C.bottom + 0.5) L(`panel [${f1(P.left)}, ${f1(P.top)}, ${f1(P.right)}, ${f1(P.bottom)}] not inside the canvas [${f1(C.left)}, ${f1(C.top)}, ${f1(C.right)}, ${f1(C.bottom)}]`); }
  }
  if (r.sw > r.iw) L(`horizontal scroll: scrollWidth ${r.sw} > innerWidth ${r.iw}`);
  return p;
}
async function tapSel(page, sel) {
  const c = await page.evaluate((s) => { const e = document.querySelector(s); if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, sel);
  if (!c) throw new Error(`setup: ${sel} missing`);
  await page.touchscreen.tap(R0(c.x), R0(c.y));
}
const same = (a, b, keys) => keys.every((k) => Math.abs(a[k] - b[k]) <= 1);

for (const size of PORTRAIT) {
  test(`C2.14 [${sizeName(size)} touch portrait] watch match, watch paused and watch result: banner < HUD + pause row < 16:9 full-width canvas < one-row roster, all inside the root, no overlaps, icons >= 14 px; root and canvas rects equal in the three states`, async () => {
    const o = await openGame({ path: devUrl({ seed: 3, launch: 1, debug: 1 }), size, touch: true });
    const { page, context, errors } = o;
    try {
      await ensureLaunched(page);
      await waitPhase(page, 'rotate', 5000);
      await installC2(page);
      await page.evaluate(READ);
      await tapSel(page, '[data-rotate-hint] button[data-action="watch"]');
      await waitPhase(page, 'playing', 5000);
      await naval(page, 'freeze');
      await waitLayoutStill(page);
      const n = (await getState(page)).ships.length;
      const reads = {};
      reads.watch = await page.evaluate(() => window.__c2w.read());
      await tapSel(page, 'button[data-action="pause"]');
      await waitPhase(page, 'paused', 3000);
      await waitLayoutStill(page);
      reads.paused = await page.evaluate(() => window.__c2w.read());
      await tapSel(page, '[data-pause] button[data-action="resume"]');
      await waitPhase(page, 'playing', 3000);
      await naval(page, 'forceResult', 'red');
      await waitPhase(page, 'over', 3000);
      await waitLayoutStill(page);
      reads.over = await page.evaluate(() => window.__c2w.read());
      const p = [];
      for (const st of ['watch', 'paused', 'over']) p.push(...stateProblems(reads[st], st, n));
      const w = reads.watch;
      for (const st of ['paused', 'over']) {
        const r = reads[st];
        if (!same(r.root, w.root, ['left', 'docTop', 'width', 'height'])) p.push(`${st}: root ${JSON.stringify([r.root.left, r.root.docTop, r.root.width, r.root.height].map(f1))} differs from the watch match ${JSON.stringify([w.root.left, w.root.docTop, w.root.width, w.root.height].map(f1))}`);
        if (r.boxes.canvas && w.boxes.canvas) {
          const rel = (x) => ({ dx: x.boxes.canvas.left - x.root.left, dy: x.boxes.canvas.top - x.root.top, width: x.boxes.canvas.width, height: x.boxes.canvas.height });
          if (!same(rel(r), rel(w), ['dx', 'dy', 'width', 'height'])) p.push(`${st}: canvas ${JSON.stringify(Object.values(rel(r)).map(f1))} differs from the watch match ${JSON.stringify(Object.values(rel(w)).map(f1))}`);
        }
      }
      assert.deepEqual(p, []);
      assert.deepEqual(errors, []);
    } finally {
      await closeAll(context);
    }
  });
}

// ---------- regression: landscape, desktop and player layouts unchanged ----------
// [w, h, touch] -> root [left, documentTop, width, height], canvas [dx, dy, width, height] (baseline f89c744).
const BEFORE = [
  [812, 375, true, [0, 0, 812, 375], [72.67, 0, 666.66, 374.98]],
  [932, 430, true, [0, 0, 932, 430], [83.78, 0, 764.44, 429.98]],
  [667, 375, true, [0, 0, 667, 375], [0.17, 0, 666.66, 374.98]],
  [1280, 800, false, [93, 266.19, 1094, 614.5], [0.78, 0, 1092.44, 614.48]],
  [1024, 768, false, [81, 266.19, 862, 484], [0.78, 0, 860.44, 483.98]],
];
for (const [w, h, touch, root, canvas] of BEFORE) {
  for (const mode of ['watch', 'player']) {
    test(`C2.14 [${w}x${h} ${touch ? 'touch' : 'mouse'}, ${mode} match] root and canvas rects equal the pre-C2.14 baseline (1 px)`, async () => {
      const params = mode === 'watch' ? { seed: 3, watch: 1 } : { seed: 3, ship: 'DD', difficulty: 'recruit' };
      const { page, context, errors } = await openDebug(params, { size: { width: w, height: h }, touch });
      try {
        await naval(page, 'freeze');
        await waitLayoutStill(page);
        const r = await page.evaluate(() => {
          const a = window.__gh.root().getBoundingClientRect();
          const c = document.querySelector('canvas[data-naval-canvas]').getBoundingClientRect();
          return { root: [a.left, a.top + scrollY, a.width, a.height], canvas: [c.left - a.left, c.top - a.top, c.width, c.height] };
        });
        const off = (got, want) => got.some((v, i) => Math.abs(v - want[i]) > 1);
        const p = [];
        if (off(r.root, root)) p.push(`root ${JSON.stringify(r.root.map((v) => +v.toFixed(2)))}, before ${JSON.stringify(root)}`);
        if (off(r.canvas, canvas)) p.push(`canvas ${JSON.stringify(r.canvas.map((v) => +v.toFixed(2)))}, before ${JSON.stringify(canvas)}`);
        assert.deepEqual(p, []);
        assert.deepEqual(errors, []);
      } finally {
        await closeAll(context);
      }
    });
  }
}

// ---------- v29.1 regression: every shown direct child of the root, landscape and desktop ----------
// Measured on game-v1 4a6ada5 (C2.14 implemented; Chrome 159 and WebKit 27.2 identical within 1 px) and compared with
// f89c744 (before C2.14): same values. Root [left, document top, width, height]; each shown direct child of the root
// [dx, dy, width, height] relative to the root, keyed by its index, tag and data-* attribute names (state attributes
// data-tick / data-phase / data-gear / data-ready / data-state left out). States: menu (launch=1), player match (DD),
// watch match (watch=1). 1 px; the set of shown children must be the same.
const KIDS = () => {
  const root = window.__gh.root();
  const a = root.getBoundingClientRect();
  const kids = {};
  [...root.children].forEach((e, i) => {
    if (!window.__gh.visible(e)) return;
    const r = e.getBoundingClientRect();
    const key = i + ':' + e.tagName.toLowerCase() + e.getAttributeNames().filter((n) => n.startsWith('data-') && !/^data-(tick|phase|gear|ready|state)/.test(n)).map((n) => '[' + n + ']').join('');
    kids[key] = [r.left - a.left, r.top - a.top, r.width, r.height];
  });
  return { root: [a.left, a.top + scrollY, a.width, a.height], kids };
};
const KIDS_BEFORE = {"812x375 menu":{"root":[33,272.67,746,375],"kids":{"1:section":[48,0,650,375]}},"812x375 player":{"root":[0,0,812,375],"kids":{"0:canvas[data-naval-canvas]":[72.67,0,666.66,374.98],"1:div":[314.59,8,182.8,34.19],"2:div[data-hud]":[10,8,128.73,93.56],"3:div[data-roster]":[656,62,146,44],"4:button[data-action]":[735.78,8,66.22,44],"5:div[data-touch-joystick][data-dodge][data-pressed]":[40,243,104,104],"6:button[data-touch-fire][data-dodge][data-aiming][data-pressed]":[676,251,88,88],"7:button[data-touch-special][data-dodge][data-pressed]":[620,195,56,56],"8:div":[528.61,210.63,267.16,153.13]}},"812x375 watch":{"root":[0,0,812,375],"kids":{"0:canvas[data-naval-canvas]":[72.67,0,666.66,374.98],"1:div":[365.53,8,80.94,34.19],"2:div[data-roster]":[656,62,146,44],"3:button[data-action]":[735.78,8,66.22,44]}},"932x430 menu":{"root":[33,294.31,866,430],"kids":{"1:section":[48,0,770,430]}},"932x430 player":{"root":[0,0,932,430],"kids":{"0:canvas[data-naval-canvas]":[83.78,0,764.44,429.98],"1:div":[339.09,8,253.81,38.39],"2:div[data-hud]":[10,8,187.86,123.19],"3:div[data-roster]":[694,62,228,66],"4:button[data-action]":[855.78,8,66.22,44],"5:div[data-touch-joystick][data-dodge][data-pressed]":[40,298,104,104],"6:button[data-touch-fire][data-dodge][data-aiming][data-pressed]":[796,306,88,88],"7:button[data-touch-special][data-dodge][data-pressed]":[740,250,56,56],"8:div":[646.22,263.98,267.16,153.13]}},"932x430 watch":{"root":[0,0,932,430],"kids":{"0:canvas[data-naval-canvas]":[83.78,0,764.44,429.98],"1:div":[407.8,8,116.39,38.39],"2:div[data-roster]":[694,62,228,66],"3:button[data-action]":[855.78,8,66.22,44]}},"667x375 menu":{"root":[33,250.8,601,375],"kids":{"1:section":[48,0,505,375]}},"667x375 player":{"root":[0,0,667,375],"kids":{"0:canvas[data-naval-canvas]":[0.17,0,666.66,374.98],"1:div":[242.09,8,182.8,34.19],"2:div[data-hud]":[10,8,128.73,93.56],"3:div[data-roster]":[511,62,146,44],"4:button[data-action]":[590.78,8,66.22,44],"5:div[data-touch-joystick][data-dodge][data-pressed]":[40,243,104,104],"6:button[data-touch-fire][data-dodge][data-aiming][data-pressed]":[531,251,88,88],"7:button[data-touch-special][data-dodge][data-pressed]":[475,195,56,56],"8:div":[386.52,210.63,267.16,153.13]}},"667x375 watch":{"root":[0,0,667,375],"kids":{"0:canvas[data-naval-canvas]":[0.17,0,666.66,374.98],"1:div":[293.03,8,80.94,34.19],"2:div[data-roster]":[511,62,146,44],"3:button[data-action]":[590.78,8,66.22,44]}},"1180x820 menu":{"root":[91,266.19,998,820],"kids":{"1:section":[48,0,902,820]}},"1180x820 player":{"root":[0,0,1180,820],"kids":{"0:canvas[data-naval-canvas]":[0,78.13,1180,663.75],"1:div":[461.03,8,257.94,38.39],"2:div[data-hud]":[10,8,187.86,123.19],"3:div[data-roster]":[942,62,228,66],"4:button[data-action]":[1103.78,8,66.22,44],"5:div[data-touch-joystick][data-dodge][data-pressed]":[40,688,104,104],"6:button[data-touch-fire][data-dodge][data-aiming][data-pressed]":[1044,696,88,88],"7:button[data-touch-special][data-dodge][data-pressed]":[988,640,56,56],"8:div":[889.25,642.28,267.16,153.13]}},"1180x820 watch":{"root":[0,0,1180,820],"kids":{"0:canvas[data-naval-canvas]":[0,78.13,1180,663.75],"1:div":[531.11,8,117.77,38.39],"2:div[data-roster]":[942,62,228,66],"3:button[data-action]":[1103.78,8,66.22,44]}},"1366x1024 menu":{"root":[136,266.19,1094,1024],"kids":{"1:section":[77,0,940,1024]}},"1366x1024 player":{"root":[0,0,1366,1024],"kids":{"0:canvas[data-naval-canvas]":[0,127.81,1366,768.38],"1:div":[554.03,8,257.94,38.39],"2:div[data-hud]":[10,8,187.86,123.19],"3:div[data-roster]":[1128,62,228,66],"4:button[data-action]":[1289.78,8,66.22,44],"5:div[data-touch-joystick][data-dodge][data-pressed]":[40,892,104,104],"6:button[data-touch-fire][data-dodge][data-aiming][data-pressed]":[1230,900,88,88],"7:button[data-touch-special][data-dodge][data-pressed]":[1174,844,56,56],"8:div":[1071.53,840.16,267.16,153.13]}},"1366x1024 watch":{"root":[0,0,1366,1024],"kids":{"0:canvas[data-naval-canvas]":[0,127.81,1366,768.38],"1:div":[624.11,8,117.77,38.39],"2:div[data-roster]":[1128,62,228,66],"3:button[data-action]":[1289.78,8,66.22,44]}},"1280x800 menu":{"root":[93,266.19,1094,614.5],"kids":{"1:section":[77,12.3,940,589.91]}},"1280x800 player":{"root":[93,266.19,1094,614.5],"kids":{"0:canvas[data-naval-canvas]":[0.78,0,1092.44,614.48],"1:div":[418.03,18.42,257.94,38.39],"2:div[data-hud]":[21.88,472.89,187.86,123.19],"3:div[data-roster]":[844.13,18.42,228,66],"5:div":[804.97,442.95,267.16,153.13]}},"1280x800 watch":{"root":[93,266.19,1094,614.5],"kids":{"0:canvas[data-naval-canvas]":[0.78,0,1092.44,614.48],"1:div":[488.11,18.42,117.77,38.39],"2:div[data-roster]":[844.13,18.42,228,66]}},"1024x768 menu":{"root":[81,266.19,862,484],"kids":{"1:section":[17.23,9.69,827.52,464.63]}},"1024x768 player":{"root":[81,266.19,862,484],"kids":{"0:canvas[data-naval-canvas]":[0.78,0,860.44,483.98],"1:div":[306.17,14.52,249.64,38.39],"2:div[data-hud]":[17.23,346.3,187.86,123.19],"3:div[data-roster]":[616.77,14.52,228,66],"5:div":[577.61,316.36,267.16,153.13]}},"1024x768 watch":{"root":[81,266.19,862,484],"kids":{"0:canvas[data-naval-canvas]":[0.78,0,860.44,483.98],"1:div":[373.5,14.52,115,38.39],"2:div[data-roster]":[616.77,14.52,228,66]}}};
const KID_SIZES = [[812, 375, true], [932, 430, true], [667, 375, true], [1180, 820, true], [1366, 1024, true], [1280, 800, false], [1024, 768, false]];
for (const [w, h, touch] of KID_SIZES) {
  for (const st of ['menu', 'player', 'watch']) {
    test(`C2.14 v29.1 [${w}x${h} ${touch ? 'touch' : 'mouse'}, ${st}] the root rect and every shown direct child of the root equal the measured values (1 px)`, async () => {
      let o;
      if (st === 'menu') {
        o = await openGame({ path: devUrl({ seed: 3, launch: 1, debug: 1 }), size: { width: w, height: h }, touch });
        await ensureLaunched(o.page);
        await waitPhase(o.page, 'menu', 5000);
      } else {
        o = await openDebug(st === 'watch' ? { seed: 3, watch: 1 } : { seed: 3, ship: 'DD', difficulty: 'recruit' }, { size: { width: w, height: h }, touch });
        await naval(o.page, 'freeze');
      }
      const { page, context, errors } = o;
      try {
        await waitLayoutStill(page);
        const got = await page.evaluate(KIDS);
        const want = KIDS_BEFORE[`${w}x${h} ${st}`];
        const off = (x, y) => !x || !y || x.some((v, i) => Math.abs(v - y[i]) > 1);
        const r2 = (v) => v.map((x) => +x.toFixed(2));
        const p = [];
        if (off(got.root, want.root)) p.push(`root ${JSON.stringify(r2(got.root))}, before ${JSON.stringify(want.root)}`);
        for (const k of new Set([...Object.keys(want.kids), ...Object.keys(got.kids)])) {
          if (!got.kids[k]) p.push(`${k}: not shown (before ${JSON.stringify(want.kids[k])})`);
          else if (!want.kids[k]) p.push(`${k}: shown now ${JSON.stringify(r2(got.kids[k]))}, not before`);
          else if (off(got.kids[k], want.kids[k])) p.push(`${k}: ${JSON.stringify(r2(got.kids[k]))}, before ${JSON.stringify(want.kids[k])}`);
        }
        assert.deepEqual(p, []);
        assert.deepEqual(errors, []);
      } finally {
        await closeAll(context);
      }
    });
  }
}
