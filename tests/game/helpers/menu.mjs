// Menu helpers for stage B2 (main plan 2.5, B plan v4 section 3 DOM). ASCII-only.
import { openDebug, waitPhase, naval } from './browser.mjs';

// Open the dev page with launch=1&debug=1 and no ship: the game root shows the menu.
export function openMenu(params = {}, opts = {}) {
  return openDebug({ seed: 1, ...params }, opts, 'menu');
}

// In-page menu helpers (window.__mr): read(), click(selector), setSlots(path). Installed by installMenu(page).
const MENU_SRC = `
(() => {
  const root = () => window.__gh.root();
  const read = () => {
    const r = root();
    const pressed = (sel, attr) => [...r.querySelectorAll(sel)].filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.getAttribute(attr));
    const tm = r.querySelector('[data-teammates]');
    const slots = [];
    const buttons = {};
    const problems = [];
    for (const k of [1, 2, 3]) {
      const s = r.querySelector('[data-teammate-slot="' + k + '"]');
      if (!s) { problems.push('[data-teammate-slot="' + k + '"] missing'); slots.push(null); continue; }
      const bs = [...s.querySelectorAll('button[data-teammate-class]')];
      const sel = bs.filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.getAttribute('data-teammate-class'));
      if (sel.length > 1) problems.push('slot ' + k + ': ' + sel.length + ' buttons pressed');
      slots.push(sel[0] || '');
      for (const b of bs) {
        const key = k + ':' + b.getAttribute('data-teammate-class');
        if (buttons[key]) problems.push('slot ' + k + ': two buttons for ' + key);
        buttons[key] = { enabled: !b.disabled, pressed: b.getAttribute('aria-pressed') === 'true', disabledAttr: b.hasAttribute('disabled') };
      }
    }
    const pts = r.querySelector('[data-teammate-points]');
    const start = r.querySelector('button[data-action="start"]');
    return {
      phase: r.getAttribute('data-phase'),
      ships: pressed('button[data-ship]', 'data-ship'),
      difficulties: pressed('button[data-difficulty]', 'data-difficulty'),
      rootDifficulty: r.getAttribute('data-difficulty'),
      teammatesVisible: !!tm && window.__gh.visible(tm),
      slots, buttons, problems,
      points: pts ? pts.textContent.replace(/\\s+/g, ' ').trim() : null,
      startDisabled: start ? !!start.disabled : null,
    };
  };
  // Click, then wait until two consecutive reads agree (React commits; at most about 100 ms).
  const click = async (sel) => {
    const els = root().querySelectorAll(sel);
    if (els.length !== 1) throw new Error(sel + ': ' + els.length + ' matches');
    els[0].click();
    let prev = null;
    for (let i = 0; i < 20; i++) {
      await window.__gh.settle();
      const cur = JSON.stringify(read());
      if (cur === prev) return;
      prev = cur;
    }
  };
  const slotSel = (k, c) => '[data-teammate-slot="' + k + '"] button[data-teammate-class="' + c + '"]';
  const setSlots = async (path) => {
    await click('button[data-action="clear-teammates"]');
    for (const [k, c] of path) await click(slotSel(k + 1, c));
  };
  window.__mr = { read, click, setSlots, slotSel };
})();
`;

export async function installMenu(page) {
  await page.evaluate(MENU_SRC);
}

export async function readMenu(page) {
  await installMenu(page);
  return page.evaluate(() => window.__mr.read());
}

// Click elements (by selector, inside the root) one after another. Each selector must match exactly one element.
export async function clicks(page, selectors) {
  await installMenu(page);
  await page.evaluate(async (sels) => { for (const s of sels) await window.__mr.click(s); }, selectors);
}

export const slotSel = (k, c) => `[data-teammate-slot="${k}"] button[data-teammate-class="${c}"]`;
export const SHIP = (c) => `button[data-ship="${c}"]`;
export const DIFF = (d) => `button[data-difficulty="${d}"]`;
export const ACT = (a) => `button[data-action="${a}"]`;

// Set the slots from empty (Clear) along a click path [[k0, cls], ...] (k0 0-based).
export async function setSlots(page, path) {
  await clicks(page, [ACT('clear-teammates'), ...path.map(([k, c]) => slotSel(k + 1, c))]);
}

export async function startMatch(page) {
  await clicks(page, [ACT('start')]);
  await waitPhase(page, 'playing', 5000);
  await naval(page, 'freeze');
}

// From playing: pause and go back to the menu.
export async function quitToMenu(page) {
  await page.evaluate(() => window.__gh.root().focus());
  await page.keyboard.press('Escape');
  await waitPhase(page, 'paused', 3000);
  await clicks(page, [`[data-pause] ${ACT('quit')}`]);
  await waitPhase(page, 'menu', 3000);
}

export const greenLineup = (s) => s.ships.filter((x) => x.team === 'green').sort((a, b) => a.id - b.id).map((x) => x.cls);
