import { site } from "@/content/site";
import { shipShapes } from "@/lib/shipShapes";

const shapes = {
  DD: { L: 22, h: 10, p: shipShapes.DD },
  CA: { L: 26, h: 10, p: shipShapes.CA },
  BB: { L: 30, h: 11, p: shipShapes.BB },
  CV: { L: 30, h: 11, p: shipShapes.CV },
  SS: { L: 24, h: 9, p: shipShapes.SS },
} as const;
const classes = {
  DD: { speed: [14, 20], weight: .30, hp: 1 },
  CA: { speed: [9, 12], weight: .25, hp: 2 },
  BB: { speed: [5, 7], weight: .15, hp: 3 },
  CV: { speed: [6, 8], weight: .15, hp: 2 },
  SS: { speed: [4, 6], weight: .15, hp: 1 },
} as const;

type Kind = keyof typeof classes;

type Ship = {
  k: Kind;
  a: number;
  d: number;
  v: number;
  f: boolean;
  lit: number;
  age: number;
  life: number;
  hp: number;
  dead: boolean;
  sink: number;
};

type Point = {
  x: number;
  y: number;
};

type Effect = {
  age: number;
} & ((Point & {
  t: "boom";
  dur: number;
  big: boolean;
}) | (Point & {
  t: "splash";
  dur: number;
}) | (Point & {
  t: "plane";
  home: Ship;
  target: Ship;
  stage: number;
  h?: number;
  color: string;
}) | (Point & {
  t: "torp";
  vx: number;
  vy: number;
  color: string;
  side: boolean;
}) | {
  t: "shell";
  x0: number;
  y0: number;
  tx: number;
  ty: number;
  target: Ship;
  dur: number;
  color: string;
  trail: string;
  big: boolean;
});

function glyph(c: CanvasRenderingContext2D, k: Kind, x: number, y: number, angle: number, scale: number) {
  const shape = shapes[k];
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  c.beginPath();
  for (const polygon of shape.p) {
    polygon.forEach(([u, v], j) => {
      const px = (u - .5) * shape.L * scale, py = v * shape.h * scale;
      if (j)
        c.lineTo(px, py);
      else
        c.moveTo(px, py);
    });
    c.closePath();
  }
  c.fill();
  c.restore();
}

function pick(): Kind {
  let r = Math.random();
  for (const k of Object.keys(classes) as Kind[]) {
    r -= classes[k].weight;
    if (r < 0)
      return k;
  }
  return "DD";
}
// Positions are relative to the scope origin, so a scroll moves the entire scene.
const pos = (b: Ship) => ({ x: b.d * Math.cos(b.a), y: b.d * Math.sin(b.a) });
const SPEED = .9;

// Moving parts fade to this share of their strength behind text, with a soft edge of FEATHER px.
const DIM = .1, PAD = 3, FEATHER = 28, STEPS = 12;

