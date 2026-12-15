// T15 Contact page (plan v2-6 T15 row, sections 4.1, 4.2, 4.4, D15 for the decorations).
// Copy scenarios run in real time (the plan gives no virtual clock for T15); each uses a fresh browser context and
// waits for html[data-copy-ready="true"] before clicking. Times are measured in the page with performance.now():
// the click time is taken by a capture-phase click listener, status changes by a MutationObserver.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { makeSite, loadCopy, pollUntil, sleep, waitForJsReady } from './helpers/site.mjs';
import { rootTextReport, textProblems } from './helpers/text.mjs';
import { CONTACT_LINES, CONTACT_DECORATIONS } from './helpers/expected.mjs';

const copy = loadCopy();
const site = makeSite();
after(() => site.close());

const C = copy.contactPage;
const EMAIL = C.email;
const VIEWPORTS = [{ width: 1280, height: 800 }, { width: 375, height: 812 }];

for (const vp of VIEWPORTS) {
  test(`T15 [${vp.width}x${vp.height}] before copying, main#contact-page visible text is exactly the 4.1 Contact lines in order (status empty); decorations only [data-badge] "RT", 5 [data-morse-letter] H E L L O, [data-morse-code] dots/dashes (plan v2-6 4.4)`, async () => {
    const { page, context } = await site.open({ viewport: vp, path: '/contact/' });
    try {
      await waitForJsReady(page, 5000).catch(() => {});
      const r = await page.evaluate(rootTextReport, { root: 'main#contact-page', lines: CONTACT_LINES, decorations: CONTACT_DECORATIONS });
      const p = textProblems(r, '/contact/');
      const status = await page.evaluate(() => [...document.querySelectorAll('[data-copy-status]')].map((e) => window.__norm(e.textContent)));
      if (JSON.stringify(status) !== JSON.stringify([''])) p.push(`[data-copy-status] must exist once and be empty before copying, got ${JSON.stringify(status)}`);
      assert.deepEqual(p, [], p.join('\n'));
    } finally {
      await context.close();
    }
  });
}

let cached;
function structure() {
  cached ??= (async () => {
    const { page, context } = await site.open({ path: '/contact/' });
    try {
      return await page.evaluate(() => {
        const main = document.querySelector('main#contact-page');
        if (!main) return null;
        const norm = window.__norm;
        const all = (sel) => [...main.querySelectorAll(sel)];
        return {
          h1: all('h1').map((h) => norm(h.textContent)),
          badges: all('[data-badge]').map((b) => norm(b.textContent)),
          display: all('p[data-email-display]').map((p) => norm(p.textContent)),
          displayAny: all('[data-email-display]').length,
          copyBtn: all('[data-copy-email]').map((b) => ({ tag: b.tagName.toLowerCase(), type: b.getAttribute('type'), text: norm(b.textContent) })),
          mailto: all('a[data-mailto]').map((a) => ({ href: a.getAttribute('href'), text: norm(a.textContent) })),
          status: all('[data-copy-status]').map((s) => ({ tag: s.tagName.toLowerCase(), live: s.getAttribute('aria-live'), text: s.textContent })),
          lighthouse: all('[data-lighthouse]').length,
          links: all('a[data-link]').map((a) => ({
            key: a.getAttribute('data-link'), href: a.getAttribute('href'), target: a.getAttribute('target'),
            rel: (a.getAttribute('rel') || '').toLowerCase().split(/\s+/).filter(Boolean),
            texts: [...a.querySelectorAll('*')].map((e) => norm(e.textContent)),
          })),
          chibi: all('button[data-chibi]').map((b) => b.getAttribute('data-chibi')),
        };
      });
    } finally {
      await context.close();
    }
  })();
  return cached;
}

