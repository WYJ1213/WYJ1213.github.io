// Stage C2 helpers (plan "C" v3.9 section 3 "C2" and section 4 "C2" checks). ASCII-only.
// - drawLog(): window.__naval.drawLog() of the test build (plan section 4): { drawId, tick, items } or null.
//   Coordinates are canvas-local CSS px, angles in radians (0 = right, clockwise positive, as canvas).
//   Tests wait for drawId to change before reading (plan section 4: mouse moves, gesture changes and the start / end
//   of special aiming must redraw while the game is frozen).
// - Canvas geometry: world (1600 x 900) <-> canvas-local CSS px <-> client px, from getBoundingClientRect.
// - Synthetic pointer harness (same method as b3_webkit_synthetic_pointer.test.mjs, copied, not imported): PointerEvent
//   objects with a fixed pointerId per finger; setPointerCapture on a synthetic id is recorded instead of throwing;
//   after pointerup / pointercancel the recorded capture is released and lostpointercapture is dispatched.
//   isTrusted is false: these checks prove the handler logic in each engine, not real touch handling.
// - Page helpers (window.__c2): key plaque (C2.2), menu keycaps (C2.2), effective opacity, rectangles.
import { naval, getState, sleep, E, IS_WEBKIT, waitLayoutStill } from './browser.mjs';

export const DT = E.DT;
export const WORLD_W = E.WORLD_W;
export const WORLD_H = E.WORLD_H;
export const TAU = 2 * Math.PI;
export const DEG = Math.PI / 180;
export const wrap = (a) => a - TAU * Math.floor((a + Math.PI) / TAU);
export const angleOff = (a, b) => Math.abs(wrap(a - b));

// ---------- drawLog (plan section 4) ----------
export const ITEM_FIELDS = Object.freeze({
  reticle: ['x', 'y', 'scale', 'mode'],
  reloadRing: ['x', 'y', 'r', 'start', 'end', 'fraction'],
  specialRing: ['x', 'y', 'r', 'start', 'end', 'fraction', 'ready'],
  diamond: ['targetId', 'x', 'y', 'lineFrom', 'lineTo'],
  torpedoFan: ['x', 'y', 'r', 'center', 'start', 'end'],
  radarWave: ['shipId', 'wave', 'x', 'y', 'r', 'alpha'],
  radarRange: ['shipId', 'x', 'y', 'r', 'alpha'],
  radarIcon: ['shipId', 'x', 'y', 'angle'],
});
const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const pt = (v) => v && typeof v === 'object' && fin(v.x) && fin(v.y);

// Problems with the shape of one snapshot (types and fields of plan section 4).
export function snapshotProblems(d) {
  const out = [];
  if (!d || typeof d !== 'object') return [`drawLog() returned ${JSON.stringify(d)}, expected { drawId, tick, items }`];
  if (!Number.isSafeInteger(d.drawId)) out.push(`drawId ${JSON.stringify(d.drawId)} is not an integer`);
  if (!Number.isSafeInteger(d.tick)) out.push(`tick ${JSON.stringify(d.tick)} is not an integer`);
  if (!Array.isArray(d.items)) return [...out, `items ${JSON.stringify(d.items)} is not an array`];
  d.items.forEach((it, i) => {
    const f = it && ITEM_FIELDS[it.type];
    if (!f) { out.push(`item ${i}: unknown type ${JSON.stringify(it && it.type)}`); return; }
    for (const k of f) {
      const v = it[k];
      if (k === 'mode') { if (v !== 'gun' && v !== 'torpedo') out.push(`item ${i} ${it.type}.mode ${JSON.stringify(v)}`); }
      else if (k === 'ready') { if (typeof v !== 'boolean') out.push(`item ${i} ${it.type}.ready ${JSON.stringify(v)} not boolean`); }
      else if (k === 'lineFrom' || k === 'lineTo') { if (!pt(v)) out.push(`item ${i} ${it.type}.${k} ${JSON.stringify(v)} not {x, y}`); }
      else if (k === 'wave') { if (![0, 1, 2].includes(v)) out.push(`item ${i} radarWave.wave ${JSON.stringify(v)}`); }
      else if (k === 'targetId' || k === 'shipId') { if (!Number.isSafeInteger(v)) out.push(`item ${i} ${it.type}.${k} ${JSON.stringify(v)}`); }
      else if (!fin(v)) out.push(`item ${i} ${it.type}.${k} ${JSON.stringify(v)} not a finite number`);
    }
  });
  return out;
}

