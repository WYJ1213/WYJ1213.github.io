// Stage B3, B plan section 4.6 (13:52-13:56 UTC) touch controls: layout, labels, data attributes and loose
// style checks. Runs on both engines (no CDP needed except the press check). ASCII-only.
// Layout (landscape touch, viewport edges; safe-area insets are 0 in the emulated devices), B plan 4.7 (14:50 UTC)
// sizes replacing the 4.6 ones:
//   normal: joystick diameter 104, left margin 40, bottom margin 28; fire diameter 88; special button box 56
//           (drawn circle 52, not measured), box centre at fire centre + (-72, -72);
//   compact (viewport height < 360): joystick 96, fire 80, special box 56 (drawn circle 48), side margins 24,
//           bottom 16, offset (-64, -64);
//   fire mirrors the joystick: (viewport width - fire centre x) = joystick centre x, same centre height (1 px);
//   all sizes within 1 px; joystick and fire are round; the special box (its touch area) is >= 56 x 56.
// All 35 sizes: the visible ones of joystick, fire, special, pause, own panel, roster and the top HUD items
// (time, score, streak) do not intersect pairwise (round keys compared as circles) and are inside the viewport.
// Landscape sizes are checked in a DD match, portrait sizes in the watch match they offer.
// Labels: fire aria-label = GAME_COPY.touch.fire, special aria-label = GAME_COPY.hud.specials[special] and no
// visible text; [data-touch-knob] inside the joystick; at the start fire data-ready "true" (reload 0) and
// data-aiming "false"; special data-ready "true".
// Style (option A, loose): for joystick, fire, special and pause: background colour and the centre stop of a
// background gradient have alpha <= 0.35; backdrop-filter or -webkit-backdrop-filter is set; box-shadow is set.
// Pressing the fire and special keys (CDP touch, Chromium only) changes transform or box-shadow.
// Special key face (v14, after the real 4.7 build): the 56 box may be a transparent hit area with the glass face on
// an inner element. The drawn circle is taken to be the descendant of button[data-touch-special] that is round,
// 52 +- 1 px (compact 48 +- 1) and centred on the box within 1 px; it must exist. For the special key the
// background alpha checks apply to the box and the face, and backdrop-filter / box-shadow must be set on the box or
// the face; the press check passes when the box or the face changes transform or box-shadow. Opacity and dodge
// (b3_touch_opacity_dodge) stay on the button.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { openDebug, openGame, closeAll, devUrl, naval, waitPhase, ensureLaunched, touchScreen, sizeName, sleep, CDP_SKIP } from './helpers/browser.mjs';
import { LANDSCAPE, PORTRAIT, SIZE_CONCURRENCY } from './helpers/devices.mjs';
import { shapes, shapesIntersect, centreOf } from './helpers/touch.mjs';
import { B2_HUD, B3_TOUCH } from './helpers/copy_expected.mjs';

const SELS = {
  joystick: '[data-touch-joystick]', fire: 'button[data-touch-fire]', special: 'button[data-touch-special]', pause: 'button[data-action="pause"]',
  own: '[data-hud="own"]', roster: '[data-roster]', time: '[data-hud="time"]', score: '[data-hud="score"]', streak: '[data-hud="streak"]',
};
const HUD_ITEMS = new Set(['time', 'score', 'streak']);
const KEYS = ['joystick', 'fire', 'special', 'pause'];

export function expectedLayout(vw, vh) {
  const c = vh < 360;
  const d = c ? { stick: 96, fire: 80, special: 56, side: 24, bottom: 16, off: 64 } : { stick: 104, fire: 88, special: 56, side: 40, bottom: 28, off: 72 }; // B plan 4.7
  const stick = { cx: d.side + d.stick / 2, cy: vh - d.bottom - d.stick / 2, dia: d.stick };
  const fire = { cx: vw - stick.cx, cy: stick.cy, dia: d.fire };
  const special = { cx: fire.cx - d.off, cy: fire.cy - d.off, dia: d.special };
  return { compact: c, stick, fire, special };
}

function pairProblems(S, vw, vh) {
  const out = [];
  const names = Object.keys(S);
  for (const n of names) {
    const b = S[n];
    if (b.left < -0.5 || b.top < -0.5 || b.right > vw + 0.5 || b.bottom > vh + 0.5) out.push(`${n}: box ${JSON.stringify([b.left, b.top, b.right, b.bottom].map((v) => +v.toFixed(1)))} outside the ${vw} x ${vh} viewport`);
  }
  for (let i = 0; i < names.length; i++) {
    for (let j = i + 1; j < names.length; j++) {
      if (HUD_ITEMS.has(names[i]) && HUD_ITEMS.has(names[j])) continue; // the HUD items form one bar
      if (shapesIntersect(S[names[i]], S[names[j]])) out.push(`${names[i]} intersects ${names[j]}`);
    }
  }
  return out;
}