test('T15 structure: main#contact-page, h1 "Contact", [data-badge] "RT", one [data-lighthouse] (plan v2-6 4.2)', async () => {
  const s = await structure();
  assert.notEqual(s, null, 'main#contact-page not found');
  assert.deepEqual(s.h1, [C.heading]);
  assert.deepEqual(s.badges, [C.badge]);
  assert.equal(s.lighthouse, 1, '[data-lighthouse] count');
});

test(`T15 structure: <p data-email-display> "${EMAIL}", <button type="button" data-copy-email> "${C.copyButton}", <p data-copy-status aria-live="polite"> initially empty (plan v2-6 4.2)`, async () => {
  const s = await structure();
  assert.notEqual(s, null, 'main#contact-page not found');
  assert.deepEqual(s.display, [EMAIL], 'p[data-email-display]');
  assert.equal(s.displayAny, 1, '[data-email-display] count');
  assert.deepEqual(s.copyBtn, [{ tag: 'button', type: 'button', text: C.copyButton }]);
  assert.deepEqual(s.status, [{ tag: 'p', live: 'polite', text: '' }]);
});

test(`T15 a[data-mailto] href is exactly "mailto:${EMAIL}", text "${C.mailtoButton}" (plan v2-6 T15)`, async () => {
  const s = await structure();
  assert.notEqual(s, null, 'main#contact-page not found');
  assert.deepEqual(s.mailto, [{ href: `mailto:${EMAIL}`, text: C.mailtoButton }]);
});

test('T15 3 link cards a[data-link] linkedin, github (new tab, noopener, home-page addresses), resume -> /resume/, each with its 4.1 title and text (plan v2-6 4.2)', async () => {
  const s = await structure();
  assert.notEqual(s, null, 'main#contact-page not found');
  assert.deepEqual(s.links.map((l) => [l.key, l.href]), C.links.map((l) => [l.key, l.href]));
  for (const l of s.links.slice(0, 2)) {
    assert.equal(l.target, '_blank', `a[data-link="${l.key}"] target`);
    assert.ok(l.rel.includes('noopener'), `a[data-link="${l.key}"] rel ${JSON.stringify(l.rel)}`);
  }
  for (const [i, l] of s.links.entries()) {
    assert.ok(l.texts.includes(C.links[i].title), `a[data-link="${l.key}"] has no element with text ${JSON.stringify(C.links[i].title)}`);
    assert.ok(l.texts.includes(C.links[i].text), `a[data-link="${l.key}"] has no element with text ${JSON.stringify(C.links[i].text)}`);
  }
});

test('T15 main#contact-page has button[data-chibi="signals"] (plan v2-6 4.2)', async () => {
  const s = await structure();
  assert.notEqual(s, null, 'main#contact-page not found');
  assert.deepEqual(s.chibi, ['signals']);
});

