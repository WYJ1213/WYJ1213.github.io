// T22 lighthouse on /contact/ (plan v2-6 T22 row; D15).
// (1) page.clock.install() and right away page.clock.pauseAt(install time + 1000 ms), both before navigation; an init
//     script registers a MutationObserver on document (subtree attributes) that logs every data-lit change of
//     [data-lighthouse] with Date.now(). After data-js-ready, page.clock.runFor(10) steps cover one full HELLO round and
//     the first two signals of the next round; after every step a snapshot (time, data-lit, letter states, code text)
//     is taken. Durations come from the observer log; letter states and the code line are checked on snapshots that
//     are more than 25 ms away from any planned switch (the plan's timing tolerance is +/- 20 ms).
// (2) reduced motion: data-lit "false", all letters done, the full code line, unchanged after runFor(10000).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { makeSite, loadCopy, waitForJsReady } from './helpers/site.mjs';

const copy = loadCopy();
const site = makeSite();
after(() => site.close());

const U = 170;
const MORSE = { H: '....', E: '.', L: '.-..', O: '---' };
const WORD = copy.contactPage.morseLetters; // H E L L O
const DOT = '•';
const DASH = '—';
const sym = (c) => (c === '.' ? DOT : DASH);

// Planned schedule of one round, from the first switch-on (t = 0): segments with lit state, letter and symbol index.
export function schedule() {
  const seg = [];
  let t = 0;
  WORD.forEach((ch, i) => {
    const code = MORSE[ch];
    [...code].forEach((c, j) => {
      const on = c === '.' ? U : 3 * U;
      seg.push({ start: t, end: t + on, lit: true, letter: i, symbol: j });
      t += on;
      const off = j < code.length - 1 ? U : i < WORD.length - 1 ? 3 * U : 12 * U;
      seg.push({ start: t, end: t + off, lit: false, letter: i, symbol: j, gap: j < code.length - 1 ? 'symbol' : i < WORD.length - 1 ? 'letter' : 'word' });
      t += off;
    });
  });
  return { seg, period: t };
}

test('T22 helper: the D15 schedule is 61 units (10370 ms) per round with 16 signals', () => {
  const { seg, period } = schedule();
  assert.equal(period, 61 * U);
  assert.equal(seg.filter((s) => s.lit).length, 16);
  assert.deepEqual(seg.slice(0, 8).map((s) => s.end - s.start), [170, 170, 170, 170, 170, 170, 170, 510]);
  assert.equal(seg[seg.length - 1].end - seg[seg.length - 1].start, 2040);
});

