// Stage C2, plan C v3.9 C2.2 (menu keycaps) and C2.5 (keycap text with Right-click). ASCII-only.
// Mouse / keyboard contexts: the menu panel shows <kbd> keycaps W/S, A/D, Click, J, U, Right-click, Esc with the
// labels "throttle rudder fire auto-aim special pause" (row text, spaces around "/" removed:
// "W/S throttle A/D rudder Click fire J auto-aim U/Right-click special Esc pause"); every text node of the row is
// >= 15 px and in a primary text colour (#B9C8D8 or #EEF4FA; the old secondary grey #8FA6BC is not); the keycaps,
// Set sail and Watch sit in one sticky container (the nearest sticky ancestor of Set sail); the menu panel's
// scroll-padding-bottom equals that container's height (1.5 px) at 1280x800 and 760x600 (not a fixed 65 px);
// at 1024x768 right after Launch, Set sail and every keycap are fully inside the viewport and hit-test to themselves.
// Touch-only devices (pointer coarse): no visible kbd. GAME_COPY.help stays available to screen readers in the
// mouse menu (an element whose text is the sentence, or an aria-label / aria-describedby with it).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openGame, closeAll, devUrl, waitPhase, ensureLaunched, sleep, DEV } from './helpers/browser.mjs';
import { installC2, KEYCAPS, KEYCAP_ROW, PRIMARY_TEXT, C2_HELP, C2_TOUCH_HELP } from './helpers/c2.mjs';

async function menuAt(size, touch = false) {
  const o = await openGame({ path: devUrl({ seed: 5, launch: 1, debug: 1 }), size, touch });
  await ensureLaunched(o.page);
  await waitPhase(o.page, 'menu', 5000);
  await installC2(o.page);
  return o;
}
const readKeycaps = (page) => page.evaluate((primary) => {
  const c2 = window.__c2;
  const menu = c2.menuPanel();
  if (!menu) return { setup: 'no menu panel' };
  const kbds = c2.kbds(menu);
  const row = c2.common(kbds);
  const out = { kbd: kbds.map((k) => c2.norm(k.textContent)), problems: [] };
  if (!row) return out;
  out.row = c2.norm(row.textContent);
  const w = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    if (!n.data.trim() || !c2.shown(n.parentElement)) continue;
    const cs = getComputedStyle(n.parentElement);
    const fs = parseFloat(cs.fontSize);
    if (fs < 15 - 0.01) out.problems.push(`${JSON.stringify(n.data.trim())}: font-size ${fs}px < 15`);
    const rgb = c2.rgb(cs.color);
    if (!rgb || !primary.some((p) => p.every((v, i) => Math.abs(v - rgb[i]) <= 1))) out.problems.push(`${JSON.stringify(n.data.trim())}: colour ${cs.color} is not a primary text colour`);
  }
  const start = menu.querySelector('button[data-action="start"]');
  const watch = menu.querySelector('button[data-action="watch"]');
  const sticky = c2.stickyOf(start, menu.parentElement);
  if (!sticky) out.problems.push('Set sail has no position: sticky ancestor in the menu');
  else {
    if (!sticky.contains(watch)) out.problems.push('the sticky container of Set sail does not hold Watch');
    const outside = kbds.filter((k) => !sticky.contains(k)).map((k) => k.textContent);
    if (outside.length) out.problems.push(`keycaps outside the sticky container of Set sail: ${JSON.stringify(outside)}`);
    out.stickyHeight = sticky.getBoundingClientRect().height;
    out.scrollPadding = getComputedStyle(menu).scrollPaddingBottom;
  }
  return out;
}, PRIMARY_TEXT);

test('C2.2 / C2.5 [1280x800 mouse] menu keycaps: kbd texts and row text are the plan ones, >= 15 px, primary text colour, in the sticky container with Set sail and Watch', async () => {
  const o = await menuAt({ width: 1280, height: 800 });
  try {
    const k = await readKeycaps(o.page);
    assert.ok(!k.setup, k.setup);
    assert.deepEqual(k.kbd, KEYCAPS, 'visible kbd texts in the menu, in order');
    assert.equal(k.row, KEYCAP_ROW, 'keycap row text');
    assert.deepEqual(k.problems, []);
  } finally {
    await closeAll(o.context);
  }
});