// ---------- copy scenarios ----------
const RECORDER = () => {
  window.__log = [];
  window.__clickT = null;
  const read = () => {
    const st = document.querySelector('[data-copy-status]');
    const btn = document.querySelector('[data-copy-email]');
    return { status: st ? window.__norm(st.textContent) : null, button: btn ? window.__norm(btn.textContent) : null };
  };
  let last = read();
  window.__log.push({ t: performance.now(), ...last });
  new MutationObserver(() => {
    const cur = read();
    if (cur.status !== last.status || cur.button !== last.button) { last = cur; window.__log.push({ t: performance.now(), ...cur }); }
  }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
  document.addEventListener('click', (e) => { if (e.target && e.target.closest && e.target.closest('[data-copy-email]') && window.__clickT === null) window.__clickT = performance.now(); }, true);
  return true;
};

async function openCopy({ permissions = [], initScript } = {}) {
  const errors = [];
  const dialogs = [];
  const { page, context } = await site.open({
    path: '/contact/',
    contextOptions: { permissions },
    beforeGoto: async (p) => {
      p.on('pageerror', (e) => errors.push(String(e && e.message ? e.message : e)));
      p.on('dialog', (d) => { dialogs.push(d.type()); d.dismiss().catch(() => {}); });
      if (initScript) await p.addInitScript(initScript);
    },
  });
  const ready = await pollUntil(page, () => document.documentElement.getAttribute('data-copy-ready') === 'true', null, { timeout: 10000 });
  if (!ready) { await context.close(); throw new Error('html[data-copy-ready="true"] did not appear within 10 s (plan v2-6 4.2)'); }
  await page.evaluate(RECORDER);
  return { page, context, errors, dialogs };
}

// Analyse a status log: first appearance of `text`, how long it stayed, when it was cleared.
export function analyseStatus(log, clickT, text) {
  const i = log.findIndex((e) => e.status === text);
  if (i < 0) return { appeared: false, statuses: [...new Set(log.map((e) => e.status))] };
  const next = log.slice(i + 1).find((e) => e.status !== text);
  return {
    appeared: true,
    appearAfter: log[i].t - clickT,
    held: next ? next.t - log[i].t : Infinity,
    clearedAfter: next && next.status === '' ? next.t - clickT : null,
    nextStatus: next ? next.status : null,
    statuses: [...new Set(log.map((e) => e.status))],
    buttons: [...new Set(log.map((e) => e.button))],
  };
}

function statusProblems(a, text) {
  const p = [];
  if (!a.appeared) return [`status never became ${JSON.stringify(text)}; statuses seen ${JSON.stringify(a.statuses)}`];
  if (!(a.appearAfter <= 1000)) p.push(`status appeared ${Math.round(a.appearAfter)} ms after the click (> 1000)`);
  if (!(a.held >= 2000)) p.push(`status held ${Math.round(a.held)} ms (< 2000) before changing to ${JSON.stringify(a.nextStatus)}`);
  if (a.clearedAfter === null) p.push(`status not cleared to "" (next status ${JSON.stringify(a.nextStatus)})`);
  else if (!(a.clearedAfter <= 5000)) p.push(`status cleared ${Math.round(a.clearedAfter)} ms after the click (> 5000)`);
  const others = a.statuses.filter((s) => s !== '' && s !== text);
  if (others.length) p.push(`other status texts seen: ${JSON.stringify(others)}`);
  return p;
}

test('T15 helper: status-log analysis on examples', () => {
  const T = 'ok';
  const L = (...e) => e.map(([t, status, button = 'Copy address']) => ({ t, status, button }));
  assert.deepEqual(statusProblems(analyseStatus(L([0, ''], [150, T], [2350, '']), 100, T), T), []);
  assert.equal(statusProblems(analyseStatus(L([0, ''], [1200, T], [3500, '']), 100, T), T).length, 1, 'late appearance');
  assert.equal(statusProblems(analyseStatus(L([0, ''], [150, T], [1900, '']), 100, T), T).length, 1, 'held too short');
  assert.equal(statusProblems(analyseStatus(L([0, ''], [150, T]), 100, T), T).length, 1, 'never cleared');
  assert.equal(statusProblems(analyseStatus(L([0, ''], [150, T], [5200, '']), 100, T), T).length, 1, 'cleared too late');
  assert.equal(statusProblems(analyseStatus(L([0, ''], [150, 'x'], [2400, '']), 100, T), T).length, 1, 'never shown');
});

test(`T15 copy (1) success: sentinel replaced by the address, status "${C.copySuccess}" within 1 s, held >= 2.0 s, cleared within 5 s; button text unchanged`, async () => {
  const { page, context } = await openCopy({ permissions: ['clipboard-read', 'clipboard-write'] });
  try {
    await page.evaluate(() => navigator.clipboard.writeText('sentinel-0000'));
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), 'sentinel-0000', 'could not set the clipboard sentinel');
    await page.click('[data-copy-email]');
    await sleep(5600);
    const { log, clickT, clip } = await page.evaluate(async () => ({ log: window.__log, clickT: window.__clickT, clip: await navigator.clipboard.readText() }));
    assert.notEqual(clickT, null, 'click not recorded');
    const a = analyseStatus(log, clickT, C.copySuccess);
    const p = statusProblems(a, C.copySuccess);
    if (clip !== EMAIL) p.push(`clipboard is ${JSON.stringify(clip)}, expected ${JSON.stringify(EMAIL)}`);
    const buttons = [...new Set(log.map((e) => e.button))];
    if (JSON.stringify(buttons) !== JSON.stringify([C.copyButton])) p.push(`button texts seen ${JSON.stringify(buttons)}`);
    assert.deepEqual(p, [], p.join('\n'));
  } finally {
    await context.close();
  }
});