// Page-side: the drawn face of the special key (see the header), or null.
const FACE_SRC = `(btn, dia) => {
  const b = btn.getBoundingClientRect();
  const bx = b.left + b.width / 2;
  const by = b.top + b.height / 2;
  for (const e of btn.querySelectorAll('*')) {
    const r = e.getBoundingClientRect();
    const cs = getComputedStyle(e);
    if (!r.width || cs.display === 'none' || cs.visibility === 'hidden') continue;
    const m = Math.min(r.width, r.height);
    const rad = (v) => (String(v).trim().endsWith('%') ? (parseFloat(v) / 100) * m : parseFloat(v) || 0);
    const round = Math.abs(r.width - r.height) <= 1 && ['borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomLeftRadius', 'borderBottomRightRadius'].every((k) => rad(cs[k].split(' ')[0]) >= m / 2 - 0.5);
    if (round && Math.abs(r.width - dia) <= 1 && Math.abs(r.height - dia) <= 1 && Math.hypot(r.left + r.width / 2 - bx, r.top + r.height / 2 - by) <= 1) return e;
  }
  return null;
}`;

// The special key's face, or a problem listing the descendants' boxes.
async function faceProblems(page) {
  return page.evaluate((src) => {
    const face = (0, eval)(src);
    const btn = window.__gh.root().querySelector('button[data-touch-special]');
    if (!btn) return [];
    const dia = innerHeight < 360 ? 48 : 52;
    if (face(btn, dia)) return [];
    const b = btn.getBoundingClientRect();
    const d = [...btn.querySelectorAll('*')].slice(0, 8).map((e) => { const r = e.getBoundingClientRect(); return `${e.tagName.toLowerCase()} ${r.width.toFixed(1)}x${r.height.toFixed(1)} at (${(r.left + r.width / 2 - b.left - b.width / 2).toFixed(1)}, ${(r.top + r.height / 2 - b.top - b.height / 2).toFixed(1)}) radius ${getComputedStyle(e).borderTopLeftRadius}`; });
    return [`special: no round descendant ${dia} +- 1 px centred on the box (drawn circle, 4.7); descendants: ${d.length ? d.join('; ') : 'none'}`];
  }, FACE_SRC);
}

async function styleProblems(page) {
  return page.evaluate(([keys, src]) => {
    const face = (0, eval)(src);
    const sel = { joystick: '[data-touch-joystick]', fire: 'button[data-touch-fire]', special: 'button[data-touch-special]', pause: 'button[data-action="pause"]' };
    const alphaOf = (c) => {
      const m = String(c).match(/rgba?\(([^)]*)\)/);
      if (!m) return /transparent/.test(c) ? 0 : 1;
      const parts = m[1].split(/[\s,/]+/).filter(Boolean);
      if (parts.length < 4) return 1;
      const a = parts[3];
      return a.endsWith('%') ? parseFloat(a) / 100 : parseFloat(a);
    };
    const out = [];
    for (const k of keys) {
      const e = window.__gh.root().querySelector(sel[k]);
      if (!e) { out.push(`${k}: missing`); continue; }
      // Special: the box and its drawn face (if found); other keys: the element itself.
      const f = k === 'special' ? face(e, innerHeight < 360 ? 48 : 52) : null;
      const els = f ? [[k, e], [`${k} face`, f]] : [[k, e]];
      let bfAny = false;
      let shAny = false;
      for (const [name, x] of els) {
        const cs = getComputedStyle(x);
        const bgA = alphaOf(cs.backgroundColor);
        if (bgA > 0.35) out.push(`${name}: background-color ${cs.backgroundColor} alpha ${bgA} > 0.35`);
        const img = cs.backgroundImage || '';
        if (/gradient/.test(img)) {
          const first = img.match(/(rgba?\([^)]*\)|transparent)/);
          const a = first ? alphaOf(first[1]) : 1;
          if (a > 0.35) out.push(`${name}: gradient centre stop ${first && first[1]} alpha ${a} > 0.35`);
        }
        if ([cs.backdropFilter, cs.webkitBackdropFilter, cs.getPropertyValue('-webkit-backdrop-filter')].some((v) => v && v !== 'none')) bfAny = true;
        if (cs.boxShadow && cs.boxShadow !== 'none') shAny = true;
      }
      const where = f ? ' (box or face)' : '';
      if (!bfAny) out.push(`${k}: no backdrop-filter / -webkit-backdrop-filter${where}`);
      if (!shAny) out.push(`${k}: no box-shadow${where}`);
    }
    return out;
  }, [KEYS, FACE_SRC]);
}

