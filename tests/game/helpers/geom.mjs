// Geometry and reference helpers for the naval game tests (plan v5, A segment: GT1-GT10).
// Pure functions only; no engine import. ASCII-only file.
// Coordinate system (plan 2.2): x right, y down. A polygon listed "clockwise" on screen (y down) has a
// POSITIVE shoelace sum  sum(x_i*y_{i+1} - x_{i+1}*y_i)  when computed on the raw coordinates.

// Reference mulberry32 (the canonical public-domain version), independent of the engine.
export function mulberry32Ref(seed) {
  let a = seed >>> 0;
  return {
    next() {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
  };
}

export const TAU = Math.PI * 2;

// Wrap an angle to (-pi, pi].
export function wrapAngle(a) {
  let r = ((a + Math.PI) % TAU + TAU) % TAU - Math.PI;
  if (r <= -Math.PI) r += TAU;
  return r;
}

export function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function shoelace(points) {
  let s = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const q = points[(i + 1) % points.length];
    s += p.x * q.y - q.x * p.y;
  }
  return s;
}

// Returns null when the polygon is convex, simple (winds exactly once) and has positive orientation
// (clockwise on screen); otherwise a short reason string.
export function convexClockwiseProblem(points, eps = 1e-9) {
  const n = points.length;
  if (n < 3) return 'fewer than 3 vertices';
  for (const p of points) if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return 'non-finite vertex';
  if (!(shoelace(points) > 0)) return `not clockwise on screen (shoelace ${shoelace(points)})`;
  let turning = 0;
  for (let i = 0; i < n; i++) {
    const a = points[i];
    const b = points[(i + 1) % n];
    const c = points[(i + 2) % n];
    const e1x = b.x - a.x;
    const e1y = b.y - a.y;
    const e2x = c.x - b.x;
    const e2y = c.y - b.y;
    if (Math.hypot(e1x, e1y) <= eps) return `zero-length edge at vertex ${i}`;
    const cross = e1x * e2y - e1y * e2x;
    if (cross < -eps) return `reflex turn at vertex ${(i + 1) % n}`;
    turning += Math.atan2(cross, e1x * e2x + e1y * e2y);
  }
  if (Math.abs(turning - TAU) > 1e-6) return `total turning ${turning} != 2*pi (self-intersecting)`;
  return null;
}

export function distPointSegment(p, a, b) {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const L2 = vx * vx + vy * vy;
  let t = L2 === 0 ? 0 : ((p.x - a.x) * vx + (p.y - a.y) * vy) / L2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (a.x + t * vx), p.y - (a.y + t * vy));
}

// Shortest distance from p to the polygon boundary (plan 2.2 isStuck uses this).
export function distToBoundary(p, points) {
  let d = Infinity;
  for (let i = 0; i < points.length; i++) d = Math.min(d, distPointSegment(p, points[i], points[(i + 1) % points.length]));
  return d;
}

// Even-odd ray casting.
export function pointInPolygon(p, points) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[i];
    const b = points[j];
    if ((a.y > p.y) !== (b.y > p.y)) {
      const x = ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x;
      if (p.x < x) inside = !inside;
    }
  }
  return inside;
}

// Strictly inside: inside by ray casting AND more than tol away from the boundary.
export function strictlyInside(p, points, tol = 1e-6) {
  return pointInPolygon(p, points) && distToBoundary(p, points) > tol;
}

function segmentsIntersect(a, b, c, d) {
  const o = (p, q, r) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
}

// Minimum distance between two polygons (0 if they touch, overlap or one contains the other).
export function polygonDistance(P, Q) {
  for (const p of P) if (pointInPolygon(p, Q)) return 0;
  for (const q of Q) if (pointInPolygon(q, P)) return 0;
  for (let i = 0; i < P.length; i++) {
    for (let j = 0; j < Q.length; j++) {
      if (segmentsIntersect(P[i], P[(i + 1) % P.length], Q[j], Q[(j + 1) % Q.length])) return 0;
    }
  }
  let d = Infinity;
  for (const p of P) d = Math.min(d, distToBoundary(p, Q));
  for (const q of Q) d = Math.min(d, distToBoundary(q, P));
  return d;
}

export function circumcircle(a, b, c) {
  const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
  if (Math.abs(d) < 1e-12) return null;
  const a2 = a.x * a.x + a.y * a.y;
  const b2 = b.x * b.x + b.y * b.y;
  const c2 = c.x * c.x + c.y * c.y;
  const x = (a2 * (b.y - c.y) + b2 * (c.y - a.y) + c2 * (a.y - b.y)) / d;
  const y = (a2 * (c.x - b.x) + b2 * (a.x - c.x) + c2 * (b.x - a.x)) / d;
  return { x, y, r: Math.hypot(a.x - x, a.y - y) };
}

// Minimum enclosing circle by brute force over pairs and triples (fine for <= 8 points).
export function minEnclosingCircle(points) {
  const contains = (c) => points.every((p) => Math.hypot(p.x - c.x, p.y - c.y) <= c.r * (1 + 1e-12) + 1e-9);
  let best = null;
  const consider = (c) => {
    if (c && contains(c) && (!best || c.r < best.r)) best = c;
  };
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      const a = points[i];
      const b = points[j];
      consider({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, r: Math.hypot(a.x - b.x, a.y - b.y) / 2 });
      for (let k = j + 1; k < points.length; k++) consider(circumcircle(a, b, points[k]));
    }
  }
  return best;
}

// If every vertex lies on one circle (relative tolerance), return that circle; otherwise null.
export function concyclicCircle(points, relTol = 1e-6) {
  if (points.length < 3) return null;
  const c = circumcircle(points[0], points[1], points[2]);
  if (!c) return null;
  for (const p of points) if (Math.abs(Math.hypot(p.x - c.x, p.y - c.y) - c.r) > relTol * c.r) return null;
  return c;
}

// The "circumscribed circle" used for plan 2.2 island radius/spacing checks: the circle through all
// vertices when the polygon is cyclic, otherwise the minimum enclosing circle (see delivery notes).
export function islandCircle(points) {
  return concyclicCircle(points) || minEnclosingCircle(points);
}

// Chi-square critical value (upper tail) via Wilson-Hilferty; z = 3.719 ~ p = 1e-4.
export function chiSquareCritical(df, z = 3.719) {
  const k = df;
  return k * Math.pow(1 - 2 / (9 * k) + z * Math.sqrt(2 / (9 * k)), 3);
}

// Bearing (radians, y down) from a to b; 0 = +x, positive = clockwise on screen.
export function bearing(a, b) {
  return Math.atan2(b.y - a.y, b.x - a.x);
}

// Axis-aligned rectangle island, clockwise on screen (positive shoelace).
export function rectIsland(x0, y0, x1, y1) {
  return { points: [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }] };
}
