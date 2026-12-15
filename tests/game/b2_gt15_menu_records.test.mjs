// Stage B2, GT15 menu and records (G8, D8) in the browser. ASCII-only.
// Expected records are computed with engine.applyResult / scoreFor from the state at the end of each match.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { closeAll, naval, getState, waitPhase, numbersIn, readRecords, RECORDS_KEY, EMPTY_RECORDS, E, timeGroup } from './helpers/browser.mjs';
import { openMenu, readMenu, clicks, SHIP, DIFF, ACT, startMatch } from './helpers/menu.mjs';

async function recordTexts(page) {
  return page.evaluate(() => {
    const t = (k) => { const e = document.querySelector(`[data-record="${k}"]`); return e && window.__gh.visible(e) ? e.textContent : null; };
    return { bestStreak: t('best-streak'), bestScore: t('best-score'), streak: t('streak') };
  });
}

function assertRecordTexts(t, rec, label) {
  for (const [k, v] of [['bestStreak', rec.bestStreak], ['bestScore', rec.bestScore], ['streak', rec.streak]]) {
    assert.ok(t[k] !== null, `${label}: [data-record] ${k} missing or not visible`);
    assert.deepEqual(numbersIn(t[k]), [v], `${label}: [data-record] ${k} text ${JSON.stringify(t[k])}`);
  }
}

const outcomeOf = (s, P) => ({ result: { green: 'win', red: 'loss', draw: 'draw' }[s.result.winner], score: E.scoreFor(s), playerClass: P, date: '2000-01-01', counted: true });
const sameRecords = (a, b) => assert.deepEqual({ ...a, bestScoreDate: null }, { ...b, bestScoreDate: null });

test('B2 GT15 menu: ship and difficulty buttons set aria-pressed (exactly one each); root data-difficulty follows Ladder / the chosen difficulty', async () => {
  const { page, context } = await openMenu();
  try {
    for (const c of ['CA', 'BB', 'DD']) {
      await clicks(page, [SHIP(c)]);
      assert.deepEqual((await readMenu(page)).ships, [c]);
    }
    for (const d of ['recruit', 'veteran', 'officer', 'ladder']) {
      await clicks(page, [DIFF(d)]);
      const m = await readMenu(page);
      assert.deepEqual(m.difficulties, [d]);
      assert.equal(m.rootDifficulty, d === 'ladder' ? E.ladderDifficulty(0) : d, `root data-difficulty with ${d} selected and streak 0`);
    }
  } finally {
    await closeAll(context);
  }
});

test('B2 GT15 Ladder from empty records: win, win -> third match veteran (recruit, officer before); draw keeps the streak, loss resets it; localStorage and [data-record] follow D8; further advance does not settle again', async () => {
  await timeGroup('b2 GT15 ladder', async () => {
    const { page, context } = await openMenu();
    try {
      assert.equal(await readRecords(page), null, 'localStorage must start empty');
      assertRecordTexts(await recordTexts(page), EMPTY_RECORDS, 'empty records');
      await clicks(page, [SHIP('DD'), DIFF('ladder')]);
      await startMatch(page);
      let rec = { ...EMPTY_RECORDS };
      const plan = [['green', 'recruit'], ['green', 'officer'], ['draw', 'veteran'], ['red', 'veteran'], ['green', 'recruit']];
      for (const [i, [winner, diff]] of plan.entries()) {
        const root = await page.evaluate(() => window.__gh.root().getAttribute('data-difficulty'));
        const s0 = await getState(page);
        assert.deepEqual([root, s0.difficulty], [diff, diff], `match ${i + 1}: data-difficulty / state difficulty`);
        await naval(page, 'advance', 20);
        await naval(page, 'forceResult', winner);
        await waitPhase(page, 'over', 3000);
        const s = await getState(page);
        rec = E.applyResult(rec, outcomeOf(s, 'DD'));
        const stored = E.parseRecords(await readRecords(page));
        sameRecords(stored, rec);
        assert.deepEqual(JSON.parse(await readRecords(page)).version, 1);
        await naval(page, 'advance', 60);
        sameRecords(E.parseRecords(await readRecords(page)), rec);
        if (i < plan.length - 1) {
          await clicks(page, [`[data-over] ${ACT('play-again')}`]);
          await waitPhase(page, 'playing', 3000);
          await naval(page, 'freeze');
        }
      }
      assert.deepEqual([rec.streak, rec.bestStreak], [1, 2]);
      await clicks(page, [`[data-over] ${ACT('change-ship')}`]);
      await waitPhase(page, 'menu', 3000);
      assertRecordTexts(await recordTexts(page), rec, 'menu after the ladder');
      assert.equal((await readMenu(page)).rootDifficulty, E.ladderDifficulty(rec.streak), 'menu data-difficulty for Ladder');
    } finally {
      await closeAll(context);
    }
  });
});

test('B2 GT15 a chosen difficulty is used as is and the streak still counts', async () => {
  const { page, context } = await openMenu();
  try {
    await clicks(page, [SHIP('CA'), DIFF('veteran')]);
    await startMatch(page);
    assert.equal((await getState(page)).difficulty, 'veteran');
    await naval(page, 'forceResult', 'green');
    await waitPhase(page, 'over', 3000);
    assert.equal(E.parseRecords(await readRecords(page)).streak, 1);
    await clicks(page, [`[data-over] ${ACT('play-again')}`]);
    await waitPhase(page, 'playing', 3000);
    assert.equal((await getState(page)).difficulty, 'veteran', 'chosen difficulty, not the ladder one');
  } finally {
    await closeAll(context);
  }
});

