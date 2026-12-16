// Stage C2, plan C v3.9 C2.9 (3D menu buttons) and C2.10 (touch key "lit glass" A1). Only values stated in the plan
// are pinned; the look itself is the manual screenshot check (plan section 4). ASCII-only.
// C2.9, menu buttons (ship cards, teammate buttons, difficulty, Aim assist, Random, Clear, Set sail, Watch),
// 1280x800 mouse, read after transitions settle (500 ms):
//   rest: background-image has a linear-gradient whose first colour is lighter (relative luminance) than its last;
//         box-shadow has an inset shadow with y offset 1 px (top highlight) and a non-inset shadow with y offset 3 px
//         whose colour is dark (all channels <= 80);
//   hover: transform translateY -1 px (0.15) and an extra non-inset shadow with blur >= 4 px and a light colour
//         (some channel >= 120) compared with rest;
//   active (left button held): translateY +2 px (0.15) and the base shadow y offset 1 px;
//   selected (aria-pressed="true"): an inset shadow with blur >= 3 px beyond the 1 px highlight, and a border colour
//         of --acc rgb(159, 227, 255) or --acc-2 rgb(191, 235, 255) (top border, width >= 1 px);
//   disabled (Set sail after Clear): on hover translateY 0 and no extra glow;
//   prefers-reduced-motion: hover and active translateY 0;
//   colours: every colour with alpha > 0 in background-image, box-shadow and border colours (rest, hover, active,
//         selected) is one of the site variables or the baseline game.module.css colours (RGB within 1, alpha free).
// C2.10, touch keys at 812x375 (touch; DD for the torpedo key; synthetic pointers for pressing):
//   the fire key and the special key hold #1E4262, #0B1726 and #EEF4FA (SVG stop / fill / stroke colours or CSS
//         background-image colours); the #1E4262 and #0B1726 occurrences have alpha 0.62 (0.05) at rest;
//   exactly one ring: a circle (SVG circle with screen radius within 2 px of the key radius R, or a round element
//         2R wide within 3 px with a border) drawn 1 px wide (0.3) in --acc with alpha 0.28 (0.05), alpha measured
//         below the key element (the key's own dodge opacity excluded);
//   special key cooling: a 2 px (0.4) --acc stroke within the key circle (or a conic-gradient with --acc) is drawn,
//         and some element in the key has opacity 0.42 (0.04);
//   pressed (pointer held on the key): the ring is drawn at 0.95 (0.015) of its rest size and its centre is 1 px
//         (0.35) lower; the #1E4262 alpha rises;
//   ready flash: within 600 ms after the special becomes ready an --acc circle of screen radius R + 3 (1.5) shows;
//         none 3 s later; with prefers-reduced-motion none within 600 ms;
//   no infinite animation in either key.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openGame, openDebug, closeAll, devUrl, waitPhase, ensureLaunched, naval, getState, sleep } from './helpers/browser.mjs';
import { clicks, ACT } from './helpers/menu.mjs';
import { installC2, installSyn, syn } from './helpers/c2.mjs';
import { centreOf } from './helpers/touch.mjs';

const ALLOWED = ['0b1726', '0f2236', '3fb8ff', '507897', '6bffa8', '7fd3ff', '8fa6bc', '9fe3ff', 'b9c8d8', 'eef4fa', 'ff6b6b', 'ffe9a8', 'ffffff', 'bfebff']
  .map((h) => [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)));

