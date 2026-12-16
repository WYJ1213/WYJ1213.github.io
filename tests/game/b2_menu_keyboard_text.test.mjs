// Stage B2: menu parts of GT13 (Space on a focused menu button activates it) and GT16 (B plan v4 section 5: Tab
// reaches every visible enabled button; disabled teammate buttons carry the native disabled attribute and are not
// in the Tab order), and 2.5 "every visible text comes from GAME_COPY (numbers and m:ss excepted)". ASCII-only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { closeAll, naval, waitPhase, tabReach, rootFocus, TAB_KEY } from './helpers/browser.mjs';
import { openMenu, readMenu, clicks, SHIP, ACT, slotSel, startMatch } from './helpers/menu.mjs';
import { allGameTexts, loadSiteGameTexts, loadGameCopy, c2PlanWordTexts } from './helpers/copy_expected.mjs';

test('B2 GT13 menu: Space and Enter on a focused (not selected) ship button activate it', async () => {
  const { page, context } = await openMenu();
  try {
    for (const key of [' ', 'Enter']) {
      const m = await readMenu(page);
      const other = ['DD', 'CA', 'BB'].find((c) => !m.ships.includes(c));
      await page.locator(SHIP(other)).focus();
      await page.keyboard.press(key);
      await page.evaluate(() => window.__gh.settle());
      assert.deepEqual((await readMenu(page)).ships, [other], `after ${JSON.stringify(key)} on ${other}`);
    }
  } finally {
    await closeAll(context);
  }
});

test('B2 GT16 menu: every visible enabled button is reachable by Tab and named; disabled teammate buttons have the disabled attribute and are never focused', async () => {
  const { page, context } = await openMenu();
  try {
    // Full DD lineup BB, BB, DD: many teammate buttons are not selectable.
    await clicks(page, [SHIP('DD'), ACT('clear-teammates'), slotSel(1, 'BB'), slotSel(2, 'BB'), slotSel(3, 'DD')]);
    const m = await readMenu(page);
    const disabled = Object.entries(m.buttons).filter(([, b]) => !b.enabled);
    assert.ok(disabled.length >= 5, `setup: only ${disabled.length} disabled teammate buttons`);
    assert.deepEqual(disabled.filter(([, b]) => !b.disabledAttr).map(([k]) => k), [], 'disabled without the native attribute');
    const r = await tabReach(page, 120);
    assert.ok(r.list.length >= 10, `only ${r.list.length} visible enabled buttons in the menu`);
    assert.deepEqual(r.missing, [], 'not reachable by Tab');
    assert.deepEqual(r.noName, [], 'no text or aria-label');
    await rootFocus(page);
    let landed = 0;
    for (let i = 0; i < 80; i++) {
      await page.keyboard.press(TAB_KEY);
      if (await page.evaluate(() => !!document.activeElement && document.activeElement.disabled === true)) landed++;
    }
    assert.equal(landed, 0, 'Tab focused a disabled button');
  } finally {
    await closeAll(context);
  }
});

// 2.5: each visible text node in the root, after removing every game text, numbers, m:ss and separators, is empty.
async function foreignTexts(page, texts) {
  return page.evaluate((list) => {
    const sorted = [...list].sort((a, b) => b.length - a.length);
    const r = window.__gh.root();
    const out = [];
    const w = document.createTreeWalker(r, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const p = n.parentElement;
      if (!p || p.closest('canvas,script,style') || !window.__gh.visible(p)) continue;
      const t = n.data.replace(/\s+/g, ' ').trim();
      if (!t) continue;
      let rest = t;
      for (const s of sorted) rest = rest.split(s).join(' ');
      rest = rest.replace(/\d+:\d\d/g, ' ').replace(/\d+/g, ' ').replace(/[\s/:%\u2014.,()+-]/g, '');
      if (rest) out.push(JSON.stringify(t));
    }
    return out;
  }, [...texts]);
}

test('B2 2.5 visible texts in the menu, HUD, pause layer and end layer all come from GAME_COPY or the two site texts of B plan 4.3 (site.harbourPage.gameTitle, .launch) (numbers, m:ss and separators excepted)', async () => {
  const site = await loadSiteGameTexts();
  const { page, context } = await openMenu();
  // v26 (C plan v3.9 C2.2 / C2.4): plus the GAME_COPY texts made only of C2 plan words (keycaps, key plaque rows,
  // Aim assist On / Off), whose copy.ts keys the plan leaves open (b3_gt10_copy_exact limits them to those words).
  const texts = [...allGameTexts(), ...c2PlanWordTexts(await loadGameCopy()), site.gameTitle, site.launch];
  try {
    const bad = {};
    bad.menu = await foreignTexts(page, texts);
    await startMatch(page);
    await page.evaluate(() => { document.activeElement && document.activeElement.blur(); });
    bad.playing = await foreignTexts(page, texts);
    await rootFocus(page);
    await page.keyboard.press('Escape');
    await waitPhase(page, 'paused', 3000);
    bad.paused = await foreignTexts(page, texts);
    await clicks(page, [`[data-pause] ${ACT('resume')}`]);
    await waitPhase(page, 'playing', 3000);
    await naval(page, 'forceResult', 'green');
    await waitPhase(page, 'over', 3000);
    bad.over = await foreignTexts(page, texts);
    assert.deepEqual(bad, { menu: [], playing: [], paused: [], over: [] });
  } finally {
    await closeAll(context);
  }
});
