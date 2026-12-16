export const ENGINE_MARKER = 'naval-engine-v1'
export const DT = 1 / 60, WORLD_W = 1600, WORLD_H = 900, MATCH_SECONDS = 240
export const TEAM_SIZE = 4, TEAM_BUDGET = 12, CLOSE_RANGE = 130
export const SWEEP_PERIOD = 3, FADE_SECONDS = 2.5, FIRE_REVEAL_SECONDS = 3
export const GEARS = [-0.25, 0, 0.5, 1] as const
export const SINK_POINTS = { DD: 100, CA: 150, SS: 150, CV: 200, BB: 250 } as const
export const DIFFICULTY = {
  recruit: { reaction: 0.8, holdSeconds: 5, reloadMul: 1.4, spreadMul: 2, retreats: false, focusFire: false },
  officer: { reaction: 0.4, holdSeconds: 2.5, reloadMul: 1, spreadMul: 1, retreats: true, focusFire: false },
  veteran: { reaction: 0.15, holdSeconds: 1.2, reloadMul: 1, spreadMul: 0.6, retreats: true, focusFire: false },
} as const

const HP_SCALE = 0.55
const scaledHp = (hp: number) => Math.max(1, Math.round(hp * HP_SCALE))

export const SHIP_SPECS = {
  DD: { points: 2, maxHp: scaledHp(90), maxSpeed: 90, accel: 60, turnRate: 1.6, radius: 11,
    gun: { fan: 0, shells: 1, reload: 1.2, range: 420, damage: 6, shellSpeed: 420, spread: 0.035 },
    special: 'torpedo', detectRange: 380 },
  CA: { points: 3, maxHp: scaledHp(150), maxSpeed: 71, accel: 45, turnRate: 1.1, radius: 13,
    gun: { fan: 0, shells: 2, reload: 1.6, range: 520, damage: 7, shellSpeed: 450, spread: 0.03 },
    special: 'radar', detectRange: 480 },
  BB: { points: 4, maxHp: scaledHp(240), maxSpeed: 53, accel: 30, turnRate: 0.7, radius: 15,
    gun: { fan: 8, shells: 5, reload: 3, range: 650, damage: 8, shellSpeed: 480, spread: 0.025 },
    special: null, detectRange: 560 },
  CV: { points: 4, maxHp: scaledHp(120), maxSpeed: 49, accel: 30, turnRate: 0.7, radius: 15,
    gun: null, special: 'planes', detectRange: 520 },
  SS: { points: 3, maxHp: scaledHp(60), maxSpeed: 45, accel: 30, turnRate: 1, radius: 10,
    gun: null, special: 'subTorpedo', detectRange: 0 },
} as const

function deepFreeze(value: object) {
  for (const child of Object.values(value)) {
    if (child && typeof child === 'object') deepFreeze(child)
  }
  Object.freeze(value)
}
deepFreeze(SHIP_SPECS)
deepFreeze(DIFFICULTY)
deepFreeze(GEARS)
deepFreeze(SINK_POINTS)

export type ShipClass = keyof typeof SHIP_SPECS
export type PlayerClass = 'DD' | 'CA' | 'BB'
export type Difficulty = keyof typeof DIFFICULTY
export type Team = 'green' | 'red'
type Winner = Team | 'draw'
type Reason = 'elimination' | 'timeout' | 'forced'
type Point = { x: number, y: number }
type Island = { points: Point[] }
type Axis = -1 | 0 | 1
export type PlayerInput = {
  gear: Axis, rudder: Axis, fireAt: Point | null, fireForward: boolean, special: boolean, specialAt?: Point | null
}
export type GameEvent =
  | { type: 'hit' | 'sunk', sourceId: number, targetId: number, damage: number }
  | { type: 'fire' | 'planes' | 'torpedo' | 'radar', sourceId: number }
  | { type: 'bomb', sourceId: number, x: number, y: number }
  | { type: 'end', winner: Winner, reason: Reason }
export type Ship = Point & {
  id: number, cls: ShipClass, team: Team, isPlayer: boolean, heading: number,
  speed: number, gear: number, hp: number, alive: boolean, reload: number,
  specialCd: number, revealedUntil: number, radarUntil: number,
  seenTick: number, lastSeen: Point | null, targetId: number, readyTick: number,
  holdUntil: number, holdReadyAt: number, holdRng: number,
  probeUntil: number, patrolDir: -1 | 1,
  decision: PlayerInput, decisionTick: number
}
type Projectile = Point & {
  sourceId: number, heading: number, speed: number, remaining: number, damage: number
}
type Plane = Point & { sourceId: number, destination: Point, returning: boolean }
export type MatchState = {
  tick: number, timeLeft: number, rng: number, difficulty: Difficulty,
  ships: Ship[], islands: Island[], shells: Projectile[], torpedoes: Projectile[], planes: Plane[],
  events: GameEvent[], result: { winner: Winner, reason: Reason } | null,
  stats: { playerDamage: number, playerSinks: ShipClass[], shotsFired: number, shotsHit: number }
}

