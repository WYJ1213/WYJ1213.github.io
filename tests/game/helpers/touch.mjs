// Touch and layout helpers for stage B3 (main plan D12, D13; B plan v4 sections 4 and 5). ASCII-only.
import { sleep } from './browser.mjs';

// Control boxes of the touch layout. Returns { name: {present, visible, rect, inView, hits, touchAction} }.
export async function touchControls(page) {
  return page.evaluate(() => {
    const r = window.__gh.root();
    const get = (name, sel, min) => {
      const els = [...r.querySelectorAll(sel)];
      const el = els.find((e) => window.__gh.visible(e)) || els[0];
      if (!el) return { name, present: false, min };
      const rect = window.__gh.rect(el);
      return { name, present: true, count: els.length, visible: window.__gh.visible(el), rect, inView: window.__gh.inViewport(rect), hits: window.__gh.hitsSelf(el), min, desc: window.__gh.desc(el) };
    };
    // B plan 4.6 adds the fire button (exact diameters are checked in b3_touch_buttons_layout.test.mjs).
    return [get('joystick', '[data-touch-joystick]', 44), get('fire', 'button[data-touch-fire]', 44), get('special', 'button[data-touch-special]', 56), get('pause', 'button[data-action="pause"]', 44)];
  });
}

export function controlProblems(list, names = null) {
  const out = [];
  for (const c of list) {
    if (names && !names.includes(c.name)) continue;
    if (!c.present) { out.push(`${c.name}: missing`); continue; }
    if (!c.visible) out.push(`${c.name}: not visible`);
    if (c.rect.width < c.min - 0.01 || c.rect.height < c.min - 0.01) out.push(`${c.name}: ${c.rect.width.toFixed(1)} x ${c.rect.height.toFixed(1)} < ${c.min} x ${c.min}`);
    if (!c.inView) out.push(`${c.name}: box ${JSON.stringify(c.rect)} not inside the viewport`);
    if (!c.hits) out.push(`${c.name}: elementFromPoint at its centre is another element (covered)`);
  }
  return out;
}

// Buttons of a layer (selector inside the root): size >= 44, inside the viewport, not covered.
export async function layerButtonProblems(page, layerSel, min = 44) {
  return page.evaluate(({ sel, m }) => {
    const r = window.__gh.root();
    const layer = r.querySelector(sel);
    if (!layer) return [`${sel} missing`];
    const out = [];
    const bs = [...layer.querySelectorAll('button')].filter((b) => window.__gh.visible(b));
    if (!bs.length) out.push(`${sel}: no visible buttons`);
    for (const b of bs) {
      const rect = window.__gh.rect(b);
      const d = window.__gh.desc(b);
      if (rect.width < m - 0.01 || rect.height < m - 0.01) out.push(`${d}: ${rect.width.toFixed(1)} x ${rect.height.toFixed(1)}`);
      if (!window.__gh.inViewport(rect)) out.push(`${d}: outside the viewport ${JSON.stringify(rect)}`);
      else if (!window.__gh.hitsSelf(b)) out.push(`${d}: covered at its centre`);
    }
    return out;
  }, { sel: layerSel, m: min });
}

// Visible text inside the root smaller than 12 px (D13).
export async function smallText(page) {
  return page.evaluate(() => {
    const out = [];
    const w = document.createTreeWalker(window.__gh.root(), NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const p = n.parentElement;
      if (!p || !n.data.trim() || !window.__gh.visible(p)) continue;
      const fs = parseFloat(getComputedStyle(p).fontSize);
      if (fs < 12 - 0.01) out.push(`${window.__gh.desc(p)} ${JSON.stringify(n.data.trim().slice(0, 30))}: ${fs}px`);
    }
    return out;
  });
}

export async function rootStyle(page) {
  return page.evaluate(() => {
    const r = window.__gh.root();
    const cs = getComputedStyle(r);
    return { position: cs.position, touchAction: cs.touchAction, rect: window.__gh.rect(r), vw: innerWidth, vh: innerHeight, touch: r.getAttribute('data-touch'), phase: r.getAttribute('data-phase') };
  });
}

