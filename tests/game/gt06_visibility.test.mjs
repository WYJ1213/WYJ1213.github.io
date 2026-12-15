// GT6 (G4) radar visibility (plan D4) and AI not using unseen positions (D4, D5). ASCII-only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { E, inp, ship, isolate, setIslands, pin, pinPos, refill, findMatch, reds, hitEvents, eventsOf, vis, polarFrom, DEG, worstFrameDamage } from './helpers/scenario.mjs';
import { rectIsland, bearing, wrapAngle } from './helpers/geom.mjs';

const frames = (sec) => Math.round(sec / E.DT);
const det = (s) => E.SHIP_SPECS[s.cls].detectRange;
const noRadar = (r) => E.SHIP_SPECS[r.cls].special !== 'radar';

test('GT6 visibility(): own alive ships are 1, enemy values stay in [0,1] (fuzz, 3 seeds x 900 frames)', () => {
  for (const seed of [1, 2, 3]) {
    const st = E.createMatch({ seed, playerClass: null, difficulty: 'veteran' });
    for (let f = 0; f < 900 && !st.result; f++) {
      E.step(st, null);
      for (const team of ['green', 'red']) {
        const m = E.visibility(st, team);
        assert.ok(m instanceof Map, 'visibility must return a Map');
        for (const s of st.ships) {
          if (!s.alive) continue;
          const v = m.get(s.id);
          if (s.team === team) assert.equal(v, 1, `seed ${seed} tick ${st.tick}: own ship ${s.id} visibility ${v}`);
          else assert.ok(typeof v === 'number' && v >= 0 && v <= 1, `seed ${seed} tick ${st.tick}: enemy ${s.id} visibility ${v}`);
        }
      }
    }
  }
});

test('GT6 sweep: unseen until swept, then 1, linear fade over FADE_SECONDS, re-swept every SWEEP_PERIOD; bearings 120 deg apart swept 1/3 period apart; beyond detectRange never seen', () => {
  const pdet = E.SHIP_SPECS.DD.detectRange;
  const pick = (s) => reds(s).filter((r) => noRadar(r) && det(r) > pdet + 10);
  const { state: st } = findMatch({ playerClass: 'DD', difficulty: 'recruit' }, (s) => pick(s).length >= 2 && reds(s).filter(noRadar).length >= 3);
  const [X, Y] = pick(st);
  const Z = reds(st).filter(noRadar).find((r) => r.id !== X.id && r.id !== Y.id);
  isolate(st, [0, X.id, Y.id, Z.id]);
  setIslands(st, []);
  const p = ship(st, 0);
  const PP = { x: 700, y: 400 };
  const px = polarFrom(PP, 1 * DEG, (pdet + det(X)) / 2);
  const py = polarFrom(PP, 121 * DEG, (pdet + det(Y)) / 2);
  const pz = polarFrom(PP, 180 * DEG, Math.max(det(Z), pdet, E.CLOSE_RANGE) + 20);
  const vx = [];
  const vy = [];
  const n = frames(E.SWEEP_PERIOD) * 3 + 30;
  for (let f = 0; f < n; f++) {
    pin(p, PP.x, PP.y, 0);
    pin(X, px.x, px.y);
    pin(Y, py.x, py.y);
    pin(Z, pz.x, pz.y);
    E.step(st, null);
    vx.push(vis(st, 'green', X.id));
    vy.push(vis(st, 'green', Y.id));
    assert.equal(vis(st, 'green', Z.id), 0, `frame ${f}: enemy beyond its detectRange became visible`);
    assert.deepEqual(eventsOf(st, 'fire'), [], 'precondition: nobody may fire in this scenario');
  }
  const P = frames(E.SWEEP_PERIOD);
  const stepDown = E.DT / E.FADE_SECONDS;
  const sweeps = (v) => v.map((x, f) => (x === 1 && (f === 0 || v[f - 1] !== 1) ? f : -1)).filter((f) => f >= 0);
  for (const [name, v] of [['X', vx], ['Y', vy]]) {
    const sw = sweeps(v);
    assert.ok(sw.length >= 3, `${name}: swept ${sw.length} times in ${n} frames`);
    assert.ok(sw[0] <= P + 1, `${name}: first sweep at frame ${sw[0]}`);
    for (let f = 0; f < sw[0]; f++) assert.equal(v[f], 0, `${name} frame ${f}: visible before the first sweep`);
    for (let i = 1; i < sw.length; i++) assert.ok(Math.abs(sw[i] - sw[i - 1] - P) <= 1, `${name}: sweeps ${sw[i] - sw[i - 1]} frames apart`);
    let zeroSeen = false;
    for (let f = sw[0] + 1; f < v.length; f++) {
      const last = Math.max(...sw.filter((s) => s <= f));
      if (last === f) continue;
      const k = f - last;
      const want = Math.max(0, 1 - k * stepDown);
      assert.ok(Math.abs(v[f] - want) <= stepDown + 1e-9, `${name} frame ${f}: visibility ${v[f]}, expected ~${want}`);
      if (v[f] < 1 && v[f - 1] > stepDown + 1e-9 && v[f - 1] < 1) assert.ok(Math.abs(v[f - 1] - v[f] - stepDown) <= 1e-9, `${name} frame ${f}: fade not linear (${v[f - 1]} -> ${v[f]})`);
      if (v[f] === 0) zeroSeen = true;
      assert.ok(v[f] >= 0, `${name}: negative visibility`);
    }
    if (E.FADE_SECONDS < E.SWEEP_PERIOD - 2 * E.DT) assert.ok(zeroSeen, `${name}: never faded to 0 between sweeps`);
  }
  const d = (((vy.indexOf(1) - vx.indexOf(1)) % P) + P) % P;
  assert.ok(Math.abs(d - P / 3) <= 1 || Math.abs(d - (2 * P) / 3) <= 1, `targets 120 deg apart were swept ${d} frames apart (period ${P})`);
});