const TAU = 2 * Math.PI
const sweepTicks = Math.round(SWEEP_PERIOD / DT)
const decisionTicks = 15
export const SPECIAL_COOLDOWN = Object.freeze({ torpedo: 8, radar: 20, planes: 8, subTorpedo: 10 } as const)
export const RADAR = Object.freeze({ range: 750, duration: 9, cooldown: SPECIAL_COOLDOWN.radar, pulseEvery: 3 } as const)
export const DD_TORPEDO = Object.freeze({ count: 3, speed: 160, range: 450, spacingDegrees: 8 } as const)
const ddTorpedo = { ...DD_TORPEDO, cooldown: SPECIAL_COOLDOWN.torpedo } as const
const subTorpedo = { count: 2, speed: 140, range: 400, cooldown: SPECIAL_COOLDOWN.subTorpedo } as const
const torpedoDamage = 15
const flightSpec = { count: 3, speed: 240, cooldown: SPECIAL_COOLDOWN.planes } as const
const bomb = { scatter: 30, radius: 30, damage: 8 } as const
const airDefense = { range: 110, chance: 0.35 } as const

const idle: PlayerInput = { gear: 0, rudder: 0, fireAt: null, fireForward: false, special: false }
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(x, hi))
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
const bearing = (a: Point, b: Point) => Math.atan2(b.y - a.y, b.x - a.x)
const wrap = (a: number) => a - TAU * Math.floor((a + Math.PI) / TAU)

// Store only the counter in snapshots so replay state is structured-cloneable.
function random(s: { rng: number }) {
  s.rng = (s.rng + 0x6d2b79f5) | 0
  return mix(s.rng)
}

function mix(t: number) {
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32
}

export function createRng(seed: number) {
  const counter = { rng: seed | 0 }
  return { next: () => random(counter) }
}
type Rng = ReturnType<typeof createRng>

const classes = Object.keys(SHIP_SPECS) as ShipClass[]
const lineups: ShipClass[][] = []
function enumerate(prefix: ShipClass[], start: number, budget: number) {
  if (prefix.length === TEAM_SIZE) {
    if (!budget) lineups.push(prefix)
    return
  }
  for (let i = start; i < classes.length; i++) {
    const cls = classes[i]
    enumerate([...prefix, cls], cls === 'CV' || cls === 'SS' ? i + 1 : i, budget - SHIP_SPECS[cls].points)
  }
}
enumerate([], 0, TEAM_BUDGET)

export function validTeammates(playerClass: PlayerClass): ShipClass[][] {
  return lineups.filter(row => row.includes(playerClass)).map(row => {
    const player = row.indexOf(playerClass)
    return row.filter((_, i) => i !== player)
  })
}

export function generateLineup(rng: Rng, team: Team, playerClass: PlayerClass | null) {
  const fixed = team === 'green' ? playerClass : null
  const pool = fixed ? lineups.filter(row => row.includes(fixed)) : lineups
  const row = [...pool[Math.floor(rng.next() * pool.length)]]
  if (fixed) row.splice(row.indexOf(fixed), 1)
  for (let i = row.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1))
    const swap = row[i]
    row[i] = row[j]
    row[j] = swap
  }
  return fixed ? [fixed, ...row] : row
}

export function generateIslands(rng: Rng): Island[] {
  const circles: (Point & { r: number })[] = []
  const count = 3 + Math.floor(rng.next() * 3)
  // Keep a navigable channel at both horizontal edges. Restart a crowded layout.
  let attempts = 0
  while (circles.length < count) {
    if (++attempts > 100) {
      circles.length = 0
      attempts = 0
    }
    const r = 45 + rng.next() * 65
    const c = { r, x: 320 + r + rng.next() * (960 - 2*r), y: 100 + r + rng.next() * (700 - 2*r) }
    if (circles.every(p => distance(c, p) >= p.r + r + 80)) circles.push(c)
  }
  return circles.map(c => {
    const n = 5 + Math.floor(rng.next() * 4)
    const start = rng.next() * TAU
    return { points: Array.from({ length: n }, (_, i) => {
      const a = start + TAU * (i + rng.next() * 0.4) / n
      return { x: c.x + c.r * Math.cos(a), y: c.y + c.r * Math.sin(a) }
    }) }
  })
}

function checkDifficulty(difficulty: Difficulty) {
  if (difficulty !== 'recruit' && difficulty !== 'officer' && difficulty !== 'veteran')
    throw new RangeError('difficulty')
}

