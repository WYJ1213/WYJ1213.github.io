// Teammate menu rules (B plan v4 section 3), computed independently from engine.validTeammates. ASCII-only.
// A class is selectable in a slot iff some valid combination (multiset compare) contains the classes chosen in
// the other two slots plus this one.
import * as E from '../../../src/game/engine.ts';

export const CLASSES = ['DD', 'CA', 'BB', 'CV', 'SS'];
export const PLAYER_CLASSES = ['DD', 'CA', 'BB'];
export const POINTS = Object.fromEntries(CLASSES.map((c) => [c, E.SHIP_SPECS[c].points]));

export const msKey = (arr) => arr.filter(Boolean).slice().sort().join(',');

export function validRows(player) {
  return E.validTeammates(player).map((r) => [...r]);
}

export function containsMultiset(row, part) {
  const rest = [...row];
  for (const c of part) {
    const i = rest.indexOf(c);
    if (i < 0) return false;
    rest.splice(i, 1);
  }
  return true;
}

export function completable(player, part) {
  return validRows(player).some((r) => containsMultiset(r, part.filter(Boolean)));
}

// slots: array of 3 entries, each '' (empty) or a class.
export function selectable(player, slots, k, cls) {
  const others = slots.filter((c, i) => i !== k && c);
  return completable(player, [...others, cls]);
}

export function expectedButtons(player, slots) {
  const out = {};
  for (let k = 0; k < 3; k++) for (const c of CLASSES) out[`${k + 1}:${c}`] = { enabled: selectable(player, slots, k, c), pressed: slots[k] === c };
  return out;
}

export function usedPoints(player, slots) {
  return POINTS[player] + slots.filter(Boolean).reduce((s, c) => s + POINTS[c], 0);
}

export function isValidFull(player, slots) {
  return slots.every(Boolean) && validRows(player).some((r) => msKey(r) === msKey(slots));
}

// Ship change rule: keep when every filled slot stays selectable under the new ship, else re-randomise.
export function keptOnShipChange(newPlayer, slots) {
  return slots.every((c, k) => !c || selectable(newPlayer, slots, k, c));
}

// Click transition: clicking class c in slot k (it must be selectable) selects it, or clears the slot when already chosen.
export function clickResult(slots, k, c) {
  const n = [...slots];
  n[k] = slots[k] === c ? '' : c;
  return n;
}

// Breadth-first search over reachable states from the empty slots; returns { states: Map(key -> {slots, path}), transitions }.
export function reachable(player) {
  const key = (s) => s.join('|');
  const start = ['', '', ''];
  const states = new Map([[key(start), { slots: start, path: [] }]]);
  const queue = [start];
  let transitions = 0;
  while (queue.length) {
    const s = queue.shift();
    const base = states.get(key(s));
    for (let k = 0; k < 3; k++) for (const c of CLASSES) {
      if (!selectable(player, s, k, c)) continue;
      transitions++;
      const n = clickResult(s, k, c);
      if (!states.has(key(n))) {
        states.set(key(n), { slots: n, path: [...base.path, [k, c]] });
        queue.push(n);
      }
    }
  }
  return { states, transitions };
}
