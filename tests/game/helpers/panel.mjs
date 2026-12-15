import { B2_HUD } from './copy_expected.mjs';

// Own-ship panel and roster readers (B plan section 3.1, 12:56 UTC addendum). ASCII-only.

export async function readPanel(page) {
  return page.evaluate(() => {
    const r = window.__gh.root();
    const own = r.querySelector('[data-hud="own"]');
    const meter = (sel) => {
      const e = r.querySelector(sel);
      if (!e) return null;
      return { role: e.getAttribute('role'), min: e.getAttribute('aria-valuemin'), max: e.getAttribute('aria-valuemax'), now: e.getAttribute('aria-valuenow'), ready: e.getAttribute('data-ready') };
    };
    const text = (sel) => { const e = r.querySelector(sel); return e ? e.textContent.replace(/\s+/g, ' ').trim() : null; };
    return {
      present: !!own, visible: !!own && window.__gh.visible(own), pointerEvents: own ? getComputedStyle(own).pointerEvents : null,
      text: own ? own.textContent.replace(/\s+/g, ' ').trim() : null,
      cls: text('[data-hud="own-class"]'), hp: text('[data-hud="hp"]'),
      hpBar: meter('[data-hud="hp-bar"]'), reload: meter('[data-hud="reload"]'), special: meter('[data-hud="special"]'),
      gear: (() => {
        const g = r.querySelector('[data-hud="gear"]');
        if (!g) return null;
        return {
          inOwn: !!own && own.contains(g), visible: window.__gh.visible(g), dataGear: g.getAttribute('data-gear'),
          text: g.textContent.replace(/\s+/g, ' ').trim(),
          steps: [...g.querySelectorAll('[data-gear-step]')].map((c) => [c.getAttribute('data-gear-step'), c.getAttribute('data-active')]),
          cells: [...g.querySelectorAll('[data-gear-step]')].map((c) => {
            // v16: effective background = the cell's background-color composited over its ancestors' background
            // colours, over the radar sea #0B1726 when nothing is opaque (background images ignored).
            const rgba = (v) => { const m = String(v).match(/rgba?\(([^)]*)\)/); if (!m) return [0, 0, 0, 0]; const q = m[1].split(/[\s,/]+/).filter(Boolean).map((x, i) => (i === 3 && x.endsWith('%') ? parseFloat(x) / 100 : parseFloat(x))); return [q[0], q[1], q[2], q.length > 3 ? q[3] : 1]; };
            const layers = [];
            for (let n = c; n && n.nodeType === 1; n = n.parentElement) { const v = rgba(getComputedStyle(n).backgroundColor); layers.push(v); if (v[3] >= 1) break; }
            let eff = [11, 23, 38];
            for (const v of layers.reverse()) eff = eff.map((x, i) => v[i] * v[3] + x * (1 - v[3]));
            const col = rgba(getComputedStyle(c).color);
            const text = eff.map((x, i) => col[i] * col[3] + x * (1 - col[3]));
            return { step: c.getAttribute('data-gear-step'), text: c.textContent.replace(/\s+/g, ' ').trim(), bg: getComputedStyle(c).backgroundColor, eff: eff.map((x) => Math.round(x)), color: text.map((x) => Math.round(x)) };
          }),
        };
      })(),
    };
  });
}

export async function readRoster(page) {
  return page.evaluate(() => {
    const r = window.__gh.root();
    const ro = r.querySelector('[data-roster]');
    if (!ro) return null;
    return {
      visible: window.__gh.visible(ro), ariaHidden: ro.getAttribute('aria-hidden'), pointerEvents: getComputedStyle(ro).pointerEvents,
      ships: [...ro.querySelectorAll('[data-roster-ship]')].map((e) => ({ id: e.getAttribute('data-id'), team: e.getAttribute('data-team'), sunk: e.getAttribute('data-sunk'), hp: e.getAttribute('data-hp'), player: e.getAttribute('data-player') })),
    };
  });
}

