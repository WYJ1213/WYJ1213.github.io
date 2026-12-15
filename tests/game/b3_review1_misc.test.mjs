// B plan 4.8 (review round 1, Yanjie 16:09 UTC) items 3, 4 and 5, and review gap (e) records read failure.
// Runs on both engines. ASCII-only.
// Item 3: on a touch device in a non-fullscreen state (menu), resizes do not scroll: after the page is scrolled
//   (a 3000 px spacer is appended to body so it can scroll), viewport heights 315 / 375 / 335 leave scrollY as it
//   was (1 px) and no scrollIntoView / scrollTo / scrollBy call is made (wrapped before the page loads).
// Item 4: with the root focused while playing, keydowns with Ctrl / Meta / Alt (Control+p, Meta+r, Meta+d,
//   Control+w, Alt+a, Meta+e) are not defaultPrevented (read by a window bubble listener added last), do not change
//   the phase, and the next 15 frames equal a Node replay with no input. Meta: D held, Meta down, Meta up with no D
//   keyup (macOS drops it) -> the next 30 frames have no rudder; Meta down, D down -> no rudder while Meta is held
//   and after Meta is released.
// Item 5: watch match: [data-focus-hint] not visible (root unfocused) and no visible element with the focusHint
//   text; forced end green / red / draw: [data-over] visible text contains GAME_COPY.end.watchWin / watchLoss /
//   watchDraw and none of the words Sunk, Damage, Accuracy, Score; no [data-stat] visible.
// Gap (e): localStorage.getItem throws, and reading window.localStorage throws (Safari blocked storage): the page
//   loads, Launch shows the menu, the three [data-record] values show 0, and there is no pageerror.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openGame, openDebug, closeAll, devUrl, naval, getState, waitPhase, ensureLaunched, rootFocus, numbersIn, replay, sleep, IDLE } from './helpers/browser.mjs';
import { openMenu, clicks, ACT } from './helpers/menu.mjs';
import { assertStateNear } from './helpers/approx.mjs';
import { A_SCALARS, A_GROUPS, B3_END } from './helpers/copy_expected.mjs';

const inp = (o) => ({ ...IDLE, ...o });

test('B3 4.8 item 3 [812x375 touch, menu] page scrolled, then viewport height 315 / 375 / 335: scrollY unchanged and no scrollIntoView / scrollTo / scrollBy from the page', async () => {
  const spy = `(() => {
    window.__scrollCalls = [];
    const wrap = (obj, name) => { const f = obj[name]; obj[name] = function (...a) { window.__scrollCalls.push(name); return f.apply(this, a); }; };
    wrap(Element.prototype, 'scrollIntoView'); wrap(Element.prototype, 'scrollTo'); wrap(Element.prototype, 'scrollBy');
    wrap(window, 'scrollTo'); wrap(window, 'scrollBy'); wrap(window, 'scroll');
  })();`;
  const o = await openGame({ path: devUrl({ launch: 1 }), size: { width: 812, height: 375 }, touch: true, initScript: spy });
  try {
    await ensureLaunched(o.page);
    await waitPhase(o.page, 'menu');
    await o.page.evaluate(() => { const d = document.createElement('div'); d.style.height = '3000px'; d.setAttribute('data-test-spacer', ''); document.body.append(d); });
    await o.page.evaluate(() => { window.scrollTo(0, 150); window.__scrollCalls.length = 0; });
    await sleep(200);
    const y0 = await o.page.evaluate(() => window.scrollY);
    assert.ok(y0 >= 100, `setup: scrollY ${y0} after scrollTo(0, 150)`);
    const problems = [];
    for (const h of [315, 375, 335]) {
      await o.page.setViewportSize({ width: 812, height: h });
      await sleep(600);
      const r = await o.page.evaluate(() => ({ y: window.scrollY, calls: window.__scrollCalls.slice(), phase: window.__gh.phase() }));
      if (Math.abs(r.y - y0) > 1) problems.push(`height ${h}: scrollY ${r.y}, was ${y0}`);
      if (r.calls.length) problems.push(`height ${h}: page called ${r.calls.join(', ')}`);
      if (r.phase !== 'menu') problems.push(`height ${h}: phase ${r.phase}`);
    }
    assert.deepEqual(problems, []);
    assert.deepEqual(o.errors, [], 'page errors');
  } finally {
    await closeAll(o.context);
  }
});