// A point on the canvas (elementFromPoint is the canvas) away from the touch controls.
export async function seaPoint(page) {
  return page.evaluate(() => {
    const c = document.querySelector('canvas[data-naval-canvas]');
    if (!c) return null;
    const b = c.getBoundingClientRect();
    const x0 = Math.max(b.left, 0);
    const x1 = Math.min(b.right, innerWidth);
    const y0 = Math.max(b.top, 0);
    const y1 = Math.min(b.bottom, innerHeight);
    for (const fy of [0.45, 0.35, 0.55, 0.25, 0.65]) for (const fx of [0.55, 0.45, 0.65, 0.35, 0.75]) {
      const x = x0 + (x1 - x0) * fx;
      const y = y0 + (y1 - y0) * fy;
      if (document.elementFromPoint(x, y) === c) return { x, y };
    }
    return null;
  });
}

export async function centreOf(page, sel) {
  return page.evaluate((s) => {
    const e = window.__gh.root().querySelector(s);
    if (!e) return null;
    const r = e.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
  }, sel);
}

// Drag the page with one finger (CDP touch) so that the element (by index in a button list) comes fully into the
// viewport; then check elementFromPoint at its centre. The finger rests before lifting so no fling follows.
export async function dragIntoView(page, touch, getRect, { maxDrags = 25 } = {}) {
  for (let i = 0; i < maxDrags; i++) {
    const s = await getRect();
    if (!s) return { ok: false, why: 'element gone' };
    const { rect, vw, vh } = s;
    if (rect.left < -0.5 || rect.right > vw + 0.5) return { ok: false, why: `horizontally outside the viewport ${JSON.stringify(rect)}` };
    if (rect.top >= -0.5 && rect.bottom <= vh + 0.5) return { ok: true, drags: i };
    const need = rect.top < 0 ? -rect.top + 8 : -(rect.bottom - vh + 8); // + moves content down (finger moves down)
    // Add 40 px for the touch slop (the first few px of a drag do not scroll).
    const dist = Math.sign(need) * Math.min(Math.abs(need) + 40, vh * 0.4);
    const x = vw * 0.5;
    const y0 = need > 0 ? vh * 0.3 : vh * 0.7;
    const y1 = y0 + dist;
    await touch.start([{ x, y: y0, id: 0 }]);
    const steps = 6;
    for (let k = 1; k <= steps; k++) {
      await touch.move([{ x, y: y0 + ((y1 - y0) * k) / steps, id: 0 }]);
      await sleep(16);
    }
    await sleep(120);
    await touch.move([{ x, y: y1, id: 0 }]);
    await touch.end();
    await sleep(150);
  }
  return { ok: false, why: `still outside the viewport after ${maxDrags} drags` };
}

// ---------- B plan 4.6 shapes: round controls are compared as circles, everything else as boxes ----------
// Reads named elements (selector map) inside the root: visible box, and whether it is round
// (width = height within 1 px and border-radius >= half the side).
export async function shapes(page, sels) {
  return page.evaluate((m) => {
    const r = window.__gh.root();
    const out = {};
    for (const [name, sel] of Object.entries(m)) {
      const e = r.querySelector(sel);
      if (!e || !window.__gh.visible(e)) continue;
      const b = window.__gh.rect(e);
      const cs = getComputedStyle(e);
      const rad = (v) => (String(v).trim().endsWith('%') ? (parseFloat(v) / 100) * Math.min(b.width, b.height) : parseFloat(v) || 0);
      const round = Math.abs(b.width - b.height) <= 1 && ['borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomLeftRadius', 'borderBottomRightRadius'].every((k) => rad(cs[k].split(' ')[0]) >= Math.min(b.width, b.height) / 2 - 0.5);
      out[name] = { ...b, round, cx: b.left + b.width / 2, cy: b.top + b.height / 2, r: b.width / 2 };
    }
    return { shapes: out, vw: innerWidth, vh: innerHeight };
  }, sels);
}

// True when two shapes overlap by more than `tol` px (circle-circle, circle-box, box-box).
export function shapesIntersect(a, b, tol = 0.5) {
  if (a.round && b.round) return Math.hypot(a.cx - b.cx, a.cy - b.cy) < a.r + b.r - tol;
  if (a.round || b.round) {
    const c = a.round ? a : b;
    const q = a.round ? b : a;
    const dx = Math.max(q.left - c.cx, 0, c.cx - q.right);
    const dy = Math.max(q.top - c.cy, 0, c.cy - q.bottom);
    return Math.hypot(dx, dy) < c.r - tol;
  }
  const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return w > tol && h > tol;
}