const STYLE = `
(() => {
  const c2 = window.__c2;
  const cols = (s) => (String(s).match(/rgba?\\([^)]*\\)|transparent/g) || []).filter((c) => c !== 'transparent');
  // Split a computed box-shadow into shadows: { inset, color, x, y, blur, spread }.
  const shadows = (s) => {
    if (!s || s === 'none') return [];
    const parts = [];
    let depth = 0, cur = '';
    for (const ch of s) { if (ch === '(') depth++; if (ch === ')') depth--; if (ch === ',' && depth === 0) { parts.push(cur); cur = ''; } else cur += ch; }
    parts.push(cur);
    return parts.map((p) => {
      const color = (p.match(/rgba?\\([^)]*\\)/) || ['rgba(0, 0, 0, 0)'])[0];
      const nums = p.replace(color, '').replace('inset', '').trim().split(/\\s+/).filter(Boolean).map(parseFloat);
      return { inset: /inset/.test(p), color, x: nums[0] || 0, y: nums[1] || 0, blur: nums[2] || 0, spread: nums[3] || 0 };
    });
  };
  const ty = (e) => { const t = getComputedStyle(e).transform; if (!t || t === 'none') return 0; const m = t.match(/matrix(3d)?\\(([^)]*)\\)/); if (!m) return NaN; const v = m[2].split(',').map(parseFloat); return m[1] ? v[13] : v[5]; };
  const lum = (c) => { const v = c2.rgb(c).map((x) => { x /= 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  const read = (e) => {
    const cs = getComputedStyle(e);
    const img = cs.backgroundImage;
    const lin = (img.match(/linear-gradient\\((.*)\\)/) || [null, null])[1];
    const lc = lin ? cols(lin) : [];
    return {
      ty: ty(e), shadows: shadows(cs.boxShadow), linear: lc.length >= 2 ? { first: lum(lc[0]), last: lum(lc[lc.length - 1]) } : null,
      colors: [...cols(img), ...shadows(cs.boxShadow).map((s) => s.color), cs.borderTopColor, cs.borderBottomColor, cs.borderLeftColor, cs.borderRightColor].filter((c) => c2.alpha(c) > 0),
      borderTop: { color: cs.borderTopColor, width: parseFloat(cs.borderTopWidth) },
    };
  };
  window.__c2s = { read, shadows, lum };
})();
`;

const BUTTONS = [
  ['ship card DD', 'button[data-ship="DD"]'],
  ['teammate', '[data-c2-tm]'], // v26.3: an enabled, unselected teammate button (marked by markTeammate)
  ['difficulty', 'button[data-difficulty="officer"]'],
  ['Aim assist', '[data-c2-aim]'],
  ['Random', 'button[data-action="random-teammates"]'],
  ['Clear', 'button[data-action="clear-teammates"]'],
  ['Set sail', 'button[data-action="start"]'],
  ['Watch', 'button[data-action="watch"]'],
];
async function menu(reducedMotion = 'no-preference') {
  const o = await openGame({ path: devUrl({ seed: 2, launch: 1, debug: 1 }), size: { width: 1280, height: 800 }, reducedMotion });
  await ensureLaunched(o.page);
  await waitPhase(o.page, 'menu', 5000);
  await installC2(o.page);
  await o.page.evaluate(STYLE);
  await o.page.evaluate(() => {
    const bs = [...window.__gh.root().querySelectorAll('button, [role="switch"]')].filter((b) => /Aim assist/.test(b.textContent || b.getAttribute('aria-label') || ''));
    if (bs.length === 1) bs[0].setAttribute('data-c2-aim', '1');
  });
  await markTeammate(o.page);
  await o.page.mouse.move(2, 2);
  return o;
}
// v26.3: mark one enabled teammate button with data-c2-tm (unselected if possible). The plan says disabled buttons
// neither lift nor glow, so a disabled one cannot carry the rest / hover / active checks. With the start lineup no
// teammate button is enabled only in theory; then Clear, mark, and Random to restore a full lineup (Set sail enabled).
async function markTeammate(page) {
  const mark = () => page.evaluate(() => {
    const bs = [...window.__gh.root().querySelectorAll('[data-teammate-slot] button[data-teammate-class]')];
    bs.forEach((b) => b.removeAttribute('data-c2-tm'));
    const pick = bs.find((b) => !b.disabled && b.getAttribute('aria-pressed') !== 'true') || bs.find((b) => !b.disabled);
    if (pick) pick.setAttribute('data-c2-tm', '1');
    return !!pick;
  });
  if (await mark()) return;
  await clicks(page, [ACT('clear-teammates')]);
  await mark();
  await clicks(page, [ACT('random-teammates')]);
  if (!(await page.evaluate(() => { const b = document.querySelector('[data-c2-tm]'); return !!b && !b.disabled; }))) await mark();
}
const off = (c) => !ALLOWED.some((a) => { const v = c.match(/[\d.]+/g).slice(0, 3).map(Number); return v.every((x, i) => Math.abs(x - a[i]) <= 1); });
const firstOf = async (page, sel) => {
  const n = await page.locator(`[data-naval-game] ${sel}`).count();
  if (!n) return null;
  return page.locator(`[data-naval-game] ${sel}`).first();
};
const read = (loc) => loc.evaluate((e) => window.__c2s.read(e));