const REJECT_INIT = () => {
  window.__wt = 0;
  const f = function writeText() { window.__wt += 1; return Promise.reject(new DOMException('denied by test', 'NotAllowedError')); };
  try { Object.defineProperty(Clipboard.prototype, 'writeText', { value: f, configurable: true, writable: true }); } catch (e) { /* ignore */ }
  try { if (navigator.clipboard) Object.defineProperty(navigator.clipboard, 'writeText', { value: f, configurable: true, writable: true }); } catch (e) { /* ignore */ }
};
const NO_API_INIT = () => {
  try { Object.defineProperty(Navigator.prototype, 'clipboard', { get: () => undefined, configurable: true }); } catch (e) { /* ignore */ }
  try { Object.defineProperty(navigator, 'clipboard', { get: () => undefined, configurable: true }); } catch (e) { /* ignore */ }
};

for (const [name, init, counted] of [['(2) writeText rejects', REJECT_INIT, true], ['(3) navigator.clipboard is undefined', NO_API_INIT, false]]) {
  test(`T15 copy ${name}: ${counted ? 'writeText called exactly once, ' : ''}address selected, status "${C.copyFailure}" within 1 s, held >= 2.0 s, cleared within 5 s; no page error, no dialog`, async () => {
    const { page, context, errors, dialogs } = await openCopy({ initScript: init });
    try {
      if (!counted) assert.equal(await page.evaluate(() => navigator.clipboard), undefined, 'test setup: navigator.clipboard should be undefined');
      await page.click('[data-copy-email]');
      const within = await pollUntil(page, ({ email, fail, counted: c }) => {
        const st = document.querySelector('[data-copy-status]');
        const sel = String(getSelection());
        return (!c || window.__wt === 1) && sel === email && st && window.__norm(st.textContent) === fail;
      }, { email: EMAIL, fail: C.copyFailure, counted }, { timeout: 1000, interval: 20 });
      const snap = await page.evaluate(() => ({ wt: window.__wt, sel: String(getSelection()), status: (document.querySelector('[data-copy-status]') || {}).textContent }));
      const p = [];
      if (!within) p.push(`within 1 s: writeText calls ${snap.wt}, selection ${JSON.stringify(snap.sel)}, status ${JSON.stringify(snap.status)}`);
      await sleep(5600);
      const { log, clickT, wt } = await page.evaluate(() => ({ log: window.__log, clickT: window.__clickT, wt: window.__wt }));
      if (counted && wt !== 1) p.push(`writeText called ${wt} times in total (expected exactly 1)`);
      p.push(...statusProblems(analyseStatus(log, clickT, C.copyFailure), C.copyFailure));
      const buttons = [...new Set(log.map((e) => e.button))];
      if (JSON.stringify(buttons) !== JSON.stringify([C.copyButton])) p.push(`button texts seen ${JSON.stringify(buttons)}`);
      if (errors.length) p.push(`pageerror x${errors.length}: ${errors.join(' | ').slice(0, 300)}`);
      if (dialogs.length) p.push(`dialogs opened: ${dialogs.join(', ')}`);
      assert.deepEqual(p, [], p.join('\n'));
    } finally {
      await context.close();
    }
  });
}