// Boxes for the layout rules: own panel, roster, joystick, special, pause, top HUD (time / score / streak).
export async function panelLayout(page) {
  return page.evaluate(() => {
    const r = window.__gh.root();
    const box = (sel) => {
      const e = r.querySelector(sel);
      return e && window.__gh.visible(e) ? window.__gh.rect(e) : null;
    };
    return {
      root: window.__gh.rect(r), vw: innerWidth, vh: innerHeight,
      own: box('[data-hud="own"]'), roster: box('[data-roster]'),
      joystick: box('[data-touch-joystick]'), fire: box('button[data-touch-fire]'), special: box('button[data-touch-special]'), pause: box('button[data-action="pause"]'),
      time: box('[data-hud="time"]'), score: box('[data-hud="score"]'), streak: box('[data-hud="streak"]'),
    };
  });
}

export function overlapArea(a, b) {
  const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return w > 0 && h > 0 ? w * h : 0;
}

const inView = (b, vw, vh) => b.left >= -0.5 && b.top >= -0.5 && b.right <= vw + 0.5 && b.bottom <= vh + 0.5;

// Problems: own panel and roster present, inside the viewport, not intersecting the controls or the top HUD.
export function layoutProblems(L, others) {
  const out = [];
  for (const k of ['own', 'roster']) {
    if (!L[k]) { out.push(`${k}: missing or not visible`); continue; }
    if (!inView(L[k], L.vw, L.vh)) out.push(`${k}: box ${JSON.stringify(L[k])} not inside the ${L.vw} x ${L.vh} viewport`);
    for (const o of others) {
      if (!L[o]) continue;
      const a = overlapArea(L[k], L[o]);
      if (a > 0.5) out.push(`${k} intersects ${o} (${a.toFixed(1)} px2)`);
    }
  }
  return out;
}

export const meterValue = (frac) => Math.min(100, Math.max(0, Math.round(frac * 100)));
export const round2 = (x) => Math.round(x * 100) / 100;

// Gear cell colours (B plan 4.4, 14:33 UTC; values given by the coordinator): reverse = the game's --signal #ffe9a8,
// stop = the red-team red #ff6b6b. Compared as r,g,b (alpha ignored).
export const GEAR_YELLOW = '255,233,168';
export const GEAR_RED = '255,107,107';
export function rgbOf(c) {
  const m = String(c).match(/rgba?\(([^)]*)\)/);
  if (!m) return null;
  return m[1].split(/[\s,/]+/).filter(Boolean).slice(0, 3).map((v) => String(Math.round(parseFloat(v)))).join(',');
}

