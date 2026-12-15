// Stage B1: HUD (2.5), end layer (2.5, D7, D8), canvas render (2.1, D3, D13), D1 loop. ASCII-only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDebug, closeAll, naval, getState, rootFocus, waitPhase, E, numbersIn, readRecords, RECORDS_KEY, EMPTY_RECORDS, sleep } from './helpers/browser.mjs';
import { A_SCALARS } from './helpers/copy_expected.mjs';

const mmss = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

async function hud(page) {
  return page.evaluate(() => {
    const t = (k) => { const e = document.querySelector(`[data-hud="${k}"]`); return e ? { text: window.__gh.visible(e) ? e.textContent : null } : null; };
    return { time: t('time'), score: t('score'), streak: t('streak'), tick: window.__gh.root().getAttribute('data-tick') };
  });
}

test('B1 2.5 HUD: time m:ss of timeLeft, score = scoreFor, streak, data-tick = state.tick; updated synchronously by advance', async () => {
  const { page, context } = await openDebug({ seed: 11, ship: 'CA' });
  try {
    await naval(page, 'freeze');
    for (const n of [0, 37, 630]) {
      if (n) await naval(page, 'advance', n);
      const s = await getState(page);
      const h = await hud(page);
      for (const k of ['time', 'score', 'streak']) assert.ok(h[k] && h[k].text !== null, `[data-hud="${k}"] missing or not visible`);
      const tl = s.timeLeft;
      const allowed = [mmss(Math.floor(tl + 1e-9)), mmss(Math.ceil(tl - 1e-9))];
      const m = /(\d+:\d\d)/.exec(h.time.text);
      assert.ok(m && allowed.includes(m[1]), `time text ${JSON.stringify(h.time.text)} for timeLeft ${tl} (expected one of ${allowed.join(', ')})`);
      assert.deepEqual(numbersIn(h.score.text), [E.scoreFor(s)], `score text ${JSON.stringify(h.score.text)}`);
      assert.deepEqual(numbersIn(h.streak.text), [0], `streak text ${JSON.stringify(h.streak.text)} (empty records)`);
      assert.equal(Number(h.tick), s.tick, 'data-tick');
    }
  } finally {
    await closeAll(context);
  }
});

test('B1 2.5 focus hint: [data-focus-hint] visible while the root has no focus, hidden while it has; text is GAME_COPY.focusHint', async () => {
  const { page, context } = await openDebug({ seed: 11, ship: 'CA' });
  try {
    await naval(page, 'freeze');
    await page.evaluate(() => { document.activeElement && document.activeElement.blur(); });
    const a = await page.evaluate(() => { const e = document.querySelector('[data-focus-hint]'); return e && { v: window.__gh.visible(e), t: window.__gh && e.textContent.replace(/\s+/g, ' ').trim() }; });
    assert.ok(a && a.v, '[data-focus-hint] not visible while the root has no focus');
    assert.equal(a.t, A_SCALARS.focusHint);
    await rootFocus(page);
    await sleep(100);
    assert.equal(await page.evaluate(() => window.__gh.visible(document.querySelector('[data-focus-hint]'))), false, '[data-focus-hint] visible while the root has focus');
  } finally {
    await closeAll(context);
  }
});

// In-page autopilot: steer at the nearest red ship and fire at it (with lead, inside gun range) until the player has
// dealt damage (frozen game). Returns the frame count, damage and result.
async function earnDamage(page, maxFrames = 6000) {
  return page.evaluate(({ max, specs }) => {
    const N = window.__naval;
    for (let f = 0; f < max; f++) {
      const s = N.getState();
      if (s.result || s.stats.playerDamage > 0) { N.setInput(null); return { frames: f, damage: s.stats.playerDamage, result: s.result }; }
      const p = s.ships[0];
      const gun = specs[p.cls].gun;
      let best = null;
      for (const q of s.ships) if (q.team === 'red' && q.alive && (!best || Math.hypot(q.x - p.x, q.y - p.y) < Math.hypot(best.x - p.x, best.y - p.y))) best = q;
      const d = Math.hypot(best.x - p.x, best.y - p.y);
      const t = d / gun.shellSpeed;
      const aim = { x: best.x + Math.cos(best.heading) * best.speed * t, y: best.y + Math.sin(best.heading) * best.speed * t };
      let dh = Math.atan2(best.y - p.y, best.x - p.x) - p.heading;
      dh -= 2 * Math.PI * Math.floor((dh + Math.PI) / (2 * Math.PI));
      N.setInput({ gear: p.gear < 3 ? 1 : 0, rudder: Math.abs(dh) < 0.05 ? 0 : dh > 0 ? 1 : -1, fireAt: d <= gun.range ? aim : null, fireForward: false, special: false });
      N.advance(1);
    }
    N.setInput(null);
    const s = N.getState();
    return { frames: max, damage: s.stats.playerDamage, result: s.result };
  }, { max: maxFrames, specs: E.SHIP_SPECS });
}