test('C2.9 [1280x800 mouse] 3D menu buttons: gradient lighter at the top, 1 px inset highlight, 3 px dark base; hover lifts 1 px with a glow; active sinks 2 px with a 1 px base; colours only from the site variables and game.module.css', async () => {
  const { page, context } = await menu();
  try {
    const p = [];
    for (const [name, sel] of BUTTONS) {
      const loc = await firstOf(page, sel);
      if (!loc) { p.push(`${name}: ${sel} missing`); continue; }
      // Use an unselected, enabled instance where possible.
      await page.mouse.move(2, 2);
      await sleep(500);
      const rest = await read(loc);
      if (!rest.linear || !(rest.linear.first > rest.linear.last)) p.push(`${name}: rest background linear-gradient ${JSON.stringify(rest.linear)} (top must be lighter)`);
      if (!rest.shadows.some((s) => s.inset && Math.abs(s.y - 1) < 0.01)) p.push(`${name}: no inset 1 px top highlight ${JSON.stringify(rest.shadows)}`);
      const base = rest.shadows.find((s) => !s.inset && Math.abs(s.y - 3) < 0.01);
      if (!base || !windowDark(base.color)) p.push(`${name}: no dark non-inset 3 px base shadow ${JSON.stringify(rest.shadows)}`);
      await loc.hover();
      await sleep(500);
      const hov = await read(loc);
      if (Math.abs(hov.ty + 1) > 0.15) p.push(`${name}: hover translateY ${hov.ty}`);
      const glow = (st) => st.shadows.filter((s) => !s.inset && s.blur >= 4 && Math.max(...(s.color.match(/[\d.]+/g) || [0]).slice(0, 3).map(Number)) >= 120);
      if (glow(hov).length <= glow(rest).length) p.push(`${name}: no outer glow added on hover ${JSON.stringify(hov.shadows)}`);
      await page.mouse.down();
      await sleep(400);
      const act = await read(loc);
      await page.mouse.move(2, 2);
      await page.mouse.up();
      if (Math.abs(act.ty - 2) > 0.15) p.push(`${name}: active translateY ${act.ty}`);
      if (!act.shadows.some((s) => !s.inset && Math.abs(s.y - 1) < 0.01)) p.push(`${name}: active base shadow not 1 px ${JSON.stringify(act.shadows)}`);
      for (const [st, label] of [[rest, 'rest'], [hov, 'hover'], [act, 'active']]) {
        const bad = st.colors.filter(off);
        if (bad.length) p.push(`${name} ${label}: colours outside the site / game.module.css set ${JSON.stringify([...new Set(bad)])}`);
      }
    }
    assert.deepEqual(p.slice(0, 20), [], `${p.length} problems`);
  } finally {
    await closeAll(context);
  }
});
function windowDark(c) { const v = (c.match(/[\d.]+/g) || []).slice(0, 3).map(Number); return v.length === 3 && v.every((x) => x <= 80); }

