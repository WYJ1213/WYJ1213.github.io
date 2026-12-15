// Stage B3, GB3 touch layout part (B plan section 3.1 layout rule and section 5 GB3, 12:56 UTC addendum).
// Interaction subset, touch, playing: own panel top-left, roster top-right below the pause key; both inside the
// viewport and not intersecting the joystick, fire key (B plan 4.6), special key, pause key or top HUD (time, score, streak); text >= 12 px
// (compact size below 420 px height). ASCII-only.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { openDebug, closeAll, naval, sizeName } from './helpers/browser.mjs';
import { INTERACTION, SIZE_CONCURRENCY } from './helpers/devices.mjs';
import { panelLayout, layoutProblems } from './helpers/panel.mjs';

describe('B3 GB3 own panel and roster, touch interaction subset', { concurrency: SIZE_CONCURRENCY }, () => {
  for (const size of INTERACTION) {
    it(`B3 GB3 [${sizeName(size)} touch] panel top-left, roster top-right below the pause key; inside the viewport; clear of joystick, fire, special, pause and top HUD; text >= 12 px`, async () => {
      const { page, context } = await openDebug({ seed: 5, ship: 'DD' }, { size, touch: true });
      try {
        await naval(page, 'freeze');
        const L = await panelLayout(page);
        const p = layoutProblems(L, ['joystick', 'fire', 'special', 'pause', 'time', 'score', 'streak']); // fire: B plan 4.6
        const mid = { x: (L.root.left + L.root.right) / 2, y: (L.root.top + L.root.bottom) / 2 };
        const c = (b) => ({ x: (b.left + b.right) / 2, y: (b.top + b.bottom) / 2 });
        if (L.own && !(c(L.own).x < mid.x && c(L.own).y < mid.y)) p.push(`own panel not top-left: ${JSON.stringify(L.own)}`);
        if (L.roster && !(c(L.roster).x > mid.x && c(L.roster).y < mid.y)) p.push(`roster not top-right: ${JSON.stringify(L.roster)}`);
        if (L.roster && L.pause && L.roster.top < L.pause.bottom - 0.5) p.push(`roster top ${L.roster.top} above the pause key bottom ${L.pause.bottom}`);
        const small = await page.evaluate(() => {
          const out = [];
          for (const sel of ['[data-hud="own"]', '[data-roster]']) {
            const root = document.querySelector(sel);
            if (!root) continue;
            const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
            for (let n = w.nextNode(); n; n = w.nextNode()) {
              const e = n.parentElement;
              if (!n.data.trim() || !window.__gh.visible(e)) continue;
              const fs = parseFloat(getComputedStyle(e).fontSize);
              if (fs < 12 - 0.01) out.push(`${sel} ${JSON.stringify(n.data.trim())}: ${fs}px`);
            }
          }
          return out;
        });
        p.push(...small);
        assert.deepEqual(p, []);
      } finally {
        await closeAll(context);
      }
    });
  }
});