test('B2 GT15 watch from the menu: no player ship; forceResult(green) shows data-result win and does not change the records', async () => {
  const seed = JSON.stringify({ ...EMPTY_RECORDS, streak: 3, bestStreak: 5, bestScore: 77, bestScoreClass: 'BB', bestScoreDate: '2026-12-01' });
  const { page, context } = await openMenu({}, { storage: `if (!sessionStorage.getItem('gt15-seeded')) { localStorage.setItem('${RECORDS_KEY}', ${JSON.stringify(seed)}); sessionStorage.setItem('gt15-seeded', '1'); }` });
  try {
    assertRecordTexts(await recordTexts(page), JSON.parse(seed), 'seeded records');
    await clicks(page, [ACT('watch')]);
    await waitPhase(page, 'playing', 5000);
    await naval(page, 'freeze');
    const s = await getState(page);
    assert.deepEqual(s.ships.filter((x) => x.isPlayer).map((x) => x.id), []);
    await naval(page, 'forceResult', 'green');
    await waitPhase(page, 'over', 3000);
    assert.equal(await page.evaluate(() => document.querySelector('[data-over]').getAttribute('data-result')), 'win');
    assert.deepEqual(JSON.parse(await readRecords(page)), JSON.parse(seed), 'records changed by a watch match');
  } finally {
    await closeAll(context);
  }
});

test('B2 GT15 Reset restores the initial records (menu shows 0, stored value parses to the initial records)', async () => {
  const seed = JSON.stringify({ ...EMPTY_RECORDS, streak: 2, bestStreak: 4, bestScore: 300, bestScoreClass: 'CA', bestScoreDate: '2026-12-02' });
  const { page, context } = await openMenu({}, { storage: `if (!sessionStorage.getItem('gt15-seeded')) { localStorage.setItem('${RECORDS_KEY}', ${JSON.stringify(seed)}); sessionStorage.setItem('gt15-seeded', '1'); }` });
  try {
    assertRecordTexts(await recordTexts(page), JSON.parse(seed), 'seeded');
    assert.equal((await readMenu(page)).rootDifficulty, 'veteran', 'Ladder at streak 2');
    await clicks(page, [ACT('reset-records')]);
    assertRecordTexts(await recordTexts(page), EMPTY_RECORDS, 'after Reset');
    assert.deepEqual(E.parseRecords(await readRecords(page)), EMPTY_RECORDS);
    assert.equal((await readMenu(page)).rootDifficulty, 'recruit', 'Ladder after Reset');
  } finally {
    await closeAll(context);
  }
});

test('B2 GT15 localStorage.setItem throws: no pageerror, the match ends normally and the streak is kept in memory', async () => {
  const { page, context, errors } = await openMenu({}, { storage: `Storage.prototype.setItem = function () { throw new Error('QuotaExceededError (test)'); };` });
  try {
    await clicks(page, [SHIP('BB'), DIFF('ladder')]);
    await startMatch(page);
    await naval(page, 'forceResult', 'green');
    await waitPhase(page, 'over', 3000);
    await clicks(page, [`[data-over] ${ACT('play-again')}`]);
    await waitPhase(page, 'playing', 3000);
    assert.equal(await page.evaluate(() => window.__gh.root().getAttribute('data-difficulty')), 'officer', 'in-memory streak 1 -> Ladder officer');
    assert.deepEqual(errors, [], 'pageerror');
  } finally {
    await closeAll(context);
  }
});

test('B2 GT15 two forceResult calls in one match: only the first is settled (records updated once)', async () => {
  const { page, context } = await openMenu();
  try {
    await clicks(page, [SHIP('DD')]);
    await startMatch(page);
    await naval(page, 'forceResult', 'green');
    await naval(page, 'forceResult', 'red');
    await waitPhase(page, 'over', 3000);
    const rec = E.parseRecords(await readRecords(page));
    assert.deepEqual([rec.streak, rec.bestStreak], [1, 1], JSON.stringify(rec));
  } finally {
    await closeAll(context);
  }
});

test('B2 GT15 natural end: a watch match (seed 12) advanced to its end shows the end layer with data-result mapped from getState().result.winner', async () => {
  await timeGroup('b2 GT15 natural end', async () => {
    const { page, context } = await openMenu({ seed: 12 });
    try {
      await clicks(page, [ACT('watch')]);
      await waitPhase(page, 'playing', 5000);
      await naval(page, 'freeze');
      let s = await getState(page);
      for (let i = 0; i < 30 && !s.result; i++) {
        await naval(page, 'advance', 600);
        s = await getState(page);
      }
      assert.ok(s.result, `no result after ${s.tick} ticks`);
      assert.notEqual(s.result.reason, 'forced');
      await waitPhase(page, 'over', 3000);
      const r = await page.evaluate(() => document.querySelector('[data-over]').getAttribute('data-result'));
      assert.equal(r, { green: 'win', red: 'loss', draw: 'draw' }[s.result.winner]);
      assert.equal(await readRecords(page), null, 'watch match wrote records');
    } finally {
      await closeAll(context);
    }
  });
});