const INIT = () => {
  window.__lit = [];
  const push = (v) => {
    const last = window.__lit[window.__lit.length - 1];
    if (!last || last.v !== v) window.__lit.push({ v, t: Date.now() });
  };
  new MutationObserver((records) => {
    for (const r of records) {
      if (r.type === 'attributes' && r.attributeName === 'data-lit' && r.target.matches && r.target.matches('[data-lighthouse]')) push(r.target.getAttribute('data-lit'));
      if (r.type === 'childList') for (const n of r.addedNodes) {
        if (n.nodeType !== 1) continue;
        const el = n.matches('[data-lighthouse]') ? n : n.querySelector('[data-lighthouse]');
        if (el && el.hasAttribute('data-lit')) push(el.getAttribute('data-lit'));
      }
    }
  }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-lit'] });
};

const SNAP = () => {
  const lh = document.querySelector('[data-lighthouse]');
  const code = document.querySelector('[data-morse-code]');
  return {
    t: Date.now(),
    lit: lh ? lh.getAttribute('data-lit') : null,
    letters: [...document.querySelectorAll('[data-morse-letter]')].map((l) => l.getAttribute('data-state')),
    texts: [...document.querySelectorAll('[data-morse-letter]')].map((l) => window.__norm(l.textContent)),
    code: code ? window.__norm(code.textContent) : null,
  };
};

async function openLighthouse(reduce) {
  const T = Date.now();
  const { page, context } = await site.open({
    path: '/contact/',
    contextOptions: reduce ? { reducedMotion: 'reduce' } : {},
    beforeGoto: async (p) => {
      await p.clock.install({ time: T });
      await p.clock.pauseAt(T + 1000);
      await p.addInitScript(INIT);
    },
  });
  try {
    await waitForJsReady(page);
  } catch (e) {
    await context.close();
    throw e;
  }
  return { page, context };
}

// Expected letter states and code at time t (relative to the first switch-on) inside the planned schedule.
export function expectedAt(t, seg, period) {
  const round = Math.floor(t / period);
  const tt = t - round * period;
  const s = seg.find((x) => tt >= x.start && tt < x.end);
  const states = WORD.map((_, k) => {
    if (s.gap === 'word') return 'done';
    if (k < s.letter) return 'done';
    if (k > s.letter) return null;
    if (!s.lit && s.symbol === MORSE[WORD[k]].length - 1) return 'done'; // last symbol of the letter has gone off
    return 'current';
  });
  let code;
  if (s.gap === 'word') code = '';
  else if (s.lit) code = [...MORSE[WORD[s.letter]].slice(0, s.symbol + 1)].map(sym).join(' '); // T22: separated by spaces
  else code = undefined; // not specified between signals
  return { states, code, lit: s.lit ? 'true' : 'false', round, nearSwitch: Math.min(tt - s.start, s.end - tt) < 25 };
}

test('T22 (1) [/contact/] lighthouse rhythm, letter states and code line follow D15 for one full round and the start of the next', async () => {
  const { page, context } = await openLighthouse(false);
  try {
    const { seg, period } = schedule();
    const snaps = [await page.evaluate(SNAP)];
    const total = period + 2 * U + 200;
    const start = snaps[0].t;
    while (snaps[snaps.length - 1].t - start < total + 200) {
      await page.clock.runFor(10);
      snaps.push(await page.evaluate(SNAP));
    }
    const log = await page.evaluate(() => window.__lit);
    const p = [];
    assert.deepEqual(snaps[0].texts, WORD, '[data-morse-letter] texts');
    // Durations from the observer log.
    const first = log.findIndex((e) => e.v === 'true');
    assert.ok(first >= 0, `data-lit never became "true"; log ${JSON.stringify(log.slice(0, 5))}`);
    const t0 = log[first].t;
    const changes = log.slice(first);
    const want = seg.map((s) => s.end - s.start);
    for (let k = 0; k < want.length; k++) {
      if (!changes[k + 1]) { p.push(`only ${changes.length - 1} switches recorded after the first switch-on, need ${want.length + 1}`); break; }
      const d = changes[k + 1].t - changes[k].t;
      const lit = changes[k].v;
      if (lit !== (seg[k].lit ? 'true' : 'false')) p.push(`switch ${k}: data-lit ${lit}, expected ${seg[k].lit}`);
      if (Math.abs(d - want[k]) > 20) p.push(`switch ${k} (${seg[k].lit ? 'on' : 'off'}, letter ${WORD[seg[k].letter]} symbol ${seg[k].symbol}): ${d} ms, expected ${want[k]} +/- 20`);
    }
    // Next round repeats: first signal (on 170, off 170).
    const n = want.length;
    if (changes[n + 2]) {
      if (changes[n].v !== 'true') p.push('next round does not start with data-lit "true"');
      if (Math.abs(changes[n + 1].t - changes[n].t - U) > 20) p.push(`next round first on: ${changes[n + 1].t - changes[n].t} ms`);
      if (Math.abs(changes[n + 2].t - changes[n + 1].t - U) > 20) p.push(`next round first off: ${changes[n + 2].t - changes[n + 1].t} ms`);
    } else p.push('the next round was not recorded');
    // Letter states and code line on settled snapshots.
    for (const s of snaps) {
      const t = s.t - t0;
      if (t < 0 || t > period + 2 * U) continue;
      const e = expectedAt(t, seg, period);
      if (e.nearSwitch) continue;
      if (s.lit !== e.lit) p.push(`t=${t}: data-lit ${s.lit}, expected ${e.lit}`);
      if (JSON.stringify(s.letters) !== JSON.stringify(e.states)) p.push(`t=${t}: letter states ${JSON.stringify(s.letters)}, expected ${JSON.stringify(e.states)}`);
      // T22: while lit, the emitted symbols of the current letter separated by single spaces (text normalized by
      // __norm); empty in the word gap; between signals of a letter the plan does not fix the text (not checked).
      if (e.code !== undefined && s.code !== e.code) p.push(`t=${t}: [data-morse-code] ${JSON.stringify(s.code)}, expected ${JSON.stringify(e.code)}`);
      if (p.length > 30) break;
    }
    assert.deepEqual(p, [], p.join('\n'));
  } finally {
    await context.close();
  }
});

test(`T22 (2) [/contact/ reduce] data-lit "false", all 5 letters done, [data-morse-code] "${copy.contactPage.morseReduced}"; unchanged after runFor(10000)`, async () => {
  const { page, context } = await openLighthouse(true);
  try {
    const want = { lit: 'false', letters: ['done', 'done', 'done', 'done', 'done'], texts: WORD, code: copy.contactPage.morseReduced };
    const s1 = await page.evaluate(SNAP);
    assert.deepEqual({ lit: s1.lit, letters: s1.letters, texts: s1.texts, code: s1.code }, want, 'right after data-js-ready');
    await page.clock.runFor(10000);
    const s2 = await page.evaluate(SNAP);
    assert.deepEqual({ lit: s2.lit, letters: s2.letters, texts: s2.texts, code: s2.code }, want, 'after runFor(10000)');
    const log = await page.evaluate(() => window.__lit);
    assert.ok(!log.some((e) => e.v === 'true'), `data-lit became "true" under reduced motion: ${JSON.stringify(log)}`);
  } finally {
    await context.close();
  }
});

// Review row R10 (plan v2-6): in a background tab the lighthouse stops. The hidden state is simulated as in T19:
// visibilityState and hidden overridden on the document instance, then a visibilitychange event. Hidden at +700 ms
// (H is current, its last symbol goes off at +1190 ms and E starts at +1700 ms), then runFor(2000) in 50 ms steps.
test('T22 (R10, V6) [/contact/] visibilityState hidden at +700 ms: letter states and data-lit do not change during the next 2 s; visible again: letter states change again within 3 s', async () => {
  const { page, context } = await openLighthouse(false);
  try {
    await page.clock.runFor(700);
    const before = await page.evaluate(SNAP);
    assert.equal(before.letters.length, 5, `[data-morse-letter] count ${before.letters.length}`);
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    // V6: data-lit is read right after the visibilitychange event (a switch-off at the moment of hiding is allowed)
    // and must then stay the same while hidden (TEST_RECORD I34).
    const litAtHide = (await page.evaluate(SNAP)).lit;
    const changes = [];
    for (let t = 50; t <= 2000; t += 50) {
      await page.clock.runFor(50);
      const s = await page.evaluate(SNAP);
      if (JSON.stringify(s.letters) !== JSON.stringify(before.letters)) changes.push(`+${t} ms: letters ${JSON.stringify(s.letters)}`);
      if (s.lit !== litAtHide) changes.push(`+${t} ms: data-lit ${JSON.stringify(s.lit)} (was ${JSON.stringify(litAtHide)} at hide)`);
    }
    assert.deepEqual(changes, [], `while hidden (letters at hide ${JSON.stringify(before.letters)}):\n${changes.slice(0, 5).join('\n')}`);
    // V6: back to visible, the lighthouse resumes: the letter states change again while the clock advances.
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    const atShow = JSON.stringify((await page.evaluate(SNAP)).letters);
    let resumed = null;
    for (let t = 50; t <= 3000 && !resumed; t += 50) {
      await page.clock.runFor(50);
      const now = JSON.stringify((await page.evaluate(SNAP)).letters);
      if (now !== atShow) resumed = `+${t} ms: ${now}`;
    }
    assert.ok(resumed, `letter states stayed ${atShow} for 3 s after visible again`);
  } finally {
    await context.close();
  }
});