export function createMatch(opts: {
  seed: number, playerClass: PlayerClass | null, difficulty: Difficulty, teammates?: ShipClass[] | null
}): MatchState {
  const { seed, playerClass, difficulty, teammates } = opts
  if (playerClass !== null && !['DD', 'CA', 'BB'].includes(playerClass)) throw new RangeError('playerClass')
  checkDifficulty(difficulty)
  const counter = { rng: seed | 0 }
  const rng = { next: () => random(counter) }
  const ships: Ship[] = []
  // Keep the same random stream for red, spawns and islands with a custom roster.
  const green = generateLineup(rng, 'green', playerClass)
  if (teammates != null) {
    if (!playerClass || !Array.isArray(teammates) || teammates.length !== TEAM_SIZE - 1)
      throw new RangeError('teammates')
    const sorted = [...teammates].sort((a, b) => classes.indexOf(a) - classes.indexOf(b))
    if (!validTeammates(playerClass).some(row => row.every((cls, i) => cls === sorted[i])))
      throw new RangeError('teammates')
    green.splice(1, TEAM_SIZE - 1, ...teammates)
  }
  const teams = { green, red: generateLineup(rng, 'red', null) }
  for (const team of ['green', 'red'] as const) {
    const row = teams[team]
    row.forEach((cls, i) => {
      const green = team === 'green'
      const key = seed ^ Math.imul(ships.length + 1, 0x9e3779b9)
      const probe = mix(key ^ 0x243f6a88)
      const y = 150 + i * 200
      ships.push({
        holdUntil: 0, holdReadyAt: 0, holdRng: key ^ 0xb7e15162,
        probeUntil: cls === 'DD' ? 8 + 4*probe : 12 + 8*probe, patrolDir: y < 450 ? -1 : 1,
        id: ships.length, team, cls, isPlayer: green && !i && playerClass !== null,
        x: (green ? 80 : 1360) + 160 * rng.next(), y,
        heading: green ? 0 : Math.PI, gear: 2, speed: 0, alive: true, hp: SHIP_SPECS[cls].maxHp,
        reload: 0, specialCd: 0, revealedUntil: 0, radarUntil: 0, seenTick: -1, lastSeen: null,
        targetId: -1, readyTick: 0, decision: { ...idle }, decisionTick: -decisionTicks,
      })
    })
  }
  return {
    tick: 0, timeLeft: MATCH_SECONDS, difficulty, ships, islands: generateIslands(rng), rng: counter.rng,
    shells: [], torpedoes: [], planes: [], result: null, events: [],
    stats: { playerDamage: 0, playerSinks: [], shotsFired: 0, shotsHit: 0 },
  }
}

// Clip a segment to each clockwise polygon. Return the first entry fraction.
function landfall(s: MatchState, p: Point, dx: number, dy: number) {
  let first = Infinity
  for (const { points } of s.islands) {
    let enter = 0, exit = 1
    let a = points[points.length - 1]
    for (const b of points) {
      const x = b.x - a.x, y = b.y - a.y
      const side = x * (p.y - a.y) - y * (p.x - a.x)
      const slope = x * dy - y * dx
      if (slope > 0) enter = Math.max(enter, -side / slope)
      else if (slope < 0) exit = Math.min(exit, -side / slope)
      else if (side < 0) exit = -1
      if (enter > exit) break
      a = b
    }
    if (enter <= exit) first = Math.min(first, enter)
  }
  return first
}

function constrain(s: MatchState, p: Ship) {
  const r = SHIP_SPECS[p.cls].radius
  p.x = clamp(p.x, r, WORLD_W - r)
  p.y = clamp(p.y, r, WORLD_H - r)
  for (const { points } of s.islands) {
    let best = -Infinity, nx = 0, ny = 0
    let a = points[points.length - 1]
    for (const b of points) {
      const x = b.y - a.y, y = a.x - b.x
      const dot = (p.x - a.x) * x + (p.y - a.y) * y
      const len2 = x*x + y*y
      if (dot > 0 && dot*dot >= r*r*len2) {
        best = r
        break
      }
      const len = Math.sqrt(len2)
      if (dot / len > best) {
        best = dot / len
        nx = x / len
        ny = y / len
      }
      a = b
    }
    if (best < r) {
      p.x += nx * (r - best)
      p.y += ny * (r - best)
    }
  }
}

function separate(s: MatchState) {
  for (let pass = 0; pass < 16; pass++) {
    let changed = false
    for (const a of s.ships) {
      if (!a.alive) continue
      for (let j = a.id + 1; j < s.ships.length; j++) {
        const b = s.ships[j]
        if (!b.alive) continue
        const r = SHIP_SPECS[a.cls].radius + SHIP_SPECS[b.cls].radius
        const x = b.x - a.x, y = b.y - a.y
        if (x*x + y*y >= (r - 0.01)**2) continue
        const d = Math.hypot(x, y)
        const shift = (r - d) / 2
        const dx = d ? shift * x / d : shift, dy = d ? shift * y / d : 0
        a.x -= dx
        a.y -= dy
        b.x += dx
        b.y += dy
        constrain(s, a)
        constrain(s, b)
        changed = true
      }
    }
    if (!changed) break
  }
}

// Each ship has exactly one opposing team, so it needs only one sight history.
function opacity(s: MatchState, p: Ship) {
  return p.seenTick < 0 ? 0 : Math.max(0, 1 - (s.tick - p.seenTick) * DT / FADE_SECONDS)
}

export function visibility(s: MatchState, team: Team) {
  const map = new Map<number, number>()
  for (const p of s.ships) if (p.alive) map.set(p.id, p.team === team ? 1 : opacity(s, p))
  return map
}

