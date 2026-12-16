// Expected game texts. A: main plan v10 section 4 (same values as gt10_copy_scan.test.mjs).
// B: B plan v4 section 3 (teammate menu texts, CV/SS names and blurbs) and section 4 (`pause`).
// B plan section 4.3 (13:17 UTC): GAME_COPY.title is removed and `resume` is 'Continue'; the menu title and the
// Launch label come from site.harbourPage.gameTitle / .launch in src/content/site.ts (see loadSiteGameTexts).
// ASCII-only: the middle dot is written as \u00b7.
const DOT = '\u00b7';

export const A_SCALARS = {
  chooseShip: 'Choose your ship',
  difficulty: 'Difficulty',
  ladderHint: 'Each win sends a tougher fleet.',
  start: 'Set sail',
  watch: 'Watch a match',
  // C plan v3.9 C2.1 (v26; was `W/S throttle . A/D rudder . Click or Space to fire . E special . Esc to pause`).
  help: `W/S throttle ${DOT} A/D rudder ${DOT} Click to fire ${DOT} J auto-aim ${DOT} U or right-click special ${DOT} Esc to pause`,
  // B plan 4.6 (13:52-13:54 UTC): new touch help (was `Left stick to steer . Tap the sea to fire . Button for special`).
  // C plan v3.9 C2.11 (v26; was `Left stick to steer . Fire button: tap to shoot, hold to aim . Small button for special`).
  touchHelp: `Left stick to steer ${DOT} Fire button: tap to auto-aim, hold to aim ${DOT} Small button for special`,
  focusHint: 'Click the radar to take the helm.',
  paused: 'Paused',
  resume: 'Continue', // B plan 4.3 (was 'Resume')
  quit: 'Back to menu',
  newRecord: 'New record!',
  playAgain: 'Play again',
  changeShip: 'Change ship',
  rotate: 'Turn your phone sideways to play.',
  canvasLabel: 'Naval battle on a radar screen',
};
export const A_GROUPS = {
  difficulties: { ladder: 'Ladder', recruit: 'Recruit', officer: 'Officer', veteran: 'Veteran' },
  records: { bestStreak: 'Best streak', bestScore: 'Best score', streak: 'Current streak', note: 'Saved only in your own browser.', reset: 'Reset' },
  hud: { time: 'Time', score: 'Score', streak: 'Streak' },
  results: { win: 'Victory', loss: 'Defeat', draw: 'Draw' },
  stats: { sinks: 'Sunk', damage: 'Damage', accuracy: 'Accuracy', score: 'Score' },
};
export const A_SHIPS = {
  DD: ['Destroyer', 'Fast and fragile. Carries torpedoes.'],
  CA: ['Cruiser', 'Balanced, with a radar pulse.'],
  BB: ['Battleship', 'Slow and tough, with long-range guns.'],
};
export const CANVAS_LABELS = ['SUNK', 'DD', 'CA', 'BB', 'CV', 'SS'];

// B plan v4 section 3.
export const B2_SCALARS = {
  chooseTeammates: 'Choose your teammates',
  teammateSlot: 'Teammate',
  randomTeammates: 'Random',
  clearTeammates: 'Clear',
  points: 'Points',
  teammatesHint: 'Pick three. The fleet must add up to 12 points.',
};
export const B2_SHIPS = {
  CV: ['Carrier', 'Sends bombers to the last place an enemy was seen.'],
  SS: ['Submarine', 'Hard to spot. Fires a pair of torpedoes up close.'],
};
// B plan section 3.1 (12:56 UTC addendum): GAME_COPY.hud.guns and GAME_COPY.hud.specials.
// B plan 4.4 (13:40 UTC): radar is 'Radar pulse' (was 'Radar', which collided with a site text under T8).
// B plan 4.4 (13:45 UTC): the gear row label hud.speed 'Speed'; (14:33 UTC) the cell texts hud.gears, in gear order.
export const B2_HUD = { guns: 'Guns', specials: { torpedo: 'Torpedoes', radar: 'Radar pulse' }, speed: 'Speed', gears: ['R', '0', '1/2', 'Full'] };
// B plan v4 section 4.
export const B3_SCALARS = { pause: 'Pause' };
// B plan 4.6: GAME_COPY.touch.fire, the fire button aria-label.
export const B3_TOUCH = { fire: 'Fire' };
// B plan 4.8 item 5 (16:09 UTC): watch-match end layer texts, GAME_COPY.end.
export const B3_END = { watchWin: 'Green fleet wins', watchLoss: 'Red fleet wins', watchDraw: 'Draw' };
// C plan v3.9 (v26): C2.7 scroll hint and C2.8 portrait banner, exact texts the plan puts into copy.ts.
export const C2_SCALARS = { scrollMore: 'Scroll for more \u2193', watchOnly: 'Watch only. Turn your phone sideways to play.' };
// C plan v3.9 C2.2 / C2.4 texts whose copy.ts keys and exact split the plan leaves open: the menu keycaps, the
// in-game key plaque rows and the Aim assist switch (On / Off). A GAME_COPY text outside allGameTexts() is allowed
// only when every word of it is one of these plan words (split on spaces and "/", brackets, colon and the middle
// dot ignored; case-sensitive).
export const C2_WORDS = new Set(['W', 'S', 'A', 'D', 'Click', 'J', 'U', 'Right-click', 'Esc', 'throttle', 'rudder', 'fire', 'auto-aim',
  'special', 'pause', 'torpedoes', 'tap', 'radar', 'pulse', 'Aim', 'assist', 'On', 'Off']);