export async function drawLog(page) {
  return naval(page, 'drawLog');
}
export const items = (d, type) => (d && Array.isArray(d.items) ? d.items.filter((x) => x && x.type === type) : []);
export const types = (d) => (d && Array.isArray(d.items) ? [...new Set(d.items.map((x) => x && x.type))].sort() : []);

// Wait until drawLog().drawId differs from prevId (and, when wantTick is given, the snapshot's tick equals it).
export async function drawAfter(page, prevId, { timeout = 2000, wantTick = null, why = '' } = {}) {
  let d = null;
  for (const t0 = Date.now(); ;) {
    d = await drawLog(page);
    if (d && d.drawId !== prevId && (wantTick === null || d.tick === wantTick)) return d;
    if (Date.now() - t0 > timeout) break;
    await sleep(15);
  }
  throw new Error(`no new draw within ${timeout} ms${why ? ' after ' + why : ''}: drawLog() ${d ? `drawId ${d.drawId} (before ${prevId}), tick ${d.tick}${wantTick === null ? '' : `, wanted tick ${wantTick}`}` : 'null'} (plan section 4: drawId changes on every draw; frozen mouse moves, gesture changes and special aim start/end redraw)`);
}
// Run action and return the first draw after it.
export async function redraw(page, action, why = 'the action') {
  const d0 = await drawLog(page);
  await action();
  return drawAfter(page, d0 ? d0.drawId : null, { why });
}
// advance(n) on a frozen game; returns { s, d } with the state and the draw of the new tick.
export async function advanceDraw(page, n = 1) {
  const d0 = await drawLog(page);
  await naval(page, 'advance', n);
  const s = await getState(page);
  const d = await drawAfter(page, d0 ? d0.drawId : null, { wantTick: s.tick, why: `advance(${n})` });
  return { s, d };
}
// The draw of the current tick (forces nothing; waits until a snapshot with that tick exists).
export async function currentDraw(page) {
  const s = await getState(page);
  let d = await drawLog(page);
  for (const t0 = Date.now(); (!d || d.tick !== s.tick) && Date.now() - t0 < 2000;) { await sleep(15); d = await drawLog(page); }
  if (!d || d.tick !== s.tick) throw new Error(`drawLog() tick ${d && d.tick} never matched state tick ${s.tick}`);
  return { s, d };
}