test('C2.9 [1280x800 mouse] selected buttons (aria-pressed true): inset glow and --acc border; disabled Set sail: no lift and no glow on hover', async () => {
  const { page, context } = await menu();
  try {
    const p = [];
    for (const sel of ['button[data-ship][aria-pressed="true"]', 'button[data-difficulty][aria-pressed="true"]', '[data-teammate-slot="1"] button[aria-pressed="true"]']) {
      const loc = await firstOf(page, sel);
      if (!loc) { p.push(`${sel} missing`); continue; }
      await sleep(300);
      const st = await read(loc);
      if (!st.shadows.some((s) => s.inset && (s.blur >= 3 || s.spread > 0) && !(Math.abs(s.y - 1) < 0.01 && s.blur < 3))) p.push(`${sel}: no inner glow ${JSON.stringify(st.shadows)}`);
      const v = (st.borderTop.color.match(/[\d.]+/g) || []).slice(0, 3).map(Number);
      const accOk = [[159, 227, 255], [191, 235, 255]].some((a) => a.every((x, i) => Math.abs(x - v[i]) <= 1));
      if (!accOk || st.borderTop.width < 1) p.push(`${sel}: border ${JSON.stringify(st.borderTop)}, expected --acc`);
      const bad = st.colors.filter(off);
      if (bad.length) p.push(`${sel}: colours outside the set ${JSON.stringify(bad)}`);
    }
    await clicks(page, [ACT('clear-teammates')]);
    const start = page.locator('[data-naval-game] button[data-action="start"]');
    assert.ok(await start.isDisabled(), 'setup: Set sail not disabled after Clear');
    await page.mouse.move(2, 2);
    await sleep(400);
    const rest = await read(start);
    const box = await start.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await sleep(500);
    const hov = await read(start);
    if (Math.abs(hov.ty) > 0.15) p.push(`disabled Set sail: hover translateY ${hov.ty}`);
    const glow = (st) => st.shadows.filter((s) => !s.inset && s.blur >= 4).length;
    if (glow(hov) > glow(rest)) p.push(`disabled Set sail: glow on hover ${JSON.stringify(hov.shadows)}`);
    assert.deepEqual(p, []);
  } finally {
    await closeAll(context);
  }
});

test('C2.9 [1280x800 mouse, prefers-reduced-motion] the buttons keep the gradient and base shadow; hover and active do not move them', async () => {
  const { page, context } = await menu('reduce');
  try {
    const p = [];
    for (const [name, sel] of [['difficulty', 'button[data-difficulty="officer"]'], ['Watch', 'button[data-action="watch"]']]) {
      const loc = await firstOf(page, sel);
      const rest = await read(loc);
      // The 3D look itself stays (only the movement goes): gradient and 3 px base shadow at rest.
      if (!rest.linear || !rest.shadows.some((x) => !x.inset && Math.abs(x.y - 3) < 0.01)) p.push(`${name}: reduced motion lost the 3D look ${JSON.stringify({ linear: rest.linear, shadows: rest.shadows })}`);
      await loc.hover();
      await sleep(400);
      const hov = await read(loc);
      if (Math.abs(hov.ty) > 0.05) p.push(`${name}: hover translateY ${hov.ty}`);
      if (name === 'Watch') continue;
      await page.mouse.down();
      await sleep(300);
      const act = await read(loc);
      await page.mouse.up();
      if (Math.abs(act.ty) > 0.05) p.push(`${name}: active translateY ${act.ty}`);
      await page.mouse.move(2, 2);
    }
    assert.deepEqual(p, []);
  } finally {
    await closeAll(context);
  }
});