export function createRadar(base: CanvasRenderingContext2D) {
  // Beam, ships and effects are drawn on their own layer so that only they are dimmed behind text.
  const cx = document.createElement("canvas").getContext("2d")!;
  const ships: Ship[] = [];
  const effects: Effect[] = [];
  const center = { x: 0, y: 0 };
  let viewportWidth = 0, viewportHeight = 0, radius = 0;
  let spawnHeight = 0, respawns = 0;
  let elapsed = 0, interval = 3, sweep = 0, spawnTimer = 0;

  function onScreen(a: number, d: number) {
    const x = center.x + d * Math.cos(a), y = center.y + d * Math.sin(a);
    return x > 20 && x < viewportWidth - 20 && y > 20 && y < viewportHeight - 20;
  }

  function spawn() {
    for (let attempt = 0; attempt < 40; attempt++) {
      const a = Math.random() * Math.PI * 2, inward = Math.random() < .5;
      const d = radius * (inward ? .45 + Math.random() * .35 : .18 + Math.random() * .2);
      if (!onScreen(a, d))
        continue;
      const x = d * Math.cos(a), y = d * Math.sin(a);
      if (ships.some(other => !other.dead && Math.hypot(pos(other).x - x, pos(other).y - y) < 90))
        continue;
      const k = pick(), { speed: [min, max], hp } = classes[k];
      const v = (inward ? -1 : 1) * (min + Math.random() * (max - min));
      ships.push({ k, a, d, v, hp, f: Math.random() < .5, lit: 0, age: 0, life: 20 + Math.random() * 25, dead: false, sink: 0 });
      return;
    }
  }

  function boom(x: number, y: number, big: boolean) {
    effects.push({ t: "boom", x, y, age: 0, dur: big ? 1.1 : .55, big });
  }

  function hit(target: Ship) {
    if (target.dead)
      return;
    const { x, y } = pos(target);
    target.lit = 1;
    if (Math.random() < .65) {
      boom(x, y, false);
      if (--target.hp <= 0) {
        target.dead = true;
        boom(x, y, true);
      }
    }
    else {
      effects.push({ t: "splash", x: x + (Math.random() - .5) * 16, y: y + (Math.random() - .5) * 16, age: 0, dur: .6 });
    }
  }

  function engage() {
    const live = ships.filter(b => !b.dead && onScreen(b.a, b.d));
    for (let i = live.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [live[i], live[j]] = [live[j], live[i]];
    }
    for (const s of live) {
      let best: Ship | null = null, nearest = radius * .75;
      const P = pos(s);
      for (const t of live) {
        if (t.f === s.f)
          continue;
        const Q = pos(t), d = Math.hypot(Q.x - P.x, Q.y - P.y);
        if (d < nearest) {
          nearest = d;
          best = t;
        }
      }
      if (!best)
        continue;
      const t = best, Q = pos(t), color = s.f ? '#6BFFA8' : '#FF6B6B';
      s.lit = Math.max(s.lit, .9);
      t.lit = Math.max(t.lit, .6);
      if (s.k === 'CV') {
        for (let i = 0; i < 3; i++)
          effects.push({ t: 'plane', x: P.x, y: P.y, home: s, target: t, stage: 0, age: -i * .3, color });
      }
      else if (s.k === 'SS' || (s.k === 'DD' && Math.random() < .5)) {
        const a0 = Math.atan2(Q.y - P.y, Q.x - P.x), n = s.k === 'SS' ? 2 : 3;
        for (let i = 0; i < n; i++) {
          const a = a0 + (i - (n - 1) / 2) * .07;
          effects.push({ t: 'torp', x: P.x, y: P.y, vx: Math.cos(a) * 42, vy: Math.sin(a) * 42, age: 0, side: s.f, color });
        }
      }
      else {
        const n = s.k === 'BB' ? 3 : s.k === 'CA' ? 2 : 1;
        for (let i = 0; i < n; i++)
          effects.push({ t: 'shell', x0: P.x, y0: P.y, tx: Q.x + (Math.random() - .5) * 14, ty: Q.y + (Math.random() - .5) * 14, target: t, age: -i * .18, dur: .7 + nearest / 700, color, trail: s.f ? '#9CFFC4' : '#FF9C9C', big: s.k === 'BB' });
      }
      return;
    }
  }

  function drawEffects(dt: number, cy: number) {
    for (let i = effects.length - 1; i >= 0; i--) {
      const f = effects[i];
      f.age += dt;
      if (f.age < 0)
        continue;
      let done = false;
      if (f.t === 'shell') {
        const p = Math.min(1, f.age / f.dur), x = f.x0 + (f.tx - f.x0) * p, y = f.y0 + (f.ty - f.y0) * p, px = f.x0 + (f.tx - f.x0) * Math.max(0, p - .08), py = f.y0 + (f.ty - f.y0) * Math.max(0, p - .08);
        cx.globalAlpha = .5;
        cx.strokeStyle = f.trail;
        cx.lineWidth = 1;
        cx.beginPath();
        cx.moveTo(center.x + px, cy + py);
        cx.lineTo(center.x + x, cy + y);
        cx.stroke();
        cx.globalAlpha = 1;
        cx.fillStyle = '#FFF6D8';
        const z = f.big ? 4 : 3;
        cx.fillRect(Math.round(center.x + x - z / 2), Math.round(cy + y - z / 2), z, z);
        if (p >= 1) {
          done = true;
          const Q = pos(f.target);
          if (!f.target.dead && Math.hypot(Q.x - f.tx, Q.y - f.ty) < 16)
            hit(f.target);
          else
            effects.push({ t: 'splash', x: f.tx, y: f.ty, age: 0, dur: .6 });
        }
      }
      else if (f.t === 'torp') {
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        const ang = Math.atan2(f.vy, f.vx);
        cx.globalAlpha = .3;
        cx.strokeStyle = f.color;
        cx.lineWidth = 1;
        cx.setLineDash([2, 3]);
        cx.beginPath();
        cx.moveTo(center.x + f.x - f.vx * .6, cy + f.y - f.vy * .6);
        cx.lineTo(center.x + f.x - Math.cos(ang) * 6, cy + f.y - Math.sin(ang) * 6);
        cx.stroke();
        cx.setLineDash([]);
        cx.save();
        cx.translate(center.x + f.x, cy + f.y);
        cx.rotate(ang);
        cx.globalAlpha = 1;
        cx.fillStyle = f.color;
        cx.shadowColor = f.color;
        cx.shadowBlur = 5;
        cx.beginPath();
        cx.moveTo(-5, -1.2);
        cx.lineTo(4, -1.2);
        cx.quadraticCurveTo(6, 0, 4, 1.2);
        cx.lineTo(-5, 1.2);
        cx.closePath();
        cx.fill();
        cx.shadowBlur = 0;
        cx.fillRect(-6.5, -2.4, 1.5, 4.8);
        cx.restore();
        for (const b of ships) {
          if (b.dead || b.f === f.side)
            continue;
          const Q = pos(b);
          if (Math.hypot(Q.x - f.x, Q.y - f.y) < 11) {
            hit(b);
            done = true;
            break;
          }
        }
        if (f.age > 8)
          done = true;
      }
      else if (f.t === 'plane') {
        const tgt = f.stage === 0 ? (f.target.dead ? null : pos(f.target)) : (f.home.dead ? null : pos(f.home));
        if (!tgt) {
          if (f.stage === 0)
            f.stage = 1;
          else {
            f.x += Math.cos(f.h || 0) * 110 * dt;
            f.y += Math.sin(f.h || 0) * 110 * dt;
            if (f.age > 9)
              done = true;
          }
        }
        else {
          const dx = tgt.x - f.x, dy = tgt.y - f.y, d = Math.hypot(dx, dy);
          f.h = Math.atan2(dy, dx);
          if (d > 0) {
            f.x += dx / d * 110 * dt;
            f.y += dy / d * 110 * dt;
          }
          if (d < 9) {
            if (f.stage === 0) {
              f.stage = 1;
              hit(f.target);
            }
            else
              done = true;
          }
        }
        cx.save();
        cx.translate(center.x + f.x, cy + f.y);
        cx.rotate(f.h || 0);
        cx.globalAlpha = 1;
        cx.fillStyle = f.color;
        cx.shadowColor = f.color;
        cx.shadowBlur = 6;
        cx.beginPath();
        cx.ellipse(0, 0, 5.5, 1.3, 0, 0, Math.PI * 2);
        cx.fill();
        cx.beginPath();
        cx.moveTo(1.8, 0);
        cx.lineTo(-.8, -6);
        cx.lineTo(-2.2, -6);
        cx.lineTo(-1, 0);
        cx.lineTo(-2.2, 6);
        cx.lineTo(-.8, 6);
        cx.closePath();
        cx.fill();
        cx.beginPath();
        cx.moveTo(-4, 0);
        cx.lineTo(-5.6, -2.6);
        cx.lineTo(-6.4, -2.6);
        cx.lineTo(-5.6, 0);
        cx.lineTo(-6.4, 2.6);
        cx.lineTo(-5.6, 2.6);
        cx.closePath();
        cx.fill();
        cx.shadowBlur = 0;
        cx.restore();
      }
      else if (f.t === 'boom') {
        const p = f.age / f.dur, r = (f.big ? 26 : 12) * p;
        cx.globalAlpha = 1 - p;
        cx.strokeStyle = '#FFB347';
        cx.lineWidth = 2;
        cx.beginPath();
        cx.arc(center.x + f.x, cy + f.y, r, 0, Math.PI * 2);
        cx.stroke();
        cx.fillStyle = p < .3 ? '#FFF3C4' : '#FF8A3D';
        for (let k = 0; k < (f.big ? 10 : 6); k++) {
          const a = k * 2.4 + f.x, rr = r * (.6 + .4 * ((k * 37) % 10) / 10);
          cx.fillRect(Math.round(center.x + f.x + Math.cos(a) * rr - 1.5), Math.round(cy + f.y + Math.sin(a) * rr - 1.5), 3, 3);
        }
        if (p >= 1)
          done = true;
      }
      else if (f.t === 'splash') {
        const p = f.age / f.dur;
        cx.globalAlpha = (1 - p) * .8;
        cx.strokeStyle = '#BFE6FF';
        cx.lineWidth = 1;
        cx.beginPath();
        cx.arc(center.x + f.x, cy + f.y, 3 + 8 * p, 0, Math.PI * 2);
        cx.stroke();
        if (p >= 1)
          done = true;
      }
      if (done)
        effects.splice(i, 1);
    }
    cx.globalAlpha = 1;
  }

  // Nested rounded boxes, each erasing a little, add up to DIM over the text and fade out around it.
  function dim(texts: Iterable<DOMRect>) {
    cx.save();
    cx.globalCompositeOperation = "destination-out";
    cx.fillStyle = "#000";
    cx.globalAlpha = 1 - DIM ** (1 / STEPS);
    for (const r of texts) {
      if (!r.width || !r.height || r.bottom < -FEATHER || r.top > viewportHeight + FEATHER) continue;
      for (let i = 0; i < STEPS; i++) {
        const grow = PAD + FEATHER * i / (STEPS - 1);
        cx.beginPath();
        cx.roundRect(r.left - grow, r.top - grow, r.width + grow * 2, r.height + grow * 2, grow);
        cx.fill();
      }
    }
    cx.restore();
  }

  return function render(width: number, height: number, x: number, cy: number, still: boolean, dt: number, texts: Iterable<DOMRect> = []) {
    // Compare with the last generation so gradual resizes also cross the threshold.
    const resized = viewportWidth !== width || Math.abs(height - spawnHeight) > 120;
    viewportWidth = width;
    viewportHeight = height;
    center.x = x;
    center.y = cy;
    radius = Math.hypot(Math.max(center.x, viewportWidth - center.x), Math.max(cy, viewportHeight - cy)) * .92;
    if (resized) {
      spawnHeight = height;
      base.canvas.dataset.respawns = String(++respawns);
      ships.length = effects.length = 0;
      for (let i = 0; i < 12; i++)
        spawn();
    }
    base.clearRect(0, 0, viewportWidth, viewportHeight);
    const g = base.createRadialGradient(center.x, cy, 0, center.x, cy, radius);
    g.addColorStop(0, '#0E2A44');
    g.addColorStop(1, '#0B1726');
    base.fillStyle = g;
    base.fillRect(0, 0, viewportWidth, viewportHeight);
    base.strokeStyle = '#3FB8FF';
    base.lineWidth = 1;
    for (let k = 1; k <= 6; k++) {
      base.globalAlpha = k % 2 ? .32 : .18;
      base.beginPath();
      base.arc(center.x, cy, radius * k / 6, 0, Math.PI * 2);
      base.stroke();
    }
    base.globalAlpha = .12;
    for (let k = 0; k < 12; k++) {
      const a = k * Math.PI / 6;
      base.beginPath();
      base.moveTo(center.x, cy);
      base.lineTo(center.x + radius * Math.cos(a), cy + radius * Math.sin(a));
      base.stroke();
    }
    base.globalAlpha = .3;
    for (let k = 0; k < 72; k++) {
      const a = k * Math.PI / 36, r1 = radius * .995, r0 = r1 - (k % 6 ? 6 : 14);
      base.beginPath();
      base.moveTo(center.x + r0 * Math.cos(a), cy + r0 * Math.sin(a));
      base.lineTo(center.x + r1 * Math.cos(a), cy + r1 * Math.sin(a));
      base.stroke();
    }
    base.globalAlpha = 1;
    if (cx.canvas.width !== base.canvas.width || cx.canvas.height !== base.canvas.height) {
      cx.canvas.width = base.canvas.width;
      cx.canvas.height = base.canvas.height;
    }
    cx.setTransform(base.getTransform());
    cx.clearRect(0, 0, viewportWidth, viewportHeight);
    if (!still) {
      sweep = (sweep + SPEED * dt) % (Math.PI * 2);
      // trail behind the sweep line
      cx.save();
      cx.translate(center.x, cy);
      cx.rotate(sweep);
      for (let i = 0; i < 40; i++) {
        cx.globalAlpha = .24 * (1 - i / 40);
        cx.fillStyle = '#3FB8FF';
        cx.beginPath();
        cx.moveTo(0, 0);
        cx.arc(0, 0, radius, -(i + 1) * 0.02, -i * 0.02);
        cx.closePath();
        cx.fill();
      }
      cx.globalAlpha = .85;
      cx.strokeStyle = '#7FD3FF';
      cx.lineWidth = 2;
      cx.beginPath();
      cx.moveTo(0, 0);
      cx.lineTo(radius, 0);
      cx.stroke();
      cx.restore();
      spawnTimer += dt;
      if (spawnTimer > 1.6) {
        spawnTimer = 0;
        if (ships.length < 18)
          spawn();
      }
      for (let p = 0; p < ships.length; p++)
        for (let q = p + 1; q < ships.length; q++) {
          const A = ships[p], B = ships[q];
          if (A.dead || B.dead)
            continue;
          const ax = A.d * Math.cos(A.a), ay = A.d * Math.sin(A.a), bx = B.d * Math.cos(B.a), by = B.d * Math.sin(B.a), dd = Math.hypot(ax - bx, ay - by);
          if (dd < 60 && dd > 0.01) {
            const push = (60 - dd) * 0.8 * dt, ux = (ax - bx) / dd, uy = (ay - by) / dd;
            const mv = (o: Ship, sx: number, sy: number) => { const x = o.d * Math.cos(o.a) + sx, y = o.d * Math.sin(o.a) + sy; o.d = Math.hypot(x, y); o.a = Math.atan2(y, x); };
            mv(A, ux * push, uy * push);
            mv(B, -ux * push, -uy * push);
          }
        }
      elapsed += dt;
      if (elapsed > interval && effects.filter(f => f.t === 'shell' || f.t === 'torp').length < 2) {
        elapsed = 0;
        interval = 4 + Math.random() * 3;
        engage();
      }
    }
    for (let i = ships.length - 1; i >= 0; i--) {
      const b = ships[i];
      if (b.dead) {
        b.sink += still ? 0 : dt;
        if (b.sink > 3) {
          ships.splice(i, 1);
          continue;
        }
        const P = pos(b), bl = Math.floor(b.sink * 7) % 2 ? 1 : .35;
        cx.globalAlpha = (1 - b.sink / 3) * bl;
        cx.fillStyle = b.f ? '#6BFFA8' : '#FF6B6B';
        glyph(cx, b.k, center.x + P.x, cy + P.y + b.sink * 2, b.a + (b.v < 0 ? Math.PI : 0) + b.sink * .25, 1);
        cx.globalAlpha = (1 - b.sink / 3) * .9;
        cx.font = '600 10px ui-monospace,Menlo,monospace';
        cx.fillText(site.radar.sunk, Math.round(center.x + P.x + 22), Math.round(cy + P.y - 10));
        continue;
      }
      if (!still) {
        b.d += b.v * dt;
        b.age += dt;
        b.lit = Math.max(0, b.lit - dt / 5);
        const diff = ((sweep - b.a) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
        if (diff < SPEED * dt * 1.5)
          b.lit = 1;
        if (b.d < radius * .12 || b.d > radius * .98 || b.age > b.life) {
          b.dead = true;
          ships.splice(i, 1);
          continue;
        }
      }
      if (!still && b.lit <= 0.02)
        continue;
      const x = center.x + b.d * Math.cos(b.a), y = cy + b.d * Math.sin(b.a), color = b.f ? '#6BFFA8' : '#FF6B6B';
      const sub = b.k === 'SS', al = still ? 1 : sub ? b.lit * .6 : b.lit;
      const vx = Math.sign(b.v) * Math.cos(b.a);
      cx.globalAlpha = al;
      cx.fillStyle = color;
      cx.shadowColor = color;
      cx.shadowBlur = 14 * al;
      glyph(cx, b.k, x, y, b.a + (b.v < 0 ? Math.PI : 0), 1);
      cx.shadowBlur = 0;
      cx.globalAlpha = al * .85;
      cx.font = '600 10px ui-monospace,Menlo,monospace';
      cx.fillText(b.k, Math.round(x + 22), Math.round(y - 10));
      cx.globalAlpha = al * .35;
      for (let q = 1; q <= 3; q++) {
        const tx = x - vx * (14 + q * 6), ty = y - Math.sign(b.v) * Math.sin(b.a) * (14 + q * 6);
        cx.fillRect(Math.round(tx - 1), Math.round(ty - 1), 2, 2);
      }
    }
    if (!still)
      drawEffects(dt, cy);
    cx.globalAlpha = 1;
    dim(texts);
    base.save();
    base.setTransform(1, 0, 0, 1, 0, 0);
    base.drawImage(cx.canvas, 0, 0);
    base.restore();
  };
}