// ---------- canvas geometry ----------
// v27.1: the first call on a page waits until the page layout is still (waitLayoutStill: scroll position, root and
// canvas rects unchanged for 300 ms), so client points built from the box stay valid; later calls read at once.
const stillPages = new WeakSet();
export async function canvasBox(page) {
  if (!stillPages.has(page)) { await waitLayoutStill(page); stillPages.add(page); }
  const b = await page.evaluate(() => {
    const c = document.querySelector('canvas[data-naval-canvas]');
    if (!c) return null;
    const r = c.getBoundingClientRect();
    return { left: r.left, top: r.top, width: r.width, height: r.height };
  });
  if (!b || !b.width) throw new Error('canvas[data-naval-canvas] missing or empty');
  return { ...b, ux: b.width / WORLD_W, uy: b.height / WORLD_H };
}
// v27.1: setup guard for tests that built client points from an earlier box: throws if the canvas moved or resized
// by more than 0.25 px since then (the expectation would be computed for the wrong place).
export async function boxUnchanged(page, box, label = '') {
  const b = await page.evaluate(() => { const r = document.querySelector('canvas[data-naval-canvas]').getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height }; });
  const d = Math.max(...['left', 'top', 'width', 'height'].map((k) => Math.abs(b[k] - box[k])));
  if (d > 0.25) throw new Error(`setup${label ? ' (' + label + ')' : ''}: the canvas moved since it was measured: ${JSON.stringify(box)} -> ${JSON.stringify(b)}`);
}
export const toLocal = (box, p) => ({ x: (p.x * box.width) / WORLD_W, y: (p.y * box.height) / WORLD_H });
export const toClient = (box, p) => ({ x: box.left + (p.x * box.width) / WORLD_W, y: box.top + (p.y * box.height) / WORLD_H });
export const clientToWorld = (box, c) => ({ x: ((c.x - box.left) * WORLD_W) / box.width, y: ((c.y - box.top) * WORLD_H) / box.height });
export const localToWorld = (box, l) => ({ x: (l.x * WORLD_W) / box.width, y: (l.y * WORLD_H) / box.height });
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// ---------- engine expectations ----------
export const gunOf = (cls) => E.SHIP_SPECS[cls].gun;
// Enemies that get a lead diamond (C2.4): alive red ships with visibility(state, 'green') > 0 inside the player's gun range.
export function diamondTargets(s) {
  const p = s.ships[0];
  const g = gunOf(p.cls);
  if (!p.isPlayer || !p.alive || !g) return [];
  const seen = E.visibility(s, 'green');
  return s.ships.filter((q) => q.team === 'red' && q.alive && (seen.get(q.id) || 0) > 0 && dist(p, q) <= g.range).map((q) => q.id).sort((a, b) => a - b);
}
// fireAt of a tap on the touch fire key (C2.11): autoTarget's aimPoint, else the remembered angle at gun range.
// Returns the point when a target exists, else the number angle (B tests compute their own point from it).
export function tapAim(s, angle) {
  const t = E.autoTarget(s, 0);
  if (t >= 0) {
    const a = E.aimPoint(s, 0, t);
    if (a) return a;
  }
  return angle;
}
// The point a DD torpedo tap aims at (C2.5): autoTarget's torpedo lead point, else null (bow).
export function torpedoTapAt(s) {
  const t = E.autoTarget(s, 0);
  return t >= 0 ? E.aimPoint(s, 0, t, E.DD_TORPEDO.speed) : null;
}
// Fan opening (C2.5): 2 x spacingDegrees + 4 degrees.
export const FAN_WIDTH = (2 * E.DD_TORPEDO.spacingDegrees + 4) * DEG;

// Torpedo events / headings of the player on one replayed step.
export const playerTorpedoes = (s) => s.torpedoes.filter((t) => t.sourceId === 0);
export const torpedoEvents = (s) => s.events.filter((e) => e.type === 'torpedo' && e.sourceId === 0).length;
export const fireEvents = (s) => s.events.filter((e) => e.type === 'fire' && e.sourceId === 0).length;
export const radarEvents = (s, id = 0) => s.events.filter((e) => e.type === 'radar' && e.sourceId === id).length;
export const IDLE = Object.freeze({ gear: 0, rudder: 0, fireAt: null, fireForward: false, special: false });
export const input = (o) => ({ ...IDLE, ...o });
export function replayStep(before, inp) {
  const s = structuredClone(before);
  E.step(s, inp);
  return s;
}
// New player torpedoes of `after` (one frame after `before`) vs a replay with `inp`: same count and headings within tol.
export function torpedoProblems(before, after, inp, tol, label) {
  const want = replayStep(before, inp);
  const n0 = playerTorpedoes(before).length;
  const got = playerTorpedoes(after).slice(n0 > 0 ? 0 : 0);
  const exp = playerTorpedoes(want);
  const out = [];
  if (torpedoEvents(after) !== torpedoEvents(want)) out.push(`${label}: ${torpedoEvents(after)} player torpedo events, replay has ${torpedoEvents(want)}`);
  if (got.length !== exp.length) out.push(`${label}: ${got.length} player torpedoes, replay has ${exp.length}`);
  else got.forEach((g, i) => { if (angleOff(g.heading, exp[i].heading) > tol) out.push(`${label}: torpedo ${i} heading ${g.heading.toFixed(6)}, replay ${exp[i].heading.toFixed(6)} (off ${angleOff(g.heading, exp[i].heading).toExponential(2)} > ${tol.toExponential(2)})`); });
  return out;
}
export function shellProblems(before, after, inp, tol, label) {
  const want = replayStep(before, inp);
  const got = after.shells.filter((x) => x.sourceId === 0);
  const exp = want.shells.filter((x) => x.sourceId === 0);
  const out = [];
  if (fireEvents(after) !== fireEvents(want)) out.push(`${label}: ${fireEvents(after)} player fire events, replay has ${fireEvents(want)}`);
  if (got.length !== exp.length) out.push(`${label}: ${got.length} player shells, replay has ${exp.length}`);
  else got.forEach((g, i) => { if (angleOff(g.heading, exp[i].heading) > tol) out.push(`${label}: shell ${i} heading ${g.heading.toFixed(6)}, replay ${exp[i].heading.toFixed(6)} (off ${angleOff(g.heading, exp[i].heading).toExponential(2)} > ${tol.toExponential(2)})`); });
  return out;
}