async function overInfo(page) {
  return page.evaluate(() => {
    const o = document.querySelector('[data-over]');
    if (!o) return null;
    const stat = (k) => { const e = o.querySelector(`[data-stat="${k}"]`); return e ? e.textContent.replace(/\s+/g, ' ').trim() : null; };
    return {
      visible: window.__gh.visible(o), result: o.getAttribute('data-result'),
      sinks: stat('sinks'), damage: stat('damage'), accuracy: stat('accuracy'), score: stat('score'),
      newRecord: !!o.querySelector('[data-new-record]') && window.__gh.visible(o.querySelector('[data-new-record]')),
      playAgain: !!o.querySelector('button[data-action="play-again"]'), changeShip: !!o.querySelector('button[data-action="change-ship"]'),
    };
  });
}

test('B1 2.5 / D7 / D8 end layer after a win with damage: data-result win, stats from the final state, score = scoreFor, New record shown, records saved', async () => {
  const { page, context } = await openDebug({ seed: 3, ship: 'BB', difficulty: 'recruit' });
  try {
    await naval(page, 'freeze');
    // The lineup of a ship= start is implementation-defined, so retry with R (new match) up to 4 times; losses
    // with score 0 leave bestScore at 0.
    let r = await earnDamage(page);
    const tries = [r];
    for (let i = 0; i < 3 && !(r.damage > 0 && !r.result); i++) {
      if (!r.result) await naval(page, 'forceResult', 'red');
      await waitPhase(page, 'over', 3000);
      await rootFocus(page);
      await page.keyboard.press('r');
      await waitPhase(page, 'playing', 3000);
      await naval(page, 'freeze');
      r = await earnDamage(page);
      tries.push(r);
    }
    assert.ok(r.damage > 0 && !r.result, `setup: no damage dealt in ${tries.length} matches (${JSON.stringify(tries)})`);
    await naval(page, 'forceResult', 'green');
    await waitPhase(page, 'over', 3000);
    const s = await getState(page);
    const o = await overInfo(page);
    assert.ok(o && o.visible, '[data-over] not visible');
    assert.equal(o.result, 'win');
    assert.ok(o.playAgain && o.changeShip, 'Play again / Change ship buttons');
    const score = E.scoreFor(s);
    assert.ok(score > 0, 'setup: score > 0');
    assert.deepEqual(numbersIn(o.sinks), [s.stats.playerSinks.length], `sinks text ${JSON.stringify(o.sinks)}`);
    assert.deepEqual(numbersIn(o.damage), [Math.floor(s.stats.playerDamage)], `damage text ${JSON.stringify(o.damage)}`);
    assert.deepEqual(numbersIn(o.score), [score], `score text ${JSON.stringify(o.score)}`);
    assert.ok(s.stats.shotsFired > 0 && /\d/.test(o.accuracy) && !/NaN|Infinity/.test(o.accuracy), `accuracy text ${JSON.stringify(o.accuracy)} with ${s.stats.shotsHit}/${s.stats.shotsFired}`);
    assert.equal(o.newRecord, true, '[data-new-record] must show (score > previous best 0)');
    const rec = JSON.parse(await readRecords(page));
    assert.equal(rec.version, 1);
    assert.deepEqual([rec.streak, rec.bestStreak, rec.bestScore, rec.bestScoreClass], [1, 1, score, 'BB'], `${RECORDS_KEY}: ${JSON.stringify(rec)} after ${tries.length} matches`);
    assert.match(String(rec.bestScoreDate), /^\d{4}-\d{2}-\d{2}$/);
  } finally {
    await closeAll(context);
  }
});

