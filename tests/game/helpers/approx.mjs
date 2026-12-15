// Page state vs Node replay (v15). The bundled browser engine and Node's import of engine.ts can differ in the
// last bit of a float (seen: ship y 412.15312022987706 in the page vs 412.153120229877 in Node, 1 ULP), so
// replays are compared structurally with an absolute tolerance on non-integer numbers. Exact: types, key sets,
// array lengths, strings, booleans, null, and numbers that are integers on both sides (ids, ticks, counts, RNG
// state, gears). -0 equals 0; NaN equals NaN. ASCII-only.
import assert from 'node:assert/strict';

export const FLOAT_TOL = 1e-6;

// Paths where a and b differ (at most `max`), with both values.
export function approxDiffs(a, b, { tol = FLOAT_TOL, max = 20 } = {}) {
  const out = [];
  const walk = (x, y, p) => {
    if (out.length >= max) return;
    if (typeof x === 'number' && typeof y === 'number') {
      if (Number.isNaN(x) && Number.isNaN(y)) return;
      if (Number.isInteger(x) && Number.isInteger(y)) { if (x !== y) out.push(`${p}: ${x} vs ${y}`); return; }
      if (!Number.isFinite(x) || !Number.isFinite(y)) { if (x !== y) out.push(`${p}: ${x} vs ${y}`); return; }
      if (Math.abs(x - y) > tol) out.push(`${p}: ${x} vs ${y} (diff ${Math.abs(x - y)})`);
      return;
    }
    if (x === null || y === null || typeof x !== 'object' || typeof y !== 'object') {
      if (x !== y) out.push(`${p}: ${JSON.stringify(x)} vs ${JSON.stringify(y)}`);
      return;
    }
    if (Array.isArray(x) !== Array.isArray(y)) { out.push(`${p}: array vs object`); return; }
    if (Array.isArray(x)) {
      if (x.length !== y.length) { out.push(`${p}: length ${x.length} vs ${y.length}`); return; }
      for (let i = 0; i < x.length; i++) walk(x[i], y[i], `${p}[${i}]`);
      return;
    }
    const kx = Object.keys(x).sort();
    const ky = Object.keys(y).sort();
    if (kx.join('\u0000') !== ky.join('\u0000')) { out.push(`${p}: keys ${JSON.stringify(kx)} vs ${JSON.stringify(ky)}`); return; }
    for (const k of kx) walk(x[k], y[k], p ? `${p}.${k}` : k);
  };
  walk(a, b, '');
  return out;
}

// assert.deepEqual replacement for page state vs Node replay.
export function assertStateNear(actual, expected, message, opts) {
  const d = approxDiffs(actual, expected, opts);
  assert.deepEqual(d, [], `${message} (page vs Node replay, numbers within ${(opts && opts.tol) || FLOAT_TOL})`);
}