function observe(s: MatchState, p: Ship) {
  // Ignore rounding differences between start * DT + duration and end * DT.
  const expiryCutoff = s.tick * DT + 1e-9
  let visible = p.revealedUntil > expiryCutoff
  let swept: boolean | undefined
  const range = SHIP_SPECS[p.cls].detectRange
  for (const q of s.ships) {
    if (visible) break
    if (!q.alive || q.team === p.team) continue
    if (swept === undefined) {
      const phase = (bearing(q, p) / TAU + 1) % 1
      swept = Math.floor(phase * sweepTicks) === (s.tick - 1) % sweepTicks
    }
    const dx = p.x - q.x, dy = p.y - q.y
    const d2 = dx*dx + dy*dy
    visible = d2 <= CLOSE_RANGE**2 || (q.radarUntil > expiryCutoff && d2 <= RADAR.range**2)
      || (swept && range > 0 && d2 <= range**2 && landfall(s, q, dx, dy) > 1)
  }
  if (visible) p.seenTick = s.tick
  if (opacity(s, p) > 0) {
    const mark = p.lastSeen ??= { x: p.x, y: p.y }
    mark.x = p.x
    mark.y = p.y
  }
}

function lead(p: Ship, q: Ship, speed: number): Point {
  const vx = Math.cos(q.heading) * q.speed, vy = Math.sin(q.heading) * q.speed
  const x = q.x - p.x, y = q.y - p.y
  const a = speed*speed - q.speed*q.speed, b = x*vx + y*vy
  const c = x*x + y*y
  const t = c / (Math.sqrt(b*b + a*c) - b)
  if (!(t > 0 && Number.isFinite(t))) return { x: q.x, y: q.y }
  return { x: q.x + vx*t, y: q.y + vy*t }
}

export function autoTarget(s: MatchState, shooterId: number) {
  const p = s.ships[shooterId]
  if (!p?.alive) return -1
  const gun = SHIP_SPECS[p.cls].gun
  if (!gun) return -1
  let best = -1, nearest = Infinity, angle = Infinity
  for (const q of s.ships) {
    if (!q.alive || q.team === p.team || !opacity(s, q)) continue
    const d = distance(p, q)
    const diff = Math.abs(wrap(bearing(p, q) - p.heading))
    if (d > gun.range || diff > Math.PI/2) continue
    if (d < nearest || (d === nearest && (diff < angle || (diff === angle && q.id < best)))) {
      best = q.id
      nearest = d
      angle = diff
    }
  }
  return best
}

export function aimPoint(s: MatchState, shooterId: number, targetId: number, speed?: number) {
  const p = s.ships[shooterId], q = s.ships[targetId]
  if (!p?.alive || !q?.alive || (p.team !== q.team && !opacity(s, q))) return null
  const velocity = speed ?? SHIP_SPECS[p.cls].gun?.shellSpeed
  return velocity && velocity > 0 && Number.isFinite(velocity) ? lead(p, q, velocity) : null
}

function targetFor(s: MatchState, p: Ship) {
  let nearest: Ship | undefined
  for (const q of s.ships) {
    if (!q.alive || q.team === p.team || !opacity(s, q)) continue
    if (!nearest || distance(p, q) < distance(p, nearest)) nearest = q
  }
  return nearest
}

function formation(s: MatchState, p: Ship) {
  const player = s.ships[0]
  let x = 0, y = 0, count = 0, closer = 0
  for (const a of s.ships) {
    if (!a.alive || a.team !== p.team || a === p) continue
    x += a.x
    y += a.y
    count++
    if (player.isPlayer && p.team === player.team && !a.isPlayer && distance(a, player) < distance(p, player)) closer++
  }
  const center = count ? { x: x/count, y: y/count } : p
  return { center, count, x, y, closer }
}

function retreating(p: Ship, center: Point, enabled: boolean) {
  return enabled && p.hp < SHIP_SPECS[p.cls].maxHp * 0.3 && distance(center, p) > 150
}

function course(s: MatchState, p: Ship, target: Ship | undefined, group: ReturnType<typeof formation>) {
  const { count, x, y, closer } = group
  const dir = p.team === 'green' ? 1 : -1
  const spec = SHIP_SPECS[p.cls]
  const player = s.ships[0]
  if (p.cls === 'CV' && !count) {
    const home = { x: WORLD_W/2 - dir*640, y: WORLD_H/2 }
    const back = bearing(p, home)
    const speed = Math.max(0, p.speed)
    // Allow for one decision interval and braking from the current speed.
    const stop = speed * (decisionTicks*DT + speed/(2*spec.accel))
    if (target) {
      const gap = distance(p, target) - 400
      const toward = bearing(p, target)
      if (gap < 0) return toward + Math.PI
      if (gap <= stop + spec.maxSpeed*decisionTicks*DT && Math.cos(back - toward) > 0) return null
    }
    return distance(p, home) <= stop + spec.radius ? null : back
  }
  if (p.cls === 'CV') {
    return bearing(p, { x: (x+p.x)/(count+1) - dir*200, y: (y+p.y)/(count+1) })
  }
  if (target) {
    const angle = bearing(p, target)
    if (!spec.gun) return angle
    const desired = spec.gun.range * (p.cls === 'DD' ? 0.5 : p.cls === 'CA' ? 0.7 : 0.85)
    const offset = clamp((distance(p, target) - desired) / 120, -1, 1)
    const side = wrap(p.heading - angle) >= 0 ? 1 : -1
    return angle + side * Math.acos(offset)
  }
  if (player.isPlayer && player.alive && p.team === player.team && closer < 2 && distance(p, player) > 350)
    return bearing(p, player)
  return bearing(p, { x: 800 + dir*640, y: 450 })
}