// ---------- scenario helpers (debug API only: placeShip, advance, getState) ----------
// Place ship `id` so that it is seen by green on the next step: next to the player, then advance(1).
// Returns the state after the step.
export async function makeSeen(page, ids, near = null) {
  const s0 = await getState(page);
  const p = near || s0.ships[0];
  let k = 0;
  for (const id of [].concat(ids)) {
    await naval(page, 'placeShip', id, p.x + 60 + 25 * k, p.y + 40 - 25 * k);
    k++;
  }
  await naval(page, 'advance', 1);
  const s = await getState(page);
  const seen = E.visibility(s, 'green');
  for (const id of [].concat(ids)) if (!((seen.get(id) || 0) > 0)) throw new Error(`setup: ship ${id} not visible to green after placing it next to the player`);
  return s;
}
// Place ship id so that its lead point (aimPoint from the player, speed optional) lands on `want` (world), by
// three corrections; returns { s, aim } of the final placement (no step is taken).
export async function placeLeadAt(page, id, want, speed) {
  let at = { ...want };
  let s = null;
  let aim = null;
  for (let i = 0; i < 4; i++) {
    await naval(page, 'placeShip', id, at.x, at.y);
    s = await getState(page);
    aim = E.aimPoint(s, 0, id, speed);
    if (!aim) throw new Error(`setup: aimPoint(state, 0, ${id}) is null (not visible or sunk)`);
    at = { x: at.x + (want.x - aim.x), y: at.y + (want.y - aim.y) };
  }
  return { s, aim };
}
// Move every red ship except `keep` far away (bottom-right corner area, spread), without stepping.
export async function parkReds(page, keep = []) {
  const s = await getState(page);
  let k = 0;
  for (const q of s.ships) {
    if (q.team !== 'red' || !q.alive || keep.includes(q.id)) continue;
    await naval(page, 'placeShip', q.id, 1560 - 30 * k, 870);
    k++;
  }
}