describe('B3 4.6 touch controls, landscape touch sizes', { concurrency: SIZE_CONCURRENCY }, () => {
  for (const size of LANDSCAPE) {
    it(`B3 4.6 / 4.7 [${sizeName(size)} touch] joystick / fire / special diameters, margins, mirror symmetry and special offset (4.7 ${size.height < 360 ? 'compact' : 'normal'} sizes); joystick and fire round, special box >= 56; no pairwise intersection with pause, panel, roster, HUD; inside the viewport; labels, knob, data-ready / data-aiming; glass style`, async () => {
      const { page, context } = await openDebug({ seed: 3, ship: 'DD' }, { size, touch: true });
      try {
        await naval(page, 'freeze');
        const { shapes: S, vw, vh } = await shapes(page, SELS);
        const p = [];
        for (const k of KEYS) if (!S[k]) p.push(`${k} (${SELS[k]}) missing or not visible`);
        for (const k of ['own', 'roster', 'time']) if (!S[k]) p.push(`${k} missing or not visible`);
        const X = expectedLayout(vw, vh);
        const near = (a, b) => Math.abs(a - b) <= 1;
        for (const [k, e] of [['joystick', X.stick], ['fire', X.fire], ['special', X.special]]) {
          const s = S[k];
          if (!s) continue;
          if (k !== 'special' && !s.round) p.push(`${k}: not round (${s.width.toFixed(1)} x ${s.height.toFixed(1)}, border-radius < half)`);
          if (k === 'special' && (s.width < 56 - 0.01 || s.height < 56 - 0.01)) p.push(`special touch area ${s.width.toFixed(1)} x ${s.height.toFixed(1)} < 56 x 56`);
          if (!near(s.width, e.dia) || !near(s.height, e.dia)) p.push(`${k}: ${s.width.toFixed(1)} x ${s.height.toFixed(1)}, expected diameter ${e.dia}`);
          if (!near(s.cx, e.cx) || !near(s.cy, e.cy)) p.push(`${k}: centre (${s.cx.toFixed(1)}, ${s.cy.toFixed(1)}), expected (${e.cx}, ${e.cy})`);
        }
        if (S.joystick && S.fire) {
          if (Math.abs((vw - S.fire.cx) - S.joystick.cx) > 1) p.push(`symmetry: fire centre to the right edge ${(vw - S.fire.cx).toFixed(1)}, joystick centre to the left edge ${S.joystick.cx.toFixed(1)}`);
          if (Math.abs(S.fire.cy - S.joystick.cy) > 1) p.push(`symmetry: centre heights ${S.fire.cy.toFixed(1)} / ${S.joystick.cy.toFixed(1)}`);
        }
        if (S.fire && S.special && (!near(S.special.cx - S.fire.cx, -(X.compact ? 64 : 72)) || !near(S.special.cy - S.fire.cy, -(X.compact ? 64 : 72)))) {
          p.push(`special offset from fire (${(S.special.cx - S.fire.cx).toFixed(1)}, ${(S.special.cy - S.fire.cy).toFixed(1)})`);
        }
        p.push(...pairProblems(S, vw, vh));
        const attrs = await page.evaluate(() => {
          const r = window.__gh.root();
          const f = r.querySelector('button[data-touch-fire]');
          const sp = r.querySelector('button[data-touch-special]');
          const j = r.querySelector('[data-touch-joystick]');
          return {
            fire: f && { label: f.getAttribute('aria-label'), ready: f.getAttribute('data-ready'), aiming: f.getAttribute('data-aiming') },
            special: sp && { label: sp.getAttribute('aria-label'), text: sp.textContent.replace(/\s+/g, '').trim(), ready: sp.getAttribute('data-ready') },
            knobs: j ? j.querySelectorAll('[data-touch-knob]').length : 0,
          };
        });
        if (!attrs.fire || attrs.fire.label !== B3_TOUCH.fire || attrs.fire.ready !== 'true' || attrs.fire.aiming !== 'false') p.push(`fire attributes ${JSON.stringify(attrs.fire)}, expected label ${B3_TOUCH.fire}, data-ready "true", data-aiming "false"`);
        if (!attrs.special || attrs.special.label !== B2_HUD.specials.torpedo || attrs.special.text !== '' || attrs.special.ready !== 'true') p.push(`special attributes ${JSON.stringify(attrs.special)}, expected label ${B2_HUD.specials.torpedo}, no text, data-ready "true"`);
        if (attrs.knobs !== 1) p.push(`${attrs.knobs} [data-touch-knob] inside the joystick`);
        p.push(...(await faceProblems(page)));
        p.push(...(await styleProblems(page)));
        assert.deepEqual(p, []);
      } finally {
        await closeAll(context);
      }
    });
  }
});