function probeLimit(s: MatchState, p: Ship, retreat: boolean) {
  if (retreat || p.cls === 'CV') return null
  if (s.tick * DT >= p.probeUntil) return null
  const dir = p.team === 'green' ? 1 : -1
  const gap = dir * ((dir === 1 ? 640 : 960) - p.x)
  return gap < -30 ? null : { dir, gap }
}

function probeCourse(p: Ship, angle: number, { dir, gap }: { dir: number, gap: number }) {
  const spec = SHIP_SPECS[p.cls]
  const v = Math.max(0, p.speed)
  const ahead = v*v/(2*spec.accel) + v/spec.turnRate + v*decisionTicks*DT
  if (gap >= 15 && dir*Math.cos(angle)*ahead <= gap) return null
  if (p.y <= 150) p.patrolDir = 1
  if (p.y >= 750) p.patrolDir = -1
  const bias = gap < 15 ? dir * 20*Math.PI/180 : 0
  return p.patrolDir * (Math.PI/2 + bias)
}

function steer(s: MatchState, p: Ship, angle: number, patrol: boolean, probeDir: number | undefined) {
  let nearest = Infinity
  const desired = angle
  for (const { points } of s.islands) {
    let x = 0, y = 0
    for (const v of points) { x += v.x; y += v.y }
    x /= points.length
    y /= points.length
    let radius = 0
    for (const v of points) radius = Math.max(radius, Math.hypot(v.x-x, v.y-y))
    const d = Math.hypot(x-p.x, y-p.y)
    const gap = d - radius
    if (gap > 120 || gap >= nearest) continue
    const toward = Math.atan2(y-p.y, x-p.x)
    const offset = wrap(desired - toward)
    const current = wrap(p.heading - toward)
    const limit = Math.acos(clamp((gap - 65) / 100, -0.85, 0.85))
    if (Math.abs(offset) >= limit && Math.abs(current) >= limit) continue
    const side = Math.abs(current) > 0.2 ? current : offset
    if (probeDir !== undefined) {
      const left = toward - limit, right = toward + limit
      angle = probeDir * Math.cos(left) < probeDir * Math.cos(right) ? left : right
    } else {
      angle = toward + Math.sign(side || 1) * limit
    }
    nearest = gap
  }
  if (nearest === Infinity) {
    const x = clamp(p.x + 120*Math.cos(angle), 65, WORLD_W - 65)
    const y = clamp(p.y + 120*Math.sin(angle), 65, WORLD_H - 65)
    angle = Math.atan2(y - p.y, x - p.x)
  }
  let delta = wrap(angle - p.heading)
  if (patrol && nearest === Infinity) {
    // Unwrap around the enemy-facing direction so a reversal turns through home.
    const forward = p.team === 'green' ? 0 : Math.PI
    const h = p.heading
    const heading = ((h % TAU) + TAU) % TAU
    const start = (heading - forward + TAU) % TAU
    if (start !== 0) delta = (angle - forward + TAU) % TAU - start
  }
  const deadband = SHIP_SPECS[p.cls].turnRate * 0.125
  const rudder: Axis = Math.abs(delta) <= deadband ? 0 : delta > 0 ? 1 : -1
  const gear = Math.abs(delta) > 1.2 ? 1 : nearest < 100 ? 2 : 3
  return { rudder, gear }
}

export function aiInput(s: MatchState, shipId: number, difficulty: Difficulty): PlayerInput {
  if (!Number.isInteger(shipId) || shipId < 0 || shipId >= 2 * TEAM_SIZE) throw new RangeError('shipId')
  checkDifficulty(difficulty)
  if (s.result || !s.ships[shipId].alive) return { ...idle }

  // Observation updates sight history in place. Keep the preview local to this query.
  const preview = { ...s, ships: s.ships.map(p => ({ ...p, lastSeen: p.lastSeen && { ...p.lastSeen } })) }
  beginFrame(preview)
  const input = decide(preview, preview.ships[shipId], difficulty)
  return { ...input, fireAt: input.fireAt && { ...input.fireAt } }
}

function unsafeToHold(s: MatchState, p: Ship, count: number, retreats: boolean) {
  const spec = SHIP_SPECS[p.cls]
  if (retreats && p.hp < spec.maxHp * 0.3 && retreating(p, formation(s, p).center, retreats)) return true
  const ahead = 60 + spec.radius
  if (landfall(s, p, ahead*Math.cos(p.heading), ahead*Math.sin(p.heading)) <= 1) return true
  for (let i = 0; i < count; i++) {
    const t = s.torpedoes[i]
    if (s.ships[t.sourceId].team === p.team) continue
    const dx = p.x-t.x, dy = p.y-t.y
    const x = Math.cos(t.heading), y = Math.sin(t.heading)
    const along = clamp(dx*x + dy*y, 0, Math.min(t.remaining, 3*t.speed))
    if (Math.hypot(dx - along*x, dy - along*y) <= spec.radius + 20) return true
  }
  return false
}

