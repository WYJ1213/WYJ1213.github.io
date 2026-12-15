// Stage B1, B plan section 4.3 (13:17 UTC): the Launch button label and the menu title come from
// src/content/site.ts (site.harbourPage.launch, site.harbourPage.gameTitle), passed in as props. Expected values
// are read by importing site.ts (helpers/copy_expected.mjs loadSiteGameTexts), never hard-coded. Checked on the
// Harbour page of the test build and of the production build (v20; were the dev and prod pages): before Launch the only launch button shows exactly the site label; after Launch the menu
// has a visible element whose whole text is the site title. Also: the pause layer's resume button shows
// GAME_COPY.resume ("Continue"). ASCII-only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openGame, closeAll, DEV, PROD, waitPhase, rootFocus, openDebug } from './helpers/browser.mjs';
import { loadSiteGameTexts, A_SCALARS } from './helpers/copy_expected.mjs';

async function launchAndTitle(path, prod) {
  const site = await loadSiteGameTexts();
  const o = await openGame({ path, prod });
  try {
    const btn = o.page.locator('button[data-action="launch"]');
    assert.equal(await btn.count(), 1, 'button[data-action="launch"] count');
    const label = (await btn.evaluate((b) => b.textContent)).replace(/\s+/g, ' ').trim();
    assert.equal(label, site.launch, 'Launch button text must equal site.harbourPage.launch');
    await btn.click();
    await waitPhase(o.page, 'menu', 10000);
    const titles = await o.page.evaluate((t) => {
      const r = window.__gh.root();
      return [...r.querySelectorAll('*')].filter((e) => e.textContent.replace(/\s+/g, ' ').trim() === t && window.__gh.visible(e) && ![...e.children].some((c) => c.textContent.replace(/\s+/g, ' ').trim() === t)).length;
    }, site.gameTitle);
    assert.ok(titles >= 1, `the menu has no visible element whose text is site.harbourPage.gameTitle ${JSON.stringify(site.gameTitle)}`);
  } finally {
    await closeAll(o.context);
  }
}

test('B1 4.3 /harbour/ test build: Launch label = site.harbourPage.launch; menu title = site.harbourPage.gameTitle', () => launchAndTitle(DEV, false));
test('B1 4.3 /harbour/ production build: Launch label = site.harbourPage.launch; menu title = site.harbourPage.gameTitle', () => launchAndTitle(PROD, true));

test('B1 4.3 pause layer: the resume button text is GAME_COPY.resume "Continue"', async () => {
  const { page, context } = await openDebug({ seed: 3, ship: 'DD' });
  try {
    await rootFocus(page);
    await page.keyboard.press('Escape');
    await waitPhase(page, 'paused', 3000);
    const t = await page.locator('[data-pause] button[data-action="resume"]').evaluate((b) => b.textContent.replace(/\s+/g, ' ').trim());
    assert.equal(t, A_SCALARS.resume);
  } finally {
    await closeAll(context);
  }
});