// ---------- synthetic pointer harness ----------
export const SYN_HARNESS = () => {
  if (window.__syn) return;
  const cap = new Map();
  const pending = new Set();
  const P = Element.prototype;
  const orig = { set: P.setPointerCapture, has: P.hasPointerCapture, rel: P.releasePointerCapture };
  P.setPointerCapture = function (id) {
    try { return orig.set.call(this, id); } catch (e) { if (!e || e.name !== 'NotFoundError') throw e; }
    cap.set(id, this);
    pending.add(id);
  };
  P.hasPointerCapture = function (id) { return cap.get(id) === this || orig.has.call(this, id); };
  P.releasePointerCapture = function (id) {
    if (cap.get(id) === this) { cap.delete(id); pending.delete(id); this.dispatchEvent(new PointerEvent('lostpointercapture', { pointerId: id, pointerType: 'touch', bubbles: true, composed: true })); return; }
    try { return orig.rel.call(this, id); } catch (e) { if (!e || e.name !== 'NotFoundError') throw e; }
  };
  const down = new Map();
  const init = (id, x, y, type, extra) => ({ pointerId: id, pointerType: type, isPrimary: down.size === 0 || [...down.keys()][0] === id, clientX: x, clientY: y, screenX: x, screenY: y, width: 1, height: 1, pressure: 0.5, bubbles: true, cancelable: true, composed: true, view: window, ...extra });
  const fire = (t, type, id, x, y, ptype, extra) => {
    if (pending.has(id) && cap.get(id)) { pending.delete(id); cap.get(id).dispatchEvent(new PointerEvent('gotpointercapture', { pointerId: id, pointerType: ptype, bubbles: true, composed: true })); }
    t.dispatchEvent(new PointerEvent(type, init(id, x, y, ptype, extra)));
  };
  const target = (id, x, y) => cap.get(id) || document.elementFromPoint(x, y) || document.body;
  const end = (type, id, x, y) => {
    const d = down.get(id);
    const ptype = d ? d.type : 'touch';
    const t = target(id, x, y);
    fire(t, type, id, x, y, ptype, { button: d && d.button === 2 ? 2 : 0, buttons: 0, pressure: 0 });
    down.delete(id);
    const c = cap.get(id);
    if (c) { cap.delete(id); c.dispatchEvent(new PointerEvent('lostpointercapture', { pointerId: id, pointerType: ptype, bubbles: true, composed: true })); }
    return t;
  };
  const desc = (t) => (t ? t.tagName + (t.getAttributeNames().filter((a) => a.startsWith('data-touch')).join(',') ? '[' + t.getAttributeNames().filter((a) => a.startsWith('data-touch')).join(',') + ']' : '') : null);
  window.__syn = {
    down(id, x, y, type = 'touch', button = 0) { const t = document.elementFromPoint(x, y); down.set(id, { x, y, type, button }); fire(t, 'pointerdown', id, x, y, type, { button, buttons: button === 2 ? 2 : 1 }); return desc(t); },
    move(id, x, y) { const d = down.get(id); const type = d ? d.type : 'touch'; if (d) { d.x = x; d.y = y; } fire(target(id, x, y), 'pointermove', id, x, y, type, { button: -1, buttons: d ? (d.button === 2 ? 2 : 1) : 0 }); },
    up(id, x, y) { end('pointerup', id, x, y); },
    cancel(id) { const p = down.get(id) || { x: 0, y: 0 }; end('pointercancel', id, p.x, p.y); },
    // Drop the capture of a pointer that is still down (no pointerup): lostpointercapture only.
    lose(id) { const c = cap.get(id); if (c) { cap.delete(id); c.dispatchEvent(new PointerEvent('lostpointercapture', { pointerId: id, pointerType: 'touch', bubbles: true, composed: true })); return true; } return false; },
    captured(id) { const c = cap.get(id); return c ? c.tagName : null; },
  };
};
export async function installSyn(page) {
  await page.evaluate(SYN_HARNESS);
}
export const syn = (page, op, ...args) => page.evaluate(([o, a]) => window.__syn[o](...a), [op, args]);