test('B3 4.8 item 4 [1280x800 mouse] keydowns with Ctrl / Meta / Alt are not handled and not defaultPrevented; game keys held when Meta goes down are cleared when Meta is released', async () => {
  const { page, context } = await openDebug({ seed: 7, ship: 'DD' });
  try {
    await naval(page, 'freeze');
    await rootFocus(page);
    await page.evaluate(() => { window.__kd16 = []; window.addEventListener('keydown', (e) => window.__kd16.push([e.key, e.ctrlKey, e.metaKey, e.altKey, e.defaultPrevented])); });
    // Sanity: a plain W is handled here (gear 2 -> 3).
    let s = await getState(page);
    await page.keyboard.press('w');
    await naval(page, 'advance', 15);
    assertStateNear(await getState(page), replay(replay(s, 1, inp({ gear: 1 })), 14, null), 'setup: a plain W (gear up one step on the next frame)');
    const problems = [];
    for (const combo of ['Control+p', 'Meta+r', 'Meta+d', 'Control+w', 'Alt+a', 'Meta+e']) {
      s = await getState(page);
      await page.keyboard.press(combo);
      await sleep(50);
      const ph = await page.evaluate(() => window.__gh.phase());
      if (ph !== 'playing') { problems.push(`${combo}: phase ${ph}`); break; }
      await naval(page, 'advance', 15);
      try { assertStateNear(await getState(page), replay(s, 15, null), `${combo}`); } catch (e) { problems.push(`${combo}: the game reacted (${String(e.message).split('\n')[0]})`); }
    }
    const kd = await page.evaluate(() => window.__kd16);
    for (const [key, c, m, a, prevented] of kd) if ((c || m || a) && prevented) problems.push(`keydown ${key} (ctrl ${c}, meta ${m}, alt ${a}) was defaultPrevented`);
    assert.ok(kd.some((x) => x[0] === 'p' && x[1]) && kd.some((x) => x[0] === 'r' && x[2]), `setup: modified keydowns not seen: ${JSON.stringify(kd)}`);
    assert.deepEqual(problems, []);
    // D held, then Meta down and up with no D keyup: the rudder is cleared on Meta release.
    s = await getState(page);
    await page.keyboard.down('d');
    await naval(page, 'advance', 10);
    assertStateNear(await getState(page), replay(s, 10, inp({ rudder: 1 })), 'setup: D held turns');
    await page.keyboard.down('Meta');
    await page.keyboard.up('Meta');
    await sleep(50);
    s = await getState(page);
    await naval(page, 'advance', 30);
    assertStateNear(await getState(page), replay(s, 30, null), 'D was held when Meta went down: after Meta is released the rudder must be cleared (B plan 4.8 item 4)');
    await page.keyboard.up('d');
    // Meta down, then D: ignored while Meta is held and after it is released.
    s = await getState(page);
    await page.keyboard.down('Meta');
    await page.keyboard.down('d');
    await naval(page, 'advance', 10);
    assertStateNear(await getState(page), replay(s, 10, null), 'Meta+D (held) turned the ship');
    await page.keyboard.up('Meta');
    await sleep(50);
    s = await getState(page);
    await naval(page, 'advance', 30);
    assertStateNear(await getState(page), replay(s, 30, null), 'after Meta+D and Meta released (D still down, no keyup): the ship turned');
    await page.keyboard.up('d');
    assert.equal(await page.evaluate(() => window.__gh.phase()), 'playing');
  } finally {
    await closeAll(context);
  }
});