test('T15 JavaScript disabled: the 4.1 Contact lines are visible, a[data-mailto] and the 3 a[data-link] are visible with their hrefs (plan v2-6 T15)', async () => {
  const { page, context } = await site.open({ path: '/contact/', javaScriptEnabled: false });
  try {
    const r = await page.evaluate(rootTextReport, { root: 'main#contact-page', lines: CONTACT_LINES, decorations: CONTACT_DECORATIONS });
    const p = textProblems(r, '/contact/ (no JS)').filter((x) => !x.includes('extra visible text') && !x.includes('decoration'));
    const links = await page.evaluate(() => [...document.querySelectorAll('main#contact-page a[data-mailto], main#contact-page a[data-link]')].map((a) => ({ href: a.getAttribute('href'), visible: window.__visible(a) })));
    const want = [`mailto:${EMAIL}`, ...C.links.map((l) => l.href)];
    if (JSON.stringify(links.map((l) => l.href)) !== JSON.stringify(want)) p.push(`link hrefs ${JSON.stringify(links.map((l) => l.href))}, expected ${JSON.stringify(want)}`);
    for (const l of links) if (!l.visible) p.push(`link ${l.href} not visible`);
    assert.deepEqual(p, [], p.join('\n'));
  } finally {
    await context.close();
  }
});

// Review row R8 (plan v2-6): every click first empties the status and then writes it, so a screen reader announces a
// second copy within 2.2 s. Recorded with a MutationObserver on [data-copy-status] (TEST_RECORD I25): the status counts
// as emptied after the second click when (a) a callback sees it empty, (b) a characterData record has an empty old
// value, or (c) a childList record removes nodes holding the whole previous text and adds none.
const EMPTY_RECORDER = () => {
  window.__empty = { armed: false, seen: [] };
  const st = document.querySelector('[data-copy-status]');
  if (!st) return false;
  let prev = window.__norm(st.textContent);
  new MutationObserver((records) => {
    for (const r of records) {
      if (!window.__empty.armed) continue;
      if (r.type === 'characterData' && window.__norm(r.oldValue || '') === '') window.__empty.seen.push('characterData old value empty');
      if (r.type === 'childList' && r.addedNodes.length === 0 && r.removedNodes.length > 0) {
        const removed = window.__norm([...r.removedNodes].map((n) => n.textContent).join(' '));
        if (removed && removed === prev) window.__empty.seen.push('childList removed the whole text');
      }
    }
    const now = window.__norm(st.textContent);
    if (window.__empty.armed && now === '') window.__empty.seen.push('callback saw empty');
    if (now) prev = now;
  }).observe(st, { subtree: true, childList: true, characterData: true, characterDataOldValue: true });
  return true;
};

test(`T15 (R8) copy clicked twice 500 ms apart (success scenario): after the second click the status is emptied before "${C.copySuccess}" is written again`, async () => {
  const { page, context, errors } = await openCopy({ permissions: ['clipboard-read', 'clipboard-write'] });
  try {
    assert.ok(await page.evaluate(EMPTY_RECORDER), '[data-copy-status] not found');
    const shown = () => pollUntil(page, (t) => window.__norm((document.querySelector('[data-copy-status]') || {}).textContent || '') === t, C.copySuccess, { timeout: 1000, interval: 10 });
    await page.click('button[data-copy-email]');
    assert.ok(await shown(), 'first click: success text not shown within 1 s');
    await sleep(500);
    await page.evaluate(() => { window.__empty.armed = true; });
    await page.click('button[data-copy-email]');
    assert.ok(await shown(), 'second click: success text not shown within 1 s');
    await sleep(100);
    const seen = await page.evaluate(() => window.__empty.seen);
    assert.ok(seen.length > 0, 'the status was never emptied between the second click and the new text');
    assert.deepEqual(errors, [], 'pageerror');
  } finally {
    await context.close();
  }
});