test('GT6 sweep: an island on the line of sight blocks detection', () => {
  const pdet = E.SHIP_SPECS.DD.detectRange;
  const pick = (s) => reds(s).filter((r) => noRadar(r) && det(r) > pdet + 10);
  const { state: st } = findMatch({ playerClass: 'DD', difficulty: 'recruit' }, (s) => pick(s).length >= 1);
  const X = pick(st)[0];
  isolate(st, [0, X.id]);
  const PP = { x: 600, y: 450 };
  const d = (pdet + det(X)) / 2;
  setIslands(st, [rectIsland(PP.x + d / 2 - 5, PP.y - 60, PP.x + d / 2 + 5, PP.y + 60)]);
  const p = ship(st, 0);
  for (let f = 0; f < frames(E.SWEEP_PERIOD) * 2 + 20; f++) {
    pin(p, PP.x, PP.y, 0);
    pin(X, PP.x + d, PP.y);
    E.step(st, null);
    assert.equal(vis(st, 'green', X.id), 0, `frame ${f}: enemy behind an island was detected`);
  }
});

test('GT6 close range: within CLOSE_RANGE always 1 (even through an island); an SS just outside it behind an island stays 0', () => {
  // Any enemy at CLOSE_RANGE - 10 with a wall in between.
  {
    const { state: st } = findMatch({ playerClass: 'BB', difficulty: 'recruit' }, () => true);
    const t = reds(st)[0];
    isolate(st, [0, t.id]);
    const PP = { x: 600, y: 450 };
    const d = E.CLOSE_RANGE - 10;
    setIslands(st, [rectIsland(PP.x + d / 2 - 4, PP.y - 60, PP.x + d / 2 + 4, PP.y + 60)]);
    const p = ship(st, 0);
    for (let f = 0; f < 400; f++) {
      pin(p, PP.x, PP.y, 0);
      pin(t, PP.x + d, PP.y);
      refill(p);
      refill(t);
      E.step(st, null);
      assert.equal(vis(st, 'green', t.id), 1, `frame ${f}: enemy at ${d} not visible`);
    }
  }
  // SS at CLOSE_RANGE -/+ 0.05 behind a wall (the wall also stops the SS from seeing the player).
  assert.equal(E.SHIP_SPECS.SS.detectRange, 0, 'plan D4: SS detectRange is 0');
  for (const [d, want] of [[E.CLOSE_RANGE - 0.05, 1], [E.CLOSE_RANGE + 0.05, 0]]) {
    const { state: st } = findMatch({ playerClass: 'DD', difficulty: 'recruit' }, (s) => reds(s).some((r) => r.cls === 'SS'));
    const ss = reds(st).find((r) => r.cls === 'SS');
    isolate(st, [0, ss.id]);
    const PP = { x: 600, y: 450 };
    setIslands(st, [rectIsland(PP.x + d / 2 - 4, PP.y - 60, PP.x + d / 2 + 4, PP.y + 60)]);
    const p = ship(st, 0);
    for (let f = 0; f < 400; f++) {
      pin(p, PP.x, PP.y, 0);
      pin(ss, PP.x + d, PP.y);
      refill(p);
      refill(ss);
      E.step(st, null);
      assert.equal(vis(st, 'green', ss.id), want, `frame ${f}: SS at ${d} visibility`);
    }
  }
});