test('B3 4.8 item 5 [1280x800 mouse] watch match: no take-the-helm hint while the root has no focus', async () => {
  const { page, context } = await openMenu({ seed: 12 });
  try {
    await clicks(page, [ACT('watch')]);
    await waitPhase(page, 'playing', 5000);
    await naval(page, 'freeze');
    await page.evaluate(() => { document.activeElement && document.activeElement.blur(); });
    await sleep(300);
    const r = await page.evaluate((hint) => {
      const fh = document.querySelector('[data-focus-hint]');
      const byText = [...window.__gh.root().querySelectorAll('*')].filter((e) => window.__gh.visible(e) && e.textContent.replace(/\s+/g, ' ').trim() === hint).map((e) => window.__gh.desc(e));
      return { fh: !!fh && window.__gh.visible(fh), byText, active: document.activeElement === window.__gh.root() };
    }, A_SCALARS.focusHint);
    assert.equal(r.active, false, 'setup: the root still has focus');
    assert.deepEqual([r.fh, r.byText], [false, []], 'take-the-helm hint visible in a watch match (B plan 4.8 item 5)');
  } finally {
    await closeAll(context);
  }
});

for (const [winner, key] of [['green', 'watchWin'], ['red', 'watchLoss'], ['draw', 'watchDraw']]) {
  test(`B3 4.8 item 5 [1280x800 mouse] watch match forced to ${winner}: end layer shows GAME_COPY.end.${key} and no Sunk / Damage / Accuracy / Score`, async () => {
    const { page, context } = await openMenu({ seed: 12 });
    try {
      await clicks(page, [ACT('watch')]);
      await waitPhase(page, 'playing', 5000);
      await naval(page, 'freeze');
      await naval(page, 'forceResult', winner);
      await waitPhase(page, 'over', 3000);
      const o = await page.evaluate(() => {
        const e = document.querySelector('[data-over]');
        return e && { visible: window.__gh.visible(e), text: e.innerText.replace(/\s+/g, ' ').trim(), stats: [...e.querySelectorAll('[data-stat]')].filter((x) => window.__gh.visible(x)).map((x) => x.getAttribute('data-stat')) };
      });
      assert.ok(o && o.visible, '[data-over] not visible');
      const problems = [];
      if (!o.text.includes(B3_END[key])) problems.push(`end layer text ${JSON.stringify(o.text)} lacks ${JSON.stringify(B3_END[key])}`);
      for (const w of Object.values(A_GROUPS.stats)) if (new RegExp(`\\b${w}\\b`).test(o.text)) problems.push(`end layer shows ${JSON.stringify(w)}: ${JSON.stringify(o.text)}`);
      if (o.stats.length) problems.push(`visible [data-stat]: ${o.stats.join(', ')}`);
      assert.deepEqual(problems, []);
    } finally {
      await closeAll(context);
    }
  });
}

const BLOCKERS = {
  'localStorage.getItem throws': `Storage.prototype.getItem = function () { throw new DOMException('blocked', 'SecurityError'); };`,
  'reading window.localStorage throws': `Object.defineProperty(window, 'localStorage', { configurable: true, get() { throw new DOMException('blocked', 'SecurityError'); } });`,
};
for (const [name, script] of Object.entries(BLOCKERS)) {
  test(`B3 review gap (e) [1280x800 mouse] ${name}: Launch shows the menu, records show 0, no pageerror`, async () => {
    const o = await openGame({ path: devUrl({}), initScript: script });
    try {
      const probe = await o.page.evaluate(() => { try { window.localStorage.getItem('x'); return 'no throw'; } catch (e) { return e.name; } });
      assert.equal(probe, 'SecurityError', 'setup: storage not blocked');
      await ensureLaunched(o.page);
      await waitPhase(o.page, 'menu');
      const t = await o.page.evaluate(() => Object.fromEntries(['best-streak', 'best-score', 'streak'].map((k) => { const e = document.querySelector(`[data-record="${k}"]`); return [k, e && window.__gh.visible(e) ? e.textContent : null]; })));
      for (const [k, v] of Object.entries(t)) assert.ok(v !== null && JSON.stringify(numbersIn(v)) === '[0]', `[data-record="${k}"] ${JSON.stringify(v)}`);
      assert.deepEqual(o.errors, [], 'page errors');
    } finally {
      await closeAll(o.context);
    }
  });
}
