// Scenario helpers for the naval game engine tests (plan v5, A segment).
// Tests build scenarios ONLY by writing the MatchState / Ship fields documented in plan 2.2
// (ships[].x/y/heading/speed/gear/hp/alive, islands, tick, timeLeft, stats) on a state returned by
// createMatch, in place, and then calling step(). ASCII-only file.
import * as E from '../../../src/game/engine.ts';

export { E };

export const NOOP = Object.freeze({ gear: 0, rudder: 0, fireAt: null, fireForward: false, special: false });

export function inp(over = {}) {
  return { gear: 0, rudder: 0, fireAt: null, fireForward: false, special: false, ...over };
}

export function ship(state, id) {
  const s = state.ships.find((sh) => sh.id === id);
  if (!s) throw new Error(`no ship with id ${id}`);
  return s;
}

export function spec(s) {
  return E.SHIP_SPECS[s.cls];
}

export function greens(state) {
  return state.ships.filter((s) => s.team === 'green').sort((a, b) => a.id - b.id);
}

export function reds(state) {
  return state.ships.filter((s) => s.team === 'red').sort((a, b) => a.id - b.id);
}

// Sink every ship whose id is not in keep (by writing alive=false, hp=0).
export function isolate(state, keepIds) {
  const keep = new Set(keepIds);
  for (const s of state.ships) {
    if (!keep.has(s.id)) {
      s.alive = false;
      s.hp = 0;
    }
  }
}

// Replace the islands in place (the array object is kept).
export function setIslands(state, islands) {
  state.islands.splice(0, state.islands.length, ...islands);
}

function mustBeAlive(s, what) {
  if (!s || s.alive !== true) throw new Error(`${what}: ship ${s && s.id} is sunk; the scenario no longer holds`);
}

// Hold a ship still at (x, y): speed 0, gear 1 (stop). Heading is set only when given.
// Throws on a sunk ship so a scenario cannot silently keep "pinning" a dead ship.
export function pin(s, x, y, heading) {
  mustBeAlive(s, 'pin');
  s.x = x;
  s.y = y;
  s.speed = 0;
  s.gear = 1;
  if (heading !== undefined) s.heading = heading;
}

// Put a ship back at (x, y) without touching speed, gear or heading (the AI keeps steering).
export function pinPos(s, x, y) {
  mustBeAlive(s, 'pinPos');
  s.x = x;
  s.y = y;
}

// Restore full hp (or the given hp). Throws on a sunk ship.
export function refill(s, hp) {
  mustBeAlive(s, 'refill');
  s.hp = hp === undefined ? spec(s).maxHp : hp;
}

export function hitEvents(state, pred = () => true) {
  return (state.events || []).filter((e) => e && e.type === 'hit' && pred(e));
}

export function eventsOf(state, type) {
  return (state.events || []).filter((e) => e && e.type === type);
}

export function vis(state, team, id) {
  const m = E.visibility(state, team);
  if (!(m instanceof Map)) throw new Error('visibility() must return a Map');
  return m.get(id);
}

// First seed in [from, to] whose createMatch(opts) satisfies pred; throws when none does.
export function findMatch(opts, pred, from = 1, to = 4000) {
  for (let seed = from; seed <= to; seed++) {
    const st = E.createMatch({ ...opts, seed });
    if (pred(st)) return { seed, state: st };
  }
  throw new Error(`no seed in [${from}, ${to}] satisfies the scenario precondition for ${JSON.stringify(opts)}`);
}

export function polarFrom(p, angle, r) {
  return { x: p.x + r * Math.cos(angle), y: p.y + r * Math.sin(angle) };
}

export const DEG = Math.PI / 180;

// Worst damage one red ship can deal in a single frame (gun volley + one skill volley; skill numbers
// from plan 3.2). Scenarios that keep the player alive by refilling hp before every step use only
// enemies whose worst single-frame damage is below the player's maxHp.
const SKILL_VOLLEY = { torpedo: 3 * 15, subTorpedo: 2 * 15, planes: 3 * 8, radar: 0 };
export function worstFrameDamage(cls) {
  const sp = E.SHIP_SPECS[cls];
  return (sp.gun ? sp.gun.shells * sp.gun.damage : 0) + (sp.special ? SKILL_VOLLEY[sp.special] : 0);
}
// B0 (R1): the target must also survive one full gun volley of the player (all shells hitting in the same frame),
// so a scenario that refills it before every step never sees it sink, whatever lineup the seed search finds.
export function playerVolley(playerClass) {
  const g = E.SHIP_SPECS[playerClass].gun;
  return g ? g.shells * g.damage : 0;
}
export function safeEnemies(state, playerClass) {
  const hp = E.SHIP_SPECS[playerClass].maxHp;
  return state.ships.filter((s) => s.team === 'red' && worstFrameDamage(s.cls) < hp && E.SHIP_SPECS[s.cls].maxHp > playerVolley(playerClass));
}
// A match (seed search) with at least one red ship that cannot kill the player in one frame.
export function safeTargetMatch(playerClass, extra = () => true) {
  const { state } = findMatch({ playerClass, difficulty: 'recruit' }, (s) => safeEnemies(s, playerClass).some((r) => extra(r)));
  return { st: state, t: safeEnemies(state, playerClass).find((r) => extra(r)) };
}