for (const how of ['gun', 'torpedo']) {
  test(`GT6 reveal: after the player fires (${how}) the other team sees it for FIRE_REVEAL_SECONDS`, () => {
    const pdet = E.SHIP_SPECS.DD.detectRange;
    const D = Math.max(pdet, E.CLOSE_RANGE) + 220;
    // R must not be able to sink the DD in one frame once it sees it (skill reach from plan 3.2).
    const reach = (r) => {
      const sp = E.SHIP_SPECS[r.cls];
      const skill = { torpedo: 450, subTorpedo: 400, planes: Infinity, radar: 0 }[sp.special] ?? 0;
      return Math.max(sp.gun ? sp.gun.range : 0, skill);
    };
    const ok = (r) => noRadar(r) && (worstFrameDamage(r.cls) < E.SHIP_SPECS.DD.maxHp || reach(r) < D - 20);
    const { state: st } = findMatch({ playerClass: 'DD', difficulty: 'recruit' }, (s) => reds(s).some(ok));
    const R = reds(st).find(ok);
    isolate(st, [0, R.id]);
    setIslands(st, []);
    const p = ship(st, 0);
    const PP = { x: 400, y: 450 };
    const RP = { x: PP.x + D, y: PP.y };
    const vr = [];
    let F = -1;
    for (let f = 0; f < frames(E.FIRE_REVEAL_SECONDS + E.FADE_SECONDS) + frames(8) + 20; f++) {
      pin(p, PP.x, PP.y, 0);
      pin(R, RP.x, RP.y);
      refill(p);
      const sf = st.stats.shotsFired;
      const nt = st.torpedoes.length;
      const input = F >= 0 ? null : how === 'gun' ? inp({ fireAt: { x: PP.x, y: 100 } }) : inp({ special: true });
      E.step(st, input);
      if (F < 0 && (how === 'gun' ? st.stats.shotsFired > sf : st.torpedoes.length > nt)) F = f;
      vr.push(vis(st, 'red', 0));
    }
    assert.ok(F >= 0, 'player never fired');
    for (let f = 0; f < F; f++) assert.equal(vr[f], 0, `frame ${f}: player visible to red before firing`);
    for (let f = F; f <= F + frames(E.FIRE_REVEAL_SECONDS) - 3; f++) assert.equal(vr[f], 1, `frame ${f} (+${f - F}): player not visible to red after firing`);
    const later = F + frames(E.FIRE_REVEAL_SECONDS) + frames(E.FADE_SECONDS) + 3;
    assert.ok(later < vr.length);
    assert.equal(vr[later], 0, 'player still visible long after the reveal window');
  });
}

test('GT6 SS: never found by the sweep; visible for FIRE_REVEAL_SECONDS once it launches torpedoes', () => {
  assert.equal(E.SHIP_SPECS.SS.detectRange, 0, 'plan D4: SS detectRange is 0');
  const { state: st } = findMatch({ playerClass: 'BB', difficulty: 'veteran' }, (s) => reds(s).some((r) => r.cls === 'SS'));
  const ss = reds(st).find((r) => r.cls === 'SS');
  isolate(st, [0, ss.id]);
  setIslands(st, []);
  const p = ship(st, 0);
  const PP = { x: 500, y: 450 };
  const vs = [];
  let T = -1;
  for (let f = 0; f < frames(40) && (T < 0 || f < T + frames(E.FIRE_REVEAL_SECONDS) + 5); f++) {
    pin(p, PP.x, PP.y, 0);
    pin(ss, PP.x + 300, PP.y);
    refill(p);
    refill(ss);
    const nt = st.torpedoes.length;
    E.step(st, null);
    if (T < 0 && st.torpedoes.length > nt) T = f;
    vs.push(vis(st, 'green', ss.id));
  }
  for (let f = 0; f < (T < 0 ? vs.length : T); f++) assert.equal(vs[f], 0, `frame ${f}: SS at 300 visible without firing`);
  assert.ok(T >= 0, 'the SS AI never launched torpedoes at a visible BB 300 away within 40 s');
  for (let f = T; f <= T + frames(E.FIRE_REVEAL_SECONDS) - 3; f++) assert.equal(vs[f], 1, `frame ${f} (+${f - T}): SS not visible after launching`);
});