function decide(s: MatchState, p: Ship, difficulty: Difficulty, count = s.torpedoes.length): PlayerInput {
  const fresh = s.tick - p.decisionTick >= decisionTicks
  if (fresh) {
    const { input, id, readyTick } = planDecision(s, p, difficulty)
    p.decisionTick = s.tick
    p.targetId = id
    p.readyTick = readyTick
    p.decision = input
  }
  // Hold the intent between decisions, but shift only once and respect this frame's timers.
  const intent = p.decision
  const now = s.tick * DT
  if (now < p.holdUntil && unsafeToHold(s, p, count, DIFFICULTY[difficulty].retreats)) p.holdUntil = now
  const holding = now < p.holdUntil
  return {
    gear: holding ? Math.sign(1 - p.gear) as Axis : fresh ? intent.gear : 0,
    rudder: holding ? 0 : intent.rudder,
    fireAt: p.reload ? null : intent.fireAt,
    fireForward: !p.reload && intent.fireForward,
    special: !p.specialCd && intent.special,
  }
}

function planDecision(s: MatchState, p: Ship, difficulty: Difficulty) {
  const policy = DIFFICULTY[difficulty]
  const target = targetFor(s, p)
  const id = target?.id ?? -1
  const readyTick = id === p.targetId ? p.readyTick : s.tick + Math.round(policy.reaction / DT)
  const group = formation(s, p)
  const retreat = retreating(p, group.center, policy.retreats)
  const angle = retreat ? bearing(p, group.center) : course(s, p, target, group)
  const probe = probeLimit(s, p, retreat)
  const patrol = probe && angle !== null ? probeCourse(p, angle, probe) : null
  const move = angle === null ? { gear: 1, rudder: 0 as Axis } : steer(s, p, patrol ?? angle, patrol !== null, probe?.dir)
  const input: PlayerInput = { ...idle, gear: Math.sign(move.gear - p.gear) as Axis, rudder: move.rudder }
  const gun = SHIP_SPECS[p.cls].gun
  if (target && s.tick >= readyTick) {
    const d = distance(p, target)
    if (gun && d <= gun.range) input.fireAt = lead(p, target, gun.shellSpeed)
    if (p.cls === 'DD') input.special = d <= ddTorpedo.range && Math.abs(wrap(bearing(p, lead(p, target, ddTorpedo.speed)) - p.heading)) < 0.22
    if (p.cls === 'SS') input.special = d <= subTorpedo.range
    if (p.cls === 'CA') input.special = d <= RADAR.range
  }
  if (p.cls === 'CV') input.special = s.tick >= readyTick && s.ships.some(a => a.team !== p.team && a.alive && a.lastSeen)
  return { input, id, readyTick }
}

function launch(s: MatchState, p: Ship, input: PlayerInput, difficulty: Difficulty) {
  const gun = SHIP_SPECS[p.cls].gun
  const now = s.tick * DT
  if (gun && !p.reload && (input.fireAt || input.fireForward)) {
    const aim = input.fireAt ?? aimPoint(s, p.id, autoTarget(s, p.id))
    const direction = aim ? bearing(p, aim) : p.heading
    const sigma = gun.spread * (p.isPlayer ? 1 : DIFFICULTY[difficulty].spreadMul)
    for (let i = 0; i < gun.shells; i++) {
      const noise = Math.sqrt(-2 * Math.log(1 - random(s))) * Math.cos(TAU * random(s))
      s.shells.push({ x: p.x, y: p.y, sourceId: p.id, heading: direction + (i - (gun.shells-1)/2)*gun.fan*Math.PI/720 + sigma*noise,
        speed: gun.shellSpeed, remaining: gun.range, damage: gun.damage })
    }
    if (p.isPlayer) s.stats.shotsFired += gun.shells
    const policy = DIFFICULTY[difficulty]
    p.reload = gun.reload * (p.isPlayer ? 1 : policy.reloadMul)
    if (!p.isPlayer && now >= p.holdReadyAt && now >= p.holdUntil) {
      p.holdRng = (p.holdRng + 0x6d2b79f5) | 0
      p.holdUntil = now + policy.holdSeconds * (0.7 + 0.6 * mix(p.holdRng))
      p.holdReadyAt = p.holdUntil + policy.holdSeconds
    }
    p.revealedUntil = now + FIRE_REVEAL_SECONDS
    s.events.push({ type: 'fire', sourceId: p.id })
  }
  if (!input.special || p.specialCd || p.cls === 'BB') return
  if (p.cls === 'CA') {
    p.specialCd = RADAR.cooldown
    p.radarUntil = now + RADAR.duration
    s.events.push({ type: 'radar', sourceId: p.id })
    return
  }
  if (p.cls === 'CV') {
    let mark: Point | null = null
    for (const q of s.ships) {
      if (q.alive && q.team !== p.team && q.lastSeen && (!mark || distance(p,q.lastSeen) < distance(p,mark)))
        mark = q.lastSeen
    }
    if (!mark) return
    for (let i = 0; i < flightSpec.count; i++) {
      s.planes.push({ x: p.x, y: p.y, destination: { ...mark }, sourceId: p.id, returning: false })
    }
    p.specialCd = flightSpec.cooldown
    s.events.push({ type: 'planes', sourceId: p.id })
  } else {
    const sub = p.cls === 'SS'
    const q = s.ships[p.targetId]
    if (sub && (!q?.alive || !opacity(s, q))) return
    const spec = sub ? subTorpedo : ddTorpedo
    const heading = sub ? bearing(p, lead(p, q, spec.speed))
      : p.isPlayer && input.specialAt && distance(p, input.specialAt) >= 1
        ? bearing(p, input.specialAt) : p.heading
    for (let i = 0; i < spec.count; i++) {
      s.torpedoes.push({ x: p.x, y: p.y, sourceId: p.id,
        heading: heading + (i - (spec.count - 1)/2)*DD_TORPEDO.spacingDegrees*Math.PI/180,
        speed: spec.speed, remaining: spec.range, damage: torpedoDamage })
    }
    p.specialCd = spec.cooldown
    s.events.push({ type: 'torpedo', sourceId: p.id })
  }
  p.revealedUntil = now + FIRE_REVEAL_SECONDS
}

