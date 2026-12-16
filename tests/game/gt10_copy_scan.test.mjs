// GT10 (G9), A segment: GAME_COPY values (plan section 4, `launch` excluded; LAUNCH_COPY not checked in A)
// and scans of src/game/**. B plan v4 section 5: the scans also covered src/app/naval-dev/**; B plan 4.10 (v20)
// deletes that directory, so the scans now cover src/app/harbour/page.tsx and src/lib/shipShapes.ts instead;
// the "exactly the plan texts" set test moved to b3_gt10_copy_exact.test.mjs with the B texts added, and the
// other B text checks are in b1_gt10_launch_copy_scan / b2_gt10_teammate_copy. B plan 4.3 (13:17 UTC): `title` is
// removed from GAME_COPY and `resume` becomes 'Continue'; both checks moved to b1_gt10_launch_copy_scan (stage B1),
// together with the no-10-digit-run scan, so this A file stays green on the A baseline. B plan 4.6 (13:54 UTC)
// changes touchHelp; its check moved to b3_gt10_copy_exact (stage B3). Forbidden terms come only from
// $FORBIDDEN_TERMS_FILE via tests/helpers/scan.mjs and are never printed. ASCII-only: the middle dot in
// the help texts is written as \u00b7 (backslash-u escape).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadForbiddenTerms, findForbidden, findCJK } from '../helpers/scan.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const GAME_DIR = path.join(ROOT, 'src', 'game');
// v20 (B plan 4.10): the game's page and the shared ship shapes (scanned when present).
const EXTRA = ['src/app/harbour/page.tsx', 'src/lib/shipShapes.ts'];

function listFiles(dir) {
  const res = [];
  if (!fs.existsSync(dir)) return res;
  const walk = (d, rel) => {
    for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
      const r = rel ? `${rel}/${ent.name}` : ent.name;
      if (ent.isDirectory()) walk(path.join(d, ent.name), r);
      else if (ent.isFile()) res.push(r);
    }
  };
  walk(dir, '');
  return res.sort();
}
// src/game/** plus EXTRA (v20; was src/app/naval-dev/**).
const gameFiles = () => [
  ...listFiles(GAME_DIR).map((f) => ({ label: `src/game/${f}`, text: fs.readFileSync(path.join(GAME_DIR, f), 'utf8') })),
  ...EXTRA.filter((f) => fs.existsSync(path.join(ROOT, f))).map((f) => ({ label: f, text: fs.readFileSync(path.join(ROOT, f), 'utf8') })),
];

const DOT = '\u00b7';
const EXPECTED_SCALARS = {
  chooseShip: 'Choose your ship',
  difficulty: 'Difficulty',
  ladderHint: 'Each win sends a tougher fleet.',
  start: 'Set sail',
  watch: 'Watch a match',
  // v26: C plan v3.9 C2.1 text (was `W/S throttle . A/D rudder . Click or Space to fire . E special . Esc to pause`).
  help: `W/S throttle ${DOT} A/D rudder ${DOT} Click to fire ${DOT} J auto-aim ${DOT} U or right-click special ${DOT} Esc to pause`,
  focusHint: 'Click the radar to take the helm.',
  paused: 'Paused',
  quit: 'Back to menu',
  newRecord: 'New record!',
  playAgain: 'Play again',
  changeShip: 'Change ship',
  rotate: 'Turn your phone sideways to play.',
  canvasLabel: 'Naval battle on a radar screen',
};
const EXPECTED_GROUPS = {
  difficulties: { ladder: 'Ladder', recruit: 'Recruit', officer: 'Officer', veteran: 'Veteran' },
  records: { bestStreak: 'Best streak', bestScore: 'Best score', streak: 'Current streak', note: 'Saved only in your own browser.', reset: 'Reset' },
  hud: { time: 'Time', score: 'Score', streak: 'Streak' },
  results: { win: 'Victory', loss: 'Defeat', draw: 'Draw' },
  stats: { sinks: 'Sunk', damage: 'Damage', accuracy: 'Accuracy', score: 'Score' },
};
const EXPECTED_SHIPS = {
  DD: ['Destroyer', 'Fast and fragile. Carries torpedoes.'],
  CA: ['Cruiser', 'Balanced, with a radar pulse.'],
  BB: ['Battleship', 'Slow and tough, with long-range guns.'],
};
const CANVAS_LABELS = ['SUNK', 'DD', 'CA', 'BB', 'CV', 'SS'];

function stringLeaves(v, out = []) {
  if (typeof v === 'string') out.push(v);
  else if (v && typeof v === 'object') for (const x of Object.values(v)) stringLeaves(x, out);
  return out;
}

async function loadCopy() {
  const mod = await import(new URL('../../src/game/copy.ts', import.meta.url).href);
  assert.ok(mod.GAME_COPY && typeof mod.GAME_COPY === 'object', 'copy.ts must export GAME_COPY');
  return mod.GAME_COPY;
}

