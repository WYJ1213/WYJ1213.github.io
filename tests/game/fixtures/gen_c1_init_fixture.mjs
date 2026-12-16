// Generator for c1_init_b2c2625.json (C plan v3.1, C1.0 rule 1: "initialisation unchanged").
// NOT a test. Run it ONLY against the baseline engine b2c2625, for example:
//   git show b2c2625:src/game/engine.ts > "$TMP/engine_b2c2625.ts"
//   node tests/game/fixtures/gen_c1_init_fixture.mjs "$TMP/engine_b2c2625.ts" > tests/game/fixtures/c1_init_b2c2625.json
// The projection keeps only what C1.0 rule 1 names: lineup (id, team, cls, isPlayer), map (island points),
// spawn (x, y, heading) and the main random stream state after createMatch (state.rng). hp is left out on
// purpose (C1.2 changes maxHp). ASCII-only.
import { createHash } from 'node:crypto';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { projectInit, initConfigs } from './c1_init_projection.mjs';

const enginePath = process.argv[2];
if (!enginePath) {
  console.error('usage: node gen_c1_init_fixture.mjs <path to baseline engine.ts>');
  process.exit(2);
}
const E = await import(pathToFileURL(path.resolve(enginePath)).href);
if (E.ENGINE_MARKER !== 'naval-engine-v1') throw new Error('not the naval engine');

const digest = (v) => createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0, 16);
const { hashed, full } = initConfigs(E);
const out = {
  base: 'b2c2625',
  note: 'C1.0 rule 1 fixture; generated from the baseline engine by gen_c1_init_fixture.mjs; projection in c1_init_projection.mjs',
  // Each hashed entry: [seed, playerClass, difficulty, teammates or null, digest of the projection].
  hashed: hashed.map((o) => [o.seed, o.playerClass, o.difficulty, o.teammates ?? null, digest(projectInit(E.createMatch(o)))]),
  full: full.map((opts) => ({ opts, init: projectInit(E.createMatch(opts)) })),
};
process.stdout.write(JSON.stringify(out) + '\n');