// ---------- page helpers (window.__c2) ----------
const PAGE = `
(() => {
  if (window.__c2) return;
  const c2 = {};
  const norm = (t) => String(t || '').replace(/\\s+/g, ' ').replace(/\\s*\\/\\s*/g, '/').trim();
  c2.norm = norm;
  c2.rect = (e) => { const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; };
  c2.eff = (e) => { let o = 1; for (let n = e; n && n.nodeType === 1; n = n.parentElement) o *= parseFloat(getComputedStyle(n).opacity); return o; };
  c2.shown = (e) => !!e && typeof e.checkVisibility === 'function' && e.checkVisibility({ checkVisibilityCSS: true }) && e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().height > 0;
  // C2.2 in-game key plaque: the deepest shown element inside the root (outside the pause layer and the menu) whose
  // text holds the plaque words (throttle, rudder, auto-aim, pause, W/S, Esc) and not the help sentence wording
  // ("to pause", "to fire"); at least 20 x 20 px.
  c2.plaques = () => {
    const root = window.__gh.root();
    if (!root) return [];
    const all = [...root.querySelectorAll('*')].filter((e) => {
      const t = norm(e.textContent);
      if (!/throttle/.test(t) || !/rudder/.test(t) || !/auto-aim/.test(t) || !/pause/.test(t) || !/W\\/S/.test(t) || !/Esc/.test(t)) return false;
      if (/to pause|to fire/.test(t)) return false;
      if (e.closest('[data-pause]') || e.closest('[data-over]')) return false;
      if (e.querySelector('button[data-action="start"]')) return false;
      const r = e.getBoundingClientRect();
      return c2.shown(e) && r.width >= 20 && r.height >= 20;
    });
    return all.filter((e) => !all.some((o) => o !== e && e.contains(o)));
  };
  c2.plaque = () => { const p = c2.plaques(); return p.length === 1 ? p[0] : null; };
  // Visual rows of an element: text nodes grouped by vertical centre, each row left to right, joined by spaces.
  c2.rows = (el) => {
    const parts = [];
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const wrapped = [];
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      if (!n.data.trim() || !n.parentElement || !c2.shown(n.parentElement)) continue;
      const rg = document.createRange();
      rg.selectNodeContents(n);
      const rs = [...rg.getClientRects()].filter((r) => r.width > 0 && r.height > 0);
      if (!rs.length) continue;
      const tops = new Set(rs.map((r) => Math.round(r.top + r.height / 2)));
      if (tops.size > 1) wrapped.push(n.data.trim());
      const b = rg.getBoundingClientRect();
      parts.push({ text: n.data, cy: b.top + b.height / 2, h: b.height, left: b.left });
    }
    parts.sort((a, b) => a.cy - b.cy);
    const rows = [];
    for (const p of parts) {
      const row = rows.find((r) => Math.abs(r.cy - p.cy) < Math.max(4, Math.min(r.h, p.h) / 2));
      if (row) row.parts.push(p); else rows.push({ cy: p.cy, h: p.h, parts: [p] });
    }
    return { rows: rows.map((r) => norm(r.parts.sort((a, b) => a.left - b.left).map((p) => p.text).join(' '))), wrapped };
  };
  c2.hudBox = () => { const t = document.querySelector('[data-hud="time"]'); let e = t; const root = window.__gh.root(); while (e && e.parentElement && e.parentElement !== root) e = e.parentElement; return e && e !== t ? e : null; };
  // C2.2 menu keycaps: visible kbd elements in the menu panel (the section with an h2 child holding Set sail).
  c2.menuPanel = () => {
    const root = window.__gh.root();
    let m = root && root.querySelector('button[data-action="start"]');
    while (m && m !== root && !(m.tagName === 'SECTION' && m.querySelector(':scope > h2'))) m = m.parentElement;
    return m && m !== root ? m : null;
  };
  c2.kbds = (scope) => [...(scope || window.__gh.root()).querySelectorAll('kbd')].filter((k) => c2.shown(k));
  c2.common = (els) => { if (!els.length) return null; let a = els[0]; while (a && !els.every((e) => a.contains(e))) a = a.parentElement; return a; };
  c2.stickyOf = (el, stop) => { for (let e = el; e && e !== stop; e = e.parentElement) if (getComputedStyle(e).position === 'sticky') return e; return null; };
  c2.fixedOf = (el, stop) => { for (let e = el; e && e !== stop; e = e.parentElement) { const p = getComputedStyle(e).position; if (p === 'sticky' || p === 'fixed') return e; } return null; };
  c2.scrollerOf = (el) => { for (let e = el.parentElement; e; e = e.parentElement) { const o = getComputedStyle(e).overflowY; if ((o === 'auto' || o === 'scroll') && e.scrollHeight > e.clientHeight + 1) return e; } return null; };
  c2.inter = (a, b) => { const l = Math.max(a.left, b.left), r = Math.min(a.right, b.right), t = Math.max(a.top, b.top), bo = Math.min(a.bottom, b.bottom); return r > l && bo > t ? { left: l, right: r, top: t, bottom: bo, width: r - l, height: bo - t } : null; };
  c2.overlap = (a, b, tol) => { const i = c2.inter(a, b); return !!i && i.width > (tol == null ? 0.5 : tol) && i.height > (tol == null ? 0.5 : tol); };
  c2.alpha = (c) => { c = String(c).trim(); if (c === 'transparent') return 0; let tok = null; if (/\\//.test(c)) tok = c.split('/').pop().replace(')', '').trim(); else if (/^rgba\\(/.test(c)) tok = (c.slice(5, -1).split(',')[3] || '1').trim(); return tok == null ? 1 : tok.endsWith('%') ? parseFloat(tok) / 100 : parseFloat(tok); };
  c2.rgb = (c) => { const m = String(c).match(/rgba?\\(([^)]*)\\)/); if (!m) return null; return m[1].split(/[\\s,/]+/).filter(Boolean).slice(0, 3).map((x) => Math.round(parseFloat(x))); };
  window.__c2 = c2;
})();
`;
export async function installC2(page) {
  await page.evaluate(PAGE);
}