// B plan 4.4 gear row: [data-hud="gear"] inside [data-hud="own"], data-gear = ship gear, text has hud.speed, four cells
// [data-gear-step="0".."3"] with data-active "true" only on the current gear.
export function gearRowProblems(gear, shipGear, speedText) {
  if (!gear) return ['[data-hud="gear"] missing'];
  const out = [];
  if (!gear.inOwn) out.push('[data-hud="gear"] is not inside [data-hud="own"]');
  if (!gear.visible) out.push('[data-hud="gear"] not visible');
  if (gear.dataGear !== String(shipGear)) out.push(`data-gear ${JSON.stringify(gear.dataGear)}, ship gear ${shipGear}`);
  if (!gear.text.includes(speedText)) out.push(`gear row text ${JSON.stringify(gear.text)} lacks ${JSON.stringify(speedText)}`);
  const want = [0, 1, 2, 3].map((i) => [String(i), String(i === shipGear)]);
  const got = [...gear.steps].sort((a, b) => Number(a[0]) - Number(b[0]));
  if (JSON.stringify(got) !== JSON.stringify(want)) out.push(`cells ${JSON.stringify(gear.steps)}, expected ${JSON.stringify(want)}`);
  // B plan 4.4 (14:33 UTC): cell texts = GAME_COPY.hud.gears in step order; the active cell's background is yellow
  // (step 0, reverse), red (step 1, stop) or neither (steps 2, 3; cyan).
  const cells = [...(gear.cells || [])].sort((a, b) => Number(a.step) - Number(b.step));
  const texts = cells.map((c) => c.text);
  if (JSON.stringify(texts) !== JSON.stringify(B2_HUD.gears)) out.push(`cell texts ${JSON.stringify(texts)}, expected ${JSON.stringify(B2_HUD.gears)}`);
  const active = cells.find((c) => c.step === String(shipGear));
  if (active) {
    const rgb = rgbOf(active.bg);
    const want = { 0: GEAR_YELLOW, 1: GEAR_RED }[shipGear];
    if (want && rgb !== want) out.push(`active cell ${shipGear} background ${active.bg}, expected rgb ${want}`);
    if (!want && (rgb === GEAR_YELLOW || rgb === GEAR_RED)) out.push(`active cell ${shipGear} background ${active.bg} is the reverse yellow or the stop red`);
    // v17 (review round 2; replaces the v16 rule that hugged #9FE3FF): active 1/2 and Full are cyan by hue band,
    // see isCyan.
    if (!want && !isCyan(active.bg)) out.push(`active cell ${shipGear} background ${active.bg} is not cyan (${JSON.stringify(hsl(rgbaOf(active.bg)))}; alpha >= 0.5, hue 180-210 deg, HSL saturation > 0.2, lightness >= 0.4)`);
  }
  // v16: inactive cells are dark (effective background luminance <= 0.2) with text contrast >= 4.5 against it.
  for (const c of cells) {
    if (c.step === String(shipGear) || !c.eff) continue;
    const lb = luminance(c.eff);
    const cr = (Math.max(lb, luminance(c.color)) + 0.05) / (Math.min(lb, luminance(c.color)) + 0.05);
    if (lb > 0.2) out.push(`inactive cell ${c.step}: effective background rgb(${c.eff}) luminance ${lb.toFixed(3)} > 0.2 (not dark)`);
    if (cr < 4.5) out.push(`inactive cell ${c.step}: text rgb(${c.color}) on rgb(${c.eff}) contrast ${cr.toFixed(2)} < 4.5`);
  }
  return out;
}

// HSL of an rgba array: { h (deg), s, l (0..1), a }.
export function hsl(c) {
  const [r, g, b] = c.slice(0, 3).map((v) => v / 255);
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const l = (mx + mn) / 2;
  const d = mx - mn;
  let h = 0;
  if (d > 0) h = mx === r ? 60 * (((g - b) / d) % 6) : mx === g ? 60 * ((b - r) / d + 2) : 60 * ((r - g) / d + 4);
  if (h < 0) h += 360;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  return { h: Math.round(h * 10) / 10, s: Math.round(s * 1000) / 1000, l: Math.round(l * 1000) / 1000, a: c[3] };
}
// v17: "cyan" = alpha >= 0.5, hue in [180, 210] deg, HSL saturation > 0.2, HSL lightness >= 0.4. Works for the
// site accent #9FE3FF (197.5 deg), #3FB8FF (202 deg) and lighter accents (e.g. #CFF3FF, 195 deg); rejects the
// reverse yellow, the stop red, greys, transparent and the dark navy of inactive cells (lightness < 0.4).
export function isCyan(css) {
  const c = rgbaOf(css);
  const x = hsl(c);
  return c[3] >= 0.5 && x.h >= 180 && x.h <= 210 && x.s > 0.2 && x.l >= 0.4;
}
export function rgbaOf(css) {
  const m = String(css).match(/rgba?\(([^)]*)\)/);
  if (!m) return [0, 0, 0, 0];
  const q = m[1].split(/[\s,/]+/).filter(Boolean).map((x, i) => (i === 3 && x.endsWith('%') ? parseFloat(x) / 100 : parseFloat(x)));
  return [q[0], q[1], q[2], q.length > 3 ? q[3] : 1];
}
// WCAG relative luminance of an sRGB triple (0..255).
export function luminance(rgb) {
  const f = (v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]);
}