describe('B3 4.6 portrait touch sizes: watch match controls and panels do not intersect and stay inside the viewport', { concurrency: SIZE_CONCURRENCY }, () => {
  for (const size of PORTRAIT) {
    it(`B3 4.6 [${sizeName(size)} touch] watch match: visible ones of pause, roster, HUD, touch keys pairwise clear and inside the viewport`, async () => {
      const { page, context } = await openGame({ path: devUrl({ seed: 8, launch: 1, debug: 1 }), size, touch: true });
      try {
        await ensureLaunched(page);
        await waitPhase(page, 'rotate', 5000);
        const w = await centreOf(page, '[data-rotate-hint] button[data-action="watch"]');
        assert.ok(w, 'watch button missing');
        await page.locator('[data-rotate-hint] button[data-action="watch"]').click();
        await waitPhase(page, 'playing', 5000);
        await naval(page, 'freeze');
        const { shapes: S, vw, vh } = await shapes(page, SELS);
        assert.ok(S.pause && S.roster, `watch match lacks ${['pause', 'roster'].filter((k) => !S[k]).join(', ')}`);
        assert.deepEqual(pairProblems(S, vw, vh), []);
      } finally {
        await closeAll(context);
      }
    });
  }
});

describe('B3 4.6 other cases', { concurrency: 3 }, () => {
  it('B3 4.6 [812x375 touch] CA: special aria-label is GAME_COPY.hud.specials.radar; BB: no special key, fire key present', async () => {
    for (const [ship, want] of [['CA', B2_HUD.specials.radar], ['BB', null]]) {
      const { page, context } = await openDebug({ seed: 3, ship }, { size: { width: 812, height: 375 }, touch: true });
      try {
        const a = await page.evaluate(() => {
          const r = window.__gh.root();
          const sp = [...r.querySelectorAll('button[data-touch-special]')].filter((e) => window.__gh.visible(e));
          return { special: sp.map((e) => e.getAttribute('aria-label')), fire: !!r.querySelector('button[data-touch-fire]') };
        });
        assert.deepEqual(a, { special: want ? [want] : [], fire: true }, ship);
      } finally {
        await closeAll(context);
      }
    }
  });

  it('B3 4.6 [812x375 touch] pressing the fire and special keys changes their transform or box-shadow (special: the box or its drawn face; held with CDP touch, then cancelled)', { skip: CDP_SKIP }, async () => {
    const { page, context } = await openDebug({ seed: 3, ship: 'DD' }, { size: { width: 812, height: 375 }, touch: true });
    const touch = await touchScreen(context, page);
    try {
      await naval(page, 'freeze');
      const p = [];
      for (const sel of ['button[data-touch-fire]', 'button[data-touch-special]']) {
        // The face is located once before the press (a pressed face may be scaled) and then read by its index.
        const faceIdx = sel.includes('special') ? await page.evaluate(([s, src]) => { const e = window.__gh.root().querySelector(s); const f = (0, eval)(src)(e, innerHeight < 360 ? 48 : 52); return f ? [...e.querySelectorAll('*')].indexOf(f) : -1; }, [sel, FACE_SRC]) : -1;
        const look = () => page.evaluate(([s, i]) => {
          const e = window.__gh.root().querySelector(s);
          const f = i >= 0 ? e.querySelectorAll('*')[i] : null;
          const st = (x) => { const cs = getComputedStyle(x); return { t: cs.transform, sh: cs.boxShadow }; };
          return f ? { box: st(e), face: st(f) } : st(e);
        }, [sel, faceIdx]);
        const c = await centreOf(page, sel);
        const before = await look();
        await touch.start([{ x: c.x, y: c.y, id: 0 }]);
        await sleep(350); // past any transition
        const during = await look();
        await touch.cancel();
        if (JSON.stringify(before) === JSON.stringify(during)) p.push(`${sel}: transform and box-shadow unchanged while pressed${before.face ? ' (box and drawn face)' : ''} (${JSON.stringify(before)})`);
      }
      assert.deepEqual(p, []);
    } finally {
      await touch.detach();
      await closeAll(context);
    }
  });
});

it('B3 4.6 helper: expected layout (pure)', () => {
  const n = expectedLayout(812, 375);
  assert.deepEqual([n.compact, n.stick.cx, n.stick.cy, n.fire.cx, n.special.cx, n.special.cy, n.special.dia], [false, 92, 295, 720, 648, 223, 56]);
  const c = expectedLayout(568, 320);
  assert.deepEqual([c.compact, c.stick.cx, c.stick.cy, c.fire.cx, c.fire.dia, c.special.cx, c.special.cy], [true, 72, 256, 496, 80, 432, 192]);
});