// Each difficulty in its own match (red uses the match difficulty); observed only through step():
// no shot, no hit, and the AI keeps cruising toward the green spawn-zone centre (D2: x 80-240, y 150-750),
// not toward the hidden player. The player is 350 away (inside the AI's gun range and inside the player's
// detectRange), so only the island hides it.
for (const difficulty of ['recruit', 'officer', 'veteran']) {
  test(`GT6 AI (${difficulty}): an enemy hidden behind an island is not fired at and does not steer the AI`, () => {
    const ok = (r) => noRadar(r) && E.SHIP_SPECS[r.cls].gun && E.SHIP_SPECS[r.cls].gun.range > 370;
    const { state: st } = findMatch({ playerClass: 'DD', difficulty }, (s) => reds(s).some(ok));
    const G = reds(st).find(ok);
    isolate(st, [0, G.id]);
    const PP = { x: 800, y: 150 };
    const GP = { x: 800, y: 500 };
    const SPAWN_G = { x: (80 + 240) / 2, y: (150 + 750) / 2 };
    setIslands(st, [rectIsland(720, 295, 880, 305)]);
    const p = ship(st, 0);
    G.heading = Math.PI / 2;
    for (let f = 0; f < 600; f++) {
      pin(p, PP.x, PP.y, 0);
      refill(p);
      pinPos(G, GP.x, GP.y);
      E.step(st, null);
      assert.equal(vis(st, 'red', 0), 0, `frame ${f}: precondition failed, hidden player is visible to red`);
      assert.deepEqual(eventsOf(st, 'fire'), [], `frame ${f}: the AI fired although no enemy was ever seen`);
      assert.deepEqual(hitEvents(st, (e) => e.targetId === 0), [], `frame ${f}: hidden player was hit`);
    }
    const toSpawn = Math.abs(wrapAngle(G.heading - bearing(GP, SPAWN_G)));
    const toHidden = Math.abs(wrapAngle(G.heading - bearing(GP, PP)));
    assert.ok(toSpawn < 20 * DEG, `AI heading ${(G.heading / DEG).toFixed(1)} deg is not toward the enemy spawn centre (off by ${(toSpawn / DEG).toFixed(1)})`);
    assert.ok(toHidden > 45 * DEG, 'AI is heading toward the hidden player');
  });
}

test('GT6 AI: an unseen enemy inside gun range but outside detection is never hit; control: once revealed by firing, the AI does fire', () => {
  const pdet = E.SHIP_SPECS.DD.detectRange;
  const D = Math.max(pdet, E.CLOSE_RANGE) + 70;
  const ok = (r) => noRadar(r) && E.SHIP_SPECS[r.cls].gun && E.SHIP_SPECS[r.cls].gun.range >= D + 20;
  for (const control of [false, true]) {
    const { state: st } = findMatch({ playerClass: 'DD', difficulty: 'veteran' }, (s) => reds(s).some(ok));
    const G = reds(st).find(ok);
    isolate(st, [0, G.id]);
    setIslands(st, []);
    const p = ship(st, 0);
    const GP = { x: 1100, y: 750 };
    const PP = { x: 1100, y: 750 - D };
    let F = -1;
    let aiFire = 0;
    for (let f = 0; f < 1200; f++) {
      if (!p.alive || st.result) {
        assert.ok(control, 'non-control run: the unseen player was sunk');
        break;
      }
      pin(p, PP.x, PP.y, 0);
      pin(G, GP.x, GP.y);
      refill(p);
      const sf = st.stats.shotsFired;
      const wantFire = control && f >= 300 && F < 0;
      E.step(st, wantFire ? inp({ fireAt: { x: PP.x, y: 20 } }) : null);
      if (wantFire && st.stats.shotsFired > sf) F = f;
      else if (F >= 0 && f <= F + frames(E.FIRE_REVEAL_SECONDS)) aiFire += eventsOf(st, 'fire').length;
      if (!control) {
        assert.equal(vis(st, 'red', 0), 0, `frame ${f}: precondition failed, player visible to red`);
        assert.deepEqual(hitEvents(st, (e) => e.targetId === 0), [], `frame ${f}: unseen player was hit`);
      }
    }
    if (control) {
      assert.ok(F >= 0, 'control: player never fired');
      assert.ok(aiFire >= 1, 'control: AI did not fire at the revealed player within FIRE_REVEAL_SECONDS (scenario would be vacuous)');
    }
  }
});