for (const size of [{ width: 1280, height: 800 }, { width: 760, height: 600 }]) {
  test(`C2.2 [${size.width}x${size.height} mouse] the menu panel's scroll-padding-bottom equals the height of the sticky container (keycaps, Set sail, Watch) within 1.5 px`, async () => {
    const o = await menuAt(size);
    try {
      const k = await readKeycaps(o.page);
      assert.ok(!k.setup, k.setup);
      assert.ok(k.kbd.length === KEYCAPS.length, `kbd texts ${JSON.stringify(k.kbd)}`);
      assert.ok(typeof k.stickyHeight === 'number', `no sticky container: ${JSON.stringify(k.problems)}`);
      const pad = parseFloat(k.scrollPadding);
      assert.ok(Number.isFinite(pad) && Math.abs(pad - k.stickyHeight) <= 1.5, `scroll-padding-bottom ${k.scrollPadding}, sticky container height ${k.stickyHeight.toFixed(1)}`);
    } finally {
      await closeAll(o.context);
    }
  });
}

test('C2.2 [1024x768 mouse] right after Launch, Set sail, Watch and every keycap are fully inside the viewport and hit-test to themselves, without scrolling', async () => {
  const o = await openGame({ path: DEV, size: { width: 1024, height: 768 } });
  try {
    await o.page.locator('[data-game-frame] button[data-action="launch"]').click();
    await waitPhase(o.page, 'menu', 10000);
    await installC2(o.page);
    await sleep(500);
    const r = await o.page.evaluate(() => {
      const c2 = window.__c2;
      const y0 = window.scrollY;
      const menu = c2.menuPanel();
      const els = [menu.querySelector('button[data-action="start"]'), menu.querySelector('button[data-action="watch"]'), ...c2.kbds(menu)];
      const out = [];
      for (const e of els) {
        if (!e) { out.push('missing element'); continue; }
        const r = c2.rect(e);
        if (!window.__gh.inViewport(r)) out.push(`${window.__gh.desc(e)} ${JSON.stringify(r)} not fully inside 1024 x 768`);
        if (!window.__gh.hitsSelf(e)) out.push(`${window.__gh.desc(e)} does not hit-test to itself`);
      }
      return { out, kbds: c2.kbds(menu).length, moved: window.scrollY !== y0 };
    });
    assert.equal(r.kbds, KEYCAPS.length, 'visible keycaps');
    assert.deepEqual(r.out, []);
    assert.equal(r.moved, false);
  } finally {
    await closeAll(o.context);
  }
});

test('C2.2 / C2.1 [1280x800 mouse] GAME_COPY.help stays in the menu for screen readers (text, aria-label or aria-describedby); [812x375 and 1180x820 touch] no visible keycaps and the touch help is shown', async () => {
  const o = await menuAt({ width: 1280, height: 800 });
  try {
    const found = await o.page.evaluate((help) => {
      const c2 = window.__c2;
      const menu = c2.menuPanel();
      const kb = c2.kbds(menu).length;
      for (const e of menu.querySelectorAll('*')) {
        if (c2.norm(e.textContent) === c2.norm(help)) return { how: 'text', kb };
        if (e.getAttribute('aria-label') === help) return { how: 'aria-label', kb };
        const ids = (e.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean);
        if (ids.length && c2.norm(ids.map((i) => (document.getElementById(i) || {}).textContent || '').join(' ')) === c2.norm(help)) return { how: 'aria-describedby', kb };
      }
      return { how: null, kb };
    }, C2_HELP);
    assert.ok(found.kb > 0, 'the mouse menu shows no keycaps (C2.2)');
    assert.ok(found.how, 'GAME_COPY.help is not in the menu (text, aria-label or aria-describedby)');
  } finally {
    await closeAll(o.context);
  }
  for (const size of [{ width: 812, height: 375 }, { width: 1180, height: 820 }]) {
    const t = await menuAt(size, true);
    try {
      const r = await t.page.evaluate((th) => {
        const c2 = window.__c2;
        const menu = c2.menuPanel();
        return { kb: c2.kbds(menu).length, touchHelp: [...menu.querySelectorAll('*')].some((e) => c2.shown(e) && c2.norm(e.textContent) === c2.norm(th)) };
      }, C2_TOUCH_HELP);
      assert.deepEqual(r, { kb: 0, touchHelp: true }, `${size.width}x${size.height} touch menu`);
    } finally {
      await closeAll(t.context);
    }
  }
});
