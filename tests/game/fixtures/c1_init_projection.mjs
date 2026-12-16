// Shared by gen_c1_init_fixture.mjs and c1_determinism.test.mjs (C plan v3.1, C1.0 rule 1). ASCII-only.
// Projection of a freshly created match onto what C1.0 rule 1 keeps fixed: lineup, map, spawn points and
// the main random stream state at the end of createMatch. Numbers are kept as they are (JSON keeps doubles
// exactly), so a digest of JSON.stringify(projection) compares bit for bit.
export function projectInit(st) {
  return {
    rng: st.rng,
    ships: st.ships.map((s) => [s.id, s.team, s.cls, s.isPlayer, s.x, s.y, s.heading]),
    islands: st.islands.map((i) => i.points.map((p) => [p.x, p.y])),
  };
}

const CLASSES = ['DD', 'CA', 'BB', null];
const DIFFS = ['recruit', 'officer', 'veteran'];
const ODD_SEEDS = [0, -1, 2147483647, 4294967295, 123456789, -987654321];

// The configurations stored in the fixture (the test reads them back from the fixture file).
export function initConfigs(E) {
  const hashed = [];
  for (let seed = 1; seed <= 300; seed++) {
    for (const playerClass of CLASSES) for (const difficulty of DIFFS) hashed.push({ seed, playerClass, difficulty });
  }
  for (const seed of ODD_SEEDS) for (const playerClass of CLASSES) hashed.push({ seed, playerClass, difficulty: 'officer' });
  // Custom rosters (B plan): every valid teammate row of every player class, seeds 1-10.
  for (const playerClass of ['DD', 'CA', 'BB']) {
    for (const row of E.validTeammates(playerClass)) {
      for (let seed = 1; seed <= 10; seed++) hashed.push({ seed, playerClass, difficulty: 'veteran', teammates: [...row].reverse() });
    }
  }
  const full = [];
  for (let seed = 1; seed <= 3; seed++) for (const playerClass of CLASSES) full.push({ seed, playerClass, difficulty: 'officer' });
  return { hashed, full };
}