function hit(s: MatchState, source: Ship, target: Ship, amount: number, shell: boolean) {
  const damage = Math.min(target.hp, amount)
  const info = { targetId: target.id, sourceId: source.id, damage }
  target.hp -= damage
  s.events.push({ type: 'hit', ...info })
  if (source.isPlayer) {
    s.stats.playerDamage += damage
    if (shell) s.stats.shotsHit++
  }
  if (target.hp === 0) {
    target.alive = false
    if (source.isPlayer) s.stats.playerSinks.push(target.cls)
    s.events.push({ type: 'sunk', ...info })
  }
}

function advanceShots(s: MatchState, shots: Projectile[]) {
  let kept = 0
  for (const shot of shots) {
    const source = s.ships[shot.sourceId]
    const len = Math.min(shot.remaining, shot.speed * DT)
    const ux = Math.cos(shot.heading), uy = Math.sin(shot.heading)
    let first = len * landfall(s, shot, ux*len, uy*len)
    let victim: Ship | undefined
    for (const q of s.ships) {
      if (!q.alive || q.team === source.team) continue
      const x = q.x - shot.x, y = q.y - shot.y
      const r = SHIP_SPECS[q.cls].radius
      const across = x*uy - y*ux
      if (Math.abs(across) > r) continue
      const along = x*ux + y*uy
      const half = Math.sqrt(r*r - across*across)
      const entry = Math.max(0, along - half)
      if (along + half >= 0 && entry <= len && entry < first) {
        first = entry
        victim = q
      }
    }
    if (victim) hit(s, source, victim, shot.damage, shots === s.shells)
    if (first <= len || shot.remaining - len < 1e-9) continue
    shot.x += ux*len
    shot.y += uy*len
    shot.remaining -= len
    shots[kept++] = shot
  }
  shots.length = kept
}

const interception = 1 - (1 - airDefense.chance)**DT
function fly(s: MatchState) {
  let kept = 0
  flight: for (const plane of s.planes) {
    const cv = s.ships[plane.sourceId]
    if (!cv.alive) continue
    for (const q of s.ships) {
      if (q.alive && q.team !== cv.team && distance(q,plane) <= airDefense.range && random(s) < interception)
        continue flight
    }
    const goal = plane.returning ? cv : plane.destination
    const d = distance(plane, goal)
    if (d <= flightSpec.speed*DT) {
      if (plane.returning) continue
      plane.x = goal.x
      plane.y = goal.y
      plane.returning = true
      const angle = random(s)*TAU, r = Math.sqrt(random(s))*bomb.scatter
      const drop = { x: goal.x + Math.cos(angle)*r, y: goal.y + Math.sin(angle)*r }
      s.events.push({ type: 'bomb', sourceId: cv.id, ...drop })
      for (const q of s.ships) {
        if (q.alive && q.team !== cv.team && distance(drop,q) <= bomb.radius) hit(s, cv, q, bomb.damage, false)
      }
    } else {
      plane.x += (goal.x - plane.x)*flightSpec.speed*DT/d
      plane.y += (goal.y - plane.y)*flightSpec.speed*DT/d
    }
    s.planes[kept++] = plane
  }
  s.planes.length = kept
  // A later flight may have sunk a carrier whose planes already moved.
  for (let i = kept - 1; i >= 0; i--) {
    if (!s.ships[s.planes[i].sourceId].alive) s.planes.splice(i, 1)
  }
}

export function endMatch(s: MatchState, winner: Winner, reason: Reason) {
  if (s.result) return
  s.result = { winner, reason }
  s.events.push({ type: 'end', winner, reason })
}

function checkResult(s: MatchState) {
  let green = 0, red = 0, maxGreen = 0, maxRed = 0
  for (const p of s.ships) {
    const hp = p.alive ? p.hp : 0
    if (p.team === 'green') {
      green += hp
      maxGreen += SHIP_SPECS[p.cls].maxHp
    } else {
      red += hp
      maxRed += SHIP_SPECS[p.cls].maxHp
    }
  }
  if (!green || !red) endMatch(s, green ? 'green' : red ? 'red' : 'draw', 'elimination')
  else if (s.timeLeft <= 0) {
    const diff = green/maxGreen - red/maxRed
    endMatch(s, Math.abs(diff) < 1e-9 ? 'draw' : diff > 0 ? 'green' : 'red', 'timeout')
  }
}