test('GT10 GAME_COPY: top-level texts equal plan section 4', async () => {
  const C = await loadCopy();
  for (const [k, v] of Object.entries(EXPECTED_SCALARS)) assert.equal(C[k], v, `GAME_COPY.${k}`);
});

test('GT10 GAME_COPY: grouped texts (difficulties, records, hud, results, stats) equal plan section 4', async () => {
  const C = await loadCopy();
  for (const [g, items] of Object.entries(EXPECTED_GROUPS)) {
    assert.ok(C[g] && typeof C[g] === 'object', `GAME_COPY.${g} must be an object`);
    for (const [k, v] of Object.entries(items)) assert.equal(C[g][k], v, `GAME_COPY.${g}.${k}`);
  }
});

test('GT10 GAME_COPY.ships: DD/CA/BB each hold exactly the plan name and description', async () => {
  const C = await loadCopy();
  assert.ok(C.ships && typeof C.ships === 'object', 'GAME_COPY.ships must be an object');
  for (const [cls, texts] of Object.entries(EXPECTED_SHIPS)) {
    assert.ok(C.ships[cls] !== undefined, `GAME_COPY.ships.${cls} missing`);
    assert.deepEqual(stringLeaves(C.ships[cls]).sort(), texts.slice().sort(), `GAME_COPY.ships.${cls}`);
  }
});

test('GT10 GAME_COPY: canvas labels SUNK and DD CA BB CV SS are present as texts', async () => {
  const C = await loadCopy();
  const leaves = new Set(stringLeaves(C));
  for (const l of CANVAS_LABELS) assert.ok(leaves.has(l), `GAME_COPY has no text "${l}"`);
});

test('GT10 GAME_COPY: no launch text (it belongs to LAUNCH_COPY)', async () => {
  const C = await loadCopy();
  assert.ok(!Object.prototype.hasOwnProperty.call(C, 'launch'), 'GAME_COPY must not have a launch key');
  assert.ok(!stringLeaves(C).includes('Launch'), 'GAME_COPY must not contain the Launch text');
});

test('GT10 FORBIDDEN_TERMS_FILE is set and readable (missing => fail, not skip)', () => {
  const terms = loadForbiddenTerms();
  assert.ok(terms.length > 0);
});

test('GT10 scan covers src/game/engine.ts and src/game/copy.ts (not vacuous)', () => {
  const labels = gameFiles().map((f) => f.label);
  for (const f of ['src/game/engine.ts', 'src/game/copy.ts']) assert.ok(labels.includes(f), `${f} not found under src/game/`);
});

test('GT10 src/game/**, src/app/harbour/page.tsx and src/lib/shipShapes.ts: 0 forbidden-term hits (term text withheld)', () => {
  const terms = loadForbiddenTerms();
  const hits = [];
  for (const f of gameFiles()) for (const h of findForbidden(f.text, terms)) hits.push(`${f.label}: term #${h.termIndex} x${h.count}`);
  assert.equal(hits.length, 0, 'forbidden-term hits:\n' + hits.join('\n'));
});

test('GT10 src/game/**, src/app/harbour/page.tsx and src/lib/shipShapes.ts: no CJK characters', () => {
  const hits = [];
  for (const f of gameFiles()) {
    const idx = findCJK(f.text);
    if (idx.length) hits.push(`${f.label}: ${idx.length} CJK chars (first at offset ${idx[0]})`);
  }
  assert.equal(hits.length, 0, 'CJK hits:\n' + hits.join('\n'));
});

test('GT10 src/game/**, src/app/harbour/page.tsx and src/lib/shipShapes.ts: no .mp3 / .wav / .ogg / AudioContext', () => {
  const hits = [];
  for (const f of gameFiles()) for (const m of f.text.matchAll(/\.mp3|\.wav|\.ogg|AudioContext/gi)) hits.push(`${f.label}: "${m[0]}" at ${m.index}`);
  assert.deepEqual(hits, []);
});

test('GT10 src/game/**, src/app/harbour/page.tsx and src/lib/shipShapes.ts: no http:// or https:// (except http://www.w3.org/ namespaces)', () => {
  const hits = [];
  for (const f of gameFiles()) {
    for (const m of f.text.matchAll(/https?:\/\//gi)) {
      if (f.text.startsWith('http://www.w3.org/', m.index)) continue;
      hits.push(`${f.label}: ${f.text.slice(m.index, m.index + 40)}`);
    }
  }
  assert.deepEqual(hits, []);
});

test('GT10 public/game/ does not exist or is empty', () => {
  const dir = path.join(ROOT, 'public', 'game');
  if (!fs.existsSync(dir)) return;
  assert.deepEqual(fs.readdirSync(dir), [], 'public/game/ must be empty');
});