// ---------- C2.10 touch keys ----------
const KEY = `
(() => {
  const c2 = window.__c2;
  const ACC = [159, 227, 255];
  const rgbOf = (c) => c2.rgb(c);
  const same = (v, w) => !!v && v.every((x, i) => Math.abs(x - w[i]) <= 1);
  const chain = (e, key) => { let o = 1; for (let n = e; n && n !== key; n = n.parentElement) o *= parseFloat(getComputedStyle(n).opacity); return o; };
  const scaleOf = (e) => { const m = e.getScreenCTM && e.getScreenCTM(); return m ? Math.hypot(m.a, m.b) : 1; };
  const probe = (sel, R) => {
    const key = window.__gh.root().querySelector(sel);
    if (!key) return null;
    const els = [...key.querySelectorAll('*')].filter((e) => getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden');
    const colours = [];
    for (const e of els) {
      const cs = getComputedStyle(e);
      if (e.tagName.toLowerCase() === 'stop') colours.push({ rgb: rgbOf(cs.stopColor), a: c2.alpha(cs.stopColor) * parseFloat(cs.stopOpacity) });
      for (const c of (cs.backgroundImage.match(/rgba?\\([^)]*\\)/g) || [])) colours.push({ rgb: rgbOf(c), a: c2.alpha(c) });
      if (e instanceof SVGElement && e.tagName.toLowerCase() !== 'stop') {
        if (/^rgb/.test(cs.fill)) colours.push({ rgb: rgbOf(cs.fill), a: c2.alpha(cs.fill) * parseFloat(cs.fillOpacity) });
        if (/^rgb/.test(cs.stroke)) colours.push({ rgb: rgbOf(cs.stroke), a: c2.alpha(cs.stroke) * parseFloat(cs.strokeOpacity) });
      }
    }
    const strokes = [];
    for (const e of [key, ...els]) {
      const cs = getComputedStyle(e);
      const tag = e.tagName.toLowerCase();
      if (e instanceof SVGGeometryElement && /^rgb/.test(cs.stroke) && same(rgbOf(cs.stroke), ACC)) {
        const k = scaleOf(e);
        const r = c2.rect(e);
        strokes.push({ kind: tag, width: parseFloat(cs.strokeWidth) * k, radius: tag === 'circle' ? e.r.baseVal.value * k : null, size: Math.max(r.width, r.height), alpha: c2.alpha(cs.stroke) * parseFloat(cs.strokeOpacity) * chain(e, key), cx: r.left + r.width / 2, cy: r.top + r.height / 2 });
      } else if (!(e instanceof SVGElement)) {
        const r = c2.rect(e);
        const round = parseFloat(cs.borderTopLeftRadius) >= 0.4 * r.width || /50%/.test(cs.borderTopLeftRadius);
        if (round && parseFloat(cs.borderTopWidth) > 0 && same(rgbOf(cs.borderTopColor), ACC)) strokes.push({ kind: 'css-border', width: parseFloat(cs.borderTopWidth), radius: r.width / 2, size: r.width, alpha: c2.alpha(cs.borderTopColor) * (e === key ? 1 : chain(e, key)), cx: r.left + r.width / 2, cy: r.top + r.height / 2 });
        for (const c of (cs.backgroundImage.match(/conic-gradient\\(.*\\)/g) || [])) if ((c.match(/rgba?\\([^)]*\\)/g) || []).some((x) => same(rgbOf(x), ACC))) strokes.push({ kind: 'conic', width: 2, radius: r.width / 2, size: r.width, alpha: 1, cx: r.left + r.width / 2, cy: r.top + r.height / 2 });
      }
    }
    const dimmed = els.filter((e) => Math.abs(parseFloat(getComputedStyle(e).opacity) - 0.42) <= 0.04).length;
    const anims = [key, ...els].map((e) => getComputedStyle(e).animationIterationCount).filter((x) => /infinite/.test(x)).length
      + (typeof key.getAnimations === 'function' ? key.getAnimations({ subtree: true }).filter((a) => a.effect && a.effect.getComputedTiming && a.effect.getComputedTiming().iterations === Infinity).length : 0);
    return { colours, strokes, dimmed, infinite: anims, R };
  };
  window.__c2k = { probe };
})();
`;
const has = (cs, hex) => { const w = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)); return cs.filter((c) => c.rgb && c.rgb.every((x, i) => Math.abs(x - w[i]) <= 1)); };
const rings = (pr) => pr.strokes.filter((s) => Math.abs(s.width - 1) <= 0.3 && Math.abs(s.radius - pr.R) <= 2 && (s.kind === 'circle' || s.kind === 'css-border'));
const KEYS = [['fire', 'button[data-touch-fire]', 44], ['special', 'button[data-touch-special]', 26]];