// v27 (plan v3.12 C2.13): the visible punctuation "!" (portrait banner) and "/" (between keycaps) also live in
// copy.ts; a GAME_COPY text that is only one of them (spaces allowed) counts as a plan text.
export const C2_PUNCT = ['!', '/'];
export function isC2PlanWords(t) {
  if (C2_PUNCT.includes(String(t).trim())) return true;
  const words = String(t).replace(/[()\u00b7:]/g, ' ').split(/[\s/]+/).filter(Boolean);
  return words.length > 0 && words.every((w) => C2_WORDS.has(w));
}
// The GAME_COPY texts that are C2 plan-word texts (see isC2PlanWords) and not already plan texts.
export function c2PlanWordTexts(C) {
  const known = allGameTexts();
  return stringLeaves(C).filter((x) => !known.has(x) && isC2PlanWords(x));
}

// B plan 4.3: the menu title and the Launch label are read from src/content/site.ts (site.harbourPage.gameTitle and
// site.harbourPage.launch) by importing it with Node's TypeScript stripping; the test never hard-codes them.
export async function loadSiteGameTexts() {
  let mod;
  try {
    mod = await import(new URL('../../../src/content/site.ts', import.meta.url).href);
  } catch (e) {
    throw new Error(`cannot import src/content/site.ts: ${e.code || e.message}`);
  }
  const h = mod.site && mod.site.harbourPage;
  if (!h || typeof h.gameTitle !== 'string' || !h.gameTitle || typeof h.launch !== 'string' || !h.launch) {
    throw new Error('src/content/site.ts: site.harbourPage.gameTitle and site.harbourPage.launch must be non-empty strings');
  }
  return { gameTitle: h.gameTitle, launch: h.launch };
}

export function stringLeaves(v, out = []) {
  if (typeof v === 'string') out.push(v);
  else if (v && typeof v === 'object') for (const x of Object.values(v)) stringLeaves(x, out);
  return out;
}

// Every text GAME_COPY must hold after stage B (A texts plus the B texts); v26: plus the C2 exact texts.
export function allGameTexts() {
  return new Set([
    ...Object.values(A_SCALARS),
    ...Object.values(A_GROUPS).flatMap((g) => Object.values(g)),
    ...Object.values(A_SHIPS).flat(),
    ...CANVAS_LABELS,
    ...Object.values(B2_SCALARS),
    ...Object.values(B2_SHIPS).flat(),
    ...stringLeaves(B2_HUD),
    ...Object.values(B3_SCALARS),
    ...stringLeaves(B3_TOUCH),
    ...stringLeaves(B3_END),
    ...Object.values(C2_SCALARS),
  ]);
}

export async function loadGameCopy() {
  const mod = await import(new URL('../../../src/game/copy.ts', import.meta.url).href);
  if (!mod.GAME_COPY || typeof mod.GAME_COPY !== 'object') throw new Error('copy.ts must export GAME_COPY');
  return mod.GAME_COPY;
}

// B plan 4.3: launchCopy.ts is optional (deleted when it ends up empty). Returns null when the file does not exist.
export async function loadLaunchCopyModule() {
  const url = new URL('../../../src/game/launchCopy.ts', import.meta.url);
  const fs = await import('node:fs');
  if (!fs.existsSync(url)) return null;
  return import(url.href);
}