// ---------- texts (C2.1, C2.2, C2.5, C2.7, C2.8) ----------
const DOT = '\u00b7';
export const C2_HELP = `W/S throttle ${DOT} A/D rudder ${DOT} Click to fire ${DOT} J auto-aim ${DOT} U or right-click special ${DOT} Esc to pause`;
export const C2_TOUCH_HELP = `Left stick to steer ${DOT} Fire button: tap to auto-aim, hold to aim ${DOT} Small button for special`;
export const C2_SCROLL_MORE = 'Scroll for more \u2193';
export const C2_WATCH_ONLY = 'Watch only. Turn your phone sideways to play.';
// Menu keycap row (C2.2 / C2.5): kbd texts and the row text (spaces around "/" removed, see __c2.norm).
export const KEYCAPS = ['W/S', 'A/D', 'Click', 'J', 'U', 'Right-click', 'Esc'];
export const KEYCAP_ROW = 'W/S throttle A/D rudder Click fire J auto-aim U/Right-click special Esc pause';
// In-game plaque rows (C2.2 with the C2.5 special row).
export function plaqueRows(cls) {
  const rows = ['W/S throttle', 'A/D rudder', 'Click fire', 'J auto-aim'];
  if (cls === 'DD') rows.push('U/Right-click torpedoes (tap: auto-aim)');
  if (cls === 'CA') rows.push('U/Right-click radar pulse');
  rows.push('Esc pause');
  return rows;
}
// Primary text colours of the site and the game (body text #B9C8D8, headings and buttons #EEF4FA); the secondary grey
// #8FA6BC of the old help line is not primary.
export const PRIMARY_TEXT = [[185, 200, 216], [238, 244, 250]];
export const SECONDARY_TEXT = [143, 166, 188];

export const AIM_KEY = 'naval-aim-assist';
// Mouse context sizes.
export const MOUSE_SIZES = [{ width: 1024, height: 768 }, { width: 1280, height: 800 }, { width: 1440, height: 900 }];
export const isWebkit = IS_WEBKIT;

// Seeds and a frozen DD/CA/BB match on the test build.
export const shipUrl = (ship, extra = {}) => ({ seed: 5, ship, difficulty: 'recruit', ...extra });

// Init script: freeze the game the moment the debug API is installed, so a match opened with ship=... stays at
// tick 0 (no animation frame runs before the test). Deterministic scenarios (sinking the player) rely on it.
export const FREEZE_AT_START = `(() => {
  let v;
  Object.defineProperty(window, '__naval', { configurable: true, get() { return v; }, set(x) { v = x; try { if (x && typeof x.freeze === 'function') x.freeze(); } catch (e) {} } });
})();`;
// Keep the player at the centre of the living red ships (every `every` ticks) until it sinks or `limit` ticks pass.
// onFrame(s) runs after every tick. Returns the state of the frame the player sank in, or null.
export async function sinkPlayer(page, limit, every = 10, onFrame = null) {
  for (let k = 0; k < limit; k++) {
    if (k % every === 0) {
      const s = await getState(page);
      const reds = s.ships.filter((q) => q.team === 'red' && q.alive);
      const cx = reds.reduce((a, q) => a + q.x, 0) / reds.length;
      const cy = reds.reduce((a, q) => a + q.y, 0) / reds.length;
      await naval(page, 'placeShip', 0, cx + 40, cy);
    }
    await naval(page, 'advance', 1);
    const s = await getState(page);
    if (onFrame) await onFrame(s);
    if (!s.ships[0].alive) return s;
  }
  return null;
}