test('B1 2.5 / D7 end layer: loss with no shots shows accuracy as an em dash; draw maps to data-result draw; no New record at score 0', async () => {
  for (const [winner, result] of [['red', 'loss'], ['draw', 'draw']]) {
    const { page, context } = await openDebug({ seed: 5, ship: 'DD' });
    try {
      await naval(page, 'freeze');
      await naval(page, 'forceResult', winner);
      await waitPhase(page, 'over', 3000);
      const o = await overInfo(page);
      assert.equal(o.result, result, `winner ${winner}`);
      assert.equal(o.accuracy.replace(/^\D*?(?=\u2014)/, ''), '\u2014', `accuracy with 0 shots: ${JSON.stringify(o.accuracy)} (D7: em dash)`);
      assert.deepEqual(numbersIn(o.score), [0]);
      assert.equal(o.newRecord, false, '[data-new-record] at score 0');
    } finally {
      await closeAll(context);
    }
  }
});

test('B1 2.1 / D3 / D13 canvas: role img with GAME_COPY.canvasLabel, data-engine marker, 16:9 box, background #0B1726, pixels change while running, pixel ratio <= 2', async () => {
  const { page, context } = await openDebug({ seed: 2, ship: 'DD' });
  try {
    await naval(page, 'freeze');
    const info = await page.evaluate(() => {
      const r = window.__gh.root();
      const c = document.querySelector('canvas[data-naval-canvas]');
      return c && { role: c.getAttribute('role'), label: c.getAttribute('aria-label'), engine: r.getAttribute('data-engine'), rect: window.__gh.rect(c), w: c.width, h: c.height, inRoot: r.contains(c), dpr: devicePixelRatio, touch: r.getAttribute('data-touch'), rm: r.getAttribute('data-reduced-motion') };
    });
    assert.ok(info, 'canvas[data-naval-canvas] missing');
    assert.deepEqual([info.role, info.label, info.engine, info.inRoot], ['img', A_SCALARS.canvasLabel, E.ENGINE_MARKER, true]);
    assert.deepEqual([info.touch, info.rm], ['false', 'false'], 'data-touch / data-reduced-motion in a mouse context');
    assert.ok(Math.abs(info.rect.width / info.rect.height - 16 / 9) < 0.02, `canvas box ${info.rect.width} x ${info.rect.height} is not 16:9`);
    assert.ok(info.w <= Math.ceil(info.rect.width * Math.min(2, info.dpr)) + 1, `canvas backing width ${info.w} for css ${info.rect.width} at dpr ${info.dpr}`);
    const sample = () => page.evaluate(() => {
      const c = document.querySelector('canvas[data-naval-canvas]');
      const ctx = c.getContext('2d');
      const d = ctx.getImageData(0, 0, c.width, c.height).data;
      let h = 2166136261;
      for (let i = 0; i < d.length; i += 4) { h ^= d[i] | (d[i + 1] << 8) | (d[i + 2] << 16); h = Math.imul(h, 16777619); }
      let bg = 0;
      let n = 0;
      for (let gy = 0; gy < 10; gy++) for (let gx = 0; gx < 10; gx++) {
        const x = Math.floor(((gx + 0.5) / 10) * c.width);
        const y = Math.floor(((gy + 0.5) / 10) * c.height);
        const i = (y * c.width + x) * 4;
        n++;
        if (Math.abs(d[i] - 0x0b) <= 6 && Math.abs(d[i + 1] - 0x17) <= 6 && Math.abs(d[i + 2] - 0x26) <= 6) bg++;
      }
      return { hash: h >>> 0, bg: bg / n };
    });
    const a = await sample();
    await naval(page, 'unfreeze');
    await sleep(700);
    await naval(page, 'freeze');
    await page.evaluate(() => window.__gh.frame());
    const b = await sample();
    assert.ok(a.bg >= 0.5, `only ${(a.bg * 100).toFixed(0)}% of a 10x10 grid of canvas samples is the background #0B1726`);
    assert.notEqual(a.hash, b.hash, 'canvas pixels did not change while the game ran for 0.7 s');
  } finally {
    await closeAll(context);
  }
});

test('B1 D8 records: corrupt localStorage JSON is read as the initial records (menu shows 0) and a win writes valid records', async () => {
  const { page, context } = await openDebug({ seed: 4, ship: 'DD' }, { storage: `try { localStorage.setItem('${RECORDS_KEY}', '{not json'); } catch (e) {}` });
  try {
    await naval(page, 'freeze');
    await naval(page, 'forceResult', 'green');
    await waitPhase(page, 'over', 3000);
    const rec = JSON.parse(await readRecords(page));
    assert.deepEqual({ ...rec, bestScoreDate: null }, { ...EMPTY_RECORDS, streak: 1, bestStreak: 1 }, JSON.stringify(rec));
  } finally {
    await closeAll(context);
  }
});