async function touchGame(reducedMotion = 'no-preference') {
  const o = await openDebug({ seed: 5, ship: 'DD', difficulty: 'recruit' }, { size: { width: 812, height: 375 }, touch: true, reducedMotion });
  await naval(o.page, 'freeze');
  await installC2(o.page);
  await installSyn(o.page);
  await o.page.evaluate(KEY);
  return o;
}
const probe = (page, sel, R) => page.evaluate(([s, r]) => window.__c2k.probe(s, r), [sel, R]);

test('C2.10 [812x375 touch, DD] fire and special keys at rest: #1E4262 / #0B1726 at alpha 0.62 and #EEF4FA present; exactly one 1 px --acc ring at alpha 0.28; no infinite animation', async () => {
  const { page, context } = await touchGame();
  try {
    const p = [];
    for (const [name, sel, R] of KEYS) {
      const pr = await probe(page, sel, R);
      if (!pr) { p.push(`${name}: ${sel} missing`); continue; }
      for (const hex of ['1e4262', '0b1726', 'eef4fa']) if (!has(pr.colours, hex).length) p.push(`${name}: colour #${hex} not used`);
      for (const hex of ['1e4262', '0b1726']) { const c = has(pr.colours, hex); if (c.length && !c.some((x) => Math.abs(x.a - 0.62) <= 0.05)) p.push(`${name}: #${hex} alpha ${JSON.stringify(c.map((x) => x.a))}, expected 0.62`); }
      const rg = rings(pr);
      if (rg.length !== 1) p.push(`${name}: ${rg.length} 1 px --acc rings of radius ${R} (strokes ${JSON.stringify(pr.strokes.map((s) => [s.kind, +s.width.toFixed(2), s.radius && +s.radius.toFixed(1), +s.alpha.toFixed(3)]))})`);
      else if (Math.abs(rg[0].alpha - 0.28) > 0.05) p.push(`${name}: ring alpha ${rg[0].alpha.toFixed(3)}, expected 0.28`);
      if (pr.infinite) p.push(`${name}: ${pr.infinite} infinite animations`);
    }
    assert.deepEqual(p, []);
  } finally {
    await closeAll(context);
  }
});