function cooldown(value: number) {
  return value <= DT + 1e-9 ? 0 : value - DT
}

function finite(n: number | undefined) {
  return n !== undefined && Number.isFinite(n) ? n : 0
}

function normalizeInput(input: Partial<PlayerInput>): PlayerInput {
  const point = input.fireAt
  return {
    gear: Math.sign(finite(input.gear)) as Axis,
    rudder: Math.sign(finite(input.rudder)) as Axis,
    fireAt: point && point.x !== undefined && point.y !== undefined
      ? { x: finite(point.x), y: finite(point.y) } : null,
    fireForward: input.fireForward === true,
    special: input.special === true,
    specialAt: input.specialAt && Number.isFinite(input.specialAt.x) && Number.isFinite(input.specialAt.y)
      ? { ...input.specialAt } : null,
  }
}

function beginFrame(s: MatchState) {
  s.tick++
  s.timeLeft = MATCH_SECONDS - s.tick * DT
  for (const p of s.ships) {
    if (!p.alive) continue
    observe(s, p)
    p.reload = cooldown(p.reload)
    p.specialCd = cooldown(p.specialCd)
  }
}

export function step(s: MatchState, input: PlayerInput | null): MatchState {
  if (s.result) return s
  input = input !== null && typeof input === 'object' && !Array.isArray(input)
    ? normalizeInput(input) : null
  s.events.length = 0
  beginFrame(s)
  const actions: PlayerInput[] = []
  const torpedoCount = s.torpedoes.length
  for (const p of s.ships) {
    if (!p.alive) continue
    const difficulty = p.team === 'green' ? 'officer' : s.difficulty
    const action = p.isPlayer ? input ?? idle : decide(s, p, difficulty, torpedoCount)
    actions[p.id] = action
    launch(s, p, action, difficulty)
  }
  // Exposures and pulses start on the firing frame for both teams.
  if (s.events.length) for (const p of s.ships) if (p.alive) observe(s, p)
  for (const p of s.ships) {
    if (!p.alive) continue
    const spec = SHIP_SPECS[p.cls]
    const action = actions[p.id]
    p.gear = clamp(p.gear + action.gear, 0, 3)
    p.heading = wrap(p.heading + action.rudder * spec.turnRate * DT)
    p.speed += clamp(GEARS[p.gear]*spec.maxSpeed - p.speed, -spec.accel*DT, spec.accel*DT)
    p.x += Math.cos(p.heading)*p.speed*DT
    p.y += Math.sin(p.heading)*p.speed*DT
    constrain(s, p)
  }
  separate(s)
  advanceShots(s, s.shells)
  advanceShots(s, s.torpedoes)
  fly(s)
  checkResult(s)
  return s
}

export function scoreFor(s: MatchState) {
  const points = s.stats.playerSinks.reduce((sum, cls) => sum + SINK_POINTS[cls], Math.floor(s.stats.playerDamage))
  return Math.floor(points * (s.result?.winner === 'green' ? 1.5 : 1))
}

export type RecordsV1 = {
  version: 1, streak: number, bestStreak: number, bestScore: number,
  bestScoreClass: PlayerClass | null, bestScoreDate: string | null
}
type Outcome = {
  result: 'win' | 'draw' | 'loss', score: number, playerClass: PlayerClass | null,
  date: string, counted: boolean
}

export function applyResult(records: RecordsV1, outcome: Outcome): RecordsV1 {
  const next = { ...records }
  if (!outcome.counted) return next
  if (outcome.result === 'win') next.streak++
  if (outcome.result === 'loss') next.streak = 0
  next.bestStreak = Math.max(next.bestStreak, next.streak)
  if (outcome.score > next.bestScore) {
    next.bestScore = outcome.score
    next.bestScoreClass = outcome.playerClass
    next.bestScoreDate = outcome.date
  }
  return next
}

export function parseRecords(raw: string | null): RecordsV1 {
  const empty: RecordsV1 = { version: 1, streak: 0, bestStreak: 0, bestScore: 0, bestScoreClass: null, bestScoreDate: null }
  if (!raw) return empty
  try {
    const data = JSON.parse(raw)
    if (data?.version !== 1 || ![data.streak, data.bestStreak, data.bestScore].every(n => Number.isSafeInteger(n) && n >= 0)
      || ![null, 'DD', 'CA', 'BB'].includes(data.bestScoreClass)
      || !(data.bestScoreDate === null || (typeof data.bestScoreDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(data.bestScoreDate)))) return empty
    const { streak, bestStreak, bestScore, bestScoreClass, bestScoreDate } = data
    return { version: 1, streak, bestStreak: Math.max(streak, bestStreak), bestScore, bestScoreClass, bestScoreDate }
  } catch {
    return empty
  }
}

export function ladderDifficulty(streak: number): Difficulty {
  return streak >= 2 ? 'veteran' : streak === 1 ? 'officer' : 'recruit'
}