test('C2.10 [812x375 touch, DD, synthetic pointer] pressing a key draws its ring at 0.95 size and 1 px lower, base colour darker (#1E4262 alpha up); special key cooling: 2 px --acc arc and an element at opacity 0.42', async () => {
  const { page, context } = await touchGame();
  try {
    const p = [];
    for (const [name, sel, R] of KEYS) {
      const c = await centreOf(page, sel);
      const rest = await probe(page, sel, R);
      await syn(page, 'down', 61, Math.round(c.x), Math.round(c.y));
      await sleep(250);
      const pr = await probe(page, sel, R);
      await syn(page, 'cancel', 61, Math.round(c.x), Math.round(c.y));
      const r0 = rings(rest)[0];
      const r1 = pr.strokes.filter((s) => Math.abs(s.width - 0.95) <= 0.35 && (s.kind === 'circle' || s.kind === 'css-border') && s.radius && Math.abs(s.radius - 0.95 * R) <= 2)[0];
      if (!r0 || !r1) p.push(`${name}: ring at rest ${!!r0}, pressed ring at 0.95 R ${!!r1}`);
      else {
        if (Math.abs(r1.size / r0.size - 0.95) > 0.015) p.push(`${name}: pressed ring size ratio ${(r1.size / r0.size).toFixed(4)}`);
        if (Math.abs(r1.cy - r0.cy - 1) > 0.35) p.push(`${name}: pressed ring centre moved ${(r1.cy - r0.cy).toFixed(2)} px down`);
      }
      const a0 = Math.max(0, ...has(rest.colours, '1e4262').map((x) => x.a));
      const a1 = Math.max(0, ...has(pr.colours, '1e4262').map((x) => x.a));
      if (!(a1 > a0)) p.push(`${name}: #1E4262 alpha ${a0} at rest, ${a1} pressed (must rise)`);
    }
    await naval(page, 'setInput', { gear: 0, rudder: 0, fireAt: null, fireForward: false, special: true });
    await naval(page, 'advance', 1);
    await naval(page, 'setInput', null);
    await naval(page, 'advance', 60);
    const s = await getState(page);
    assert.ok(s.ships[0].specialCd > 0, 'setup: special not cooling');
    await sleep(200);
    const cool = await probe(page, KEYS[1][1], KEYS[1][2]);
    const arcs = cool.strokes.filter((x) => (x.kind === 'conic') || (Math.abs(x.width - 2) <= 0.4 && x.size <= 2 * KEYS[1][2] + 6));
    if (!arcs.length) p.push(`special cooling: no 2 px --acc arc (strokes ${JSON.stringify(cool.strokes.map((x) => [x.kind, +x.width.toFixed(2), +x.size.toFixed(1)]))})`);
    if (!cool.dimmed) p.push('special cooling: no element at opacity 0.42 (dimmed icon)');
    assert.deepEqual(p, []);
  } finally {
    await closeAll(context);
  }
});

for (const reduced of [false, true]) {
  test(`C2.10 [812x375 touch, DD${reduced ? ', prefers-reduced-motion' : ''}] when the special becomes ready ${reduced ? 'no' : 'one'} --acc flash circle of radius R + 3 ${reduced ? 'shows (the 1 px ring is still drawn)' : 'shows within 600 ms and is gone 3 s later'}`, async () => {
    const { page, context } = await touchGame(reduced ? 'reduce' : 'no-preference');
    try {
      const [, sel, R] = KEYS[1];
      await naval(page, 'setInput', { gear: 0, rudder: 0, fireAt: null, fireForward: false, special: true });
      await naval(page, 'advance', 1);
      await naval(page, 'setInput', null);
      let s = await getState(page);
      const left = Math.round(s.ships[0].specialCd * 60);
      await naval(page, 'advance', Math.max(0, left - 1));
      s = await getState(page);
      for (let i = 0; i < 5 && s.ships[0].specialCd > 0; i++) { await naval(page, 'advance', 1); s = await getState(page); }
      assert.equal(s.ships[0].specialCd, 0, 'setup: special not ready');
      const flash = (pr) => pr.strokes.filter((x) => x.radius && Math.abs(x.radius - (R + 3)) <= 1.5 && x.alpha > 0.1);
      let seen = 0;
      const t0 = Date.now();
      while (Date.now() - t0 < 600) { if (flash(await probe(page, sel, R)).length) seen++; await sleep(30); }
      if (reduced) {
        assert.equal(seen, 0, 'flash shown with reduced motion');
        // The A1 key itself is still drawn with reduced motion: one 1 px --acc ring.
        assert.equal(rings(await probe(page, sel, R)).length, 1, 'reduced motion: the special key has no 1 px --acc ring');
      }
      else {
        assert.ok(seen > 0, 'no flash circle within 600 ms of becoming ready');
        // v27: the flash runs on game time (C2.0, C2.13), so the frozen game is also advanced 180 frames (3 s).
        await sleep(3000);
        await naval(page, 'advance', 180);
        await sleep(100);
        assert.equal(flash(await probe(page, sel, R)).length, 0, 'flash circle still shown 3 s and 180 frames later (no breathing glow)');
      }
    } finally {
      await closeAll(context);
    }
  });
}
