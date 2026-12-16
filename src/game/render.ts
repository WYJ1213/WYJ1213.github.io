import { aimPoint, DD_TORPEDO, RADAR, SPECIAL_COOLDOWN, createRng, DT, SHIP_SPECS, SWEEP_PERIOD, visibility, WORLD_H, WORLD_W,
  type MatchState, type Ship } from './engine'
import { GAME_COPY } from './copy'
import { glyph, SHP } from './icons'

type Context = CanvasRenderingContext2D
type Point = { x: number, y: number }
const colors = { green: '#6BFFA8', red: '#FF6B6B' }
const tau = 2 * Math.PI

export function renderInfo(canvas: HTMLCanvasElement) {
  const unitPx = canvas.getBoundingClientRect().width / WORLD_W
  return { unitPx, shipScale: Math.min(1.8, Math.max(1, 15 / (22 * unitPx))) }
}

function coastline(points: Point[], seed: number) {
  const rng = createRng(seed)
  const x = points.reduce((sum, p) => sum + p.x, 0) / points.length
  const y = points.reduce((sum, p) => sum + p.y, 0) / points.length
  const nodes: Point[] = []
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length]
    const dx = b.x - a.x, dy = b.y - a.y
    for (let j = 0; j < 5; j++) {
      const d = j ? (rng.next() * 12 - 6) / Math.hypot(dx, dy) : 0
      nodes.push({ x: a.x - x + dx * j / 5 - dy * d, y: a.y - y + dy * j / 5 + dx * d })
    }
  })
  const path = new Path2D()
  let prev = nodes[nodes.length - 1]
  path.moveTo((prev.x + nodes[0].x) / 2, (prev.y + nodes[0].y) / 2)
  for (const p of nodes) {
    path.quadraticCurveTo(p.x, p.y, (prev.x + p.x) / 2, (prev.y + p.y) / 2)
    prev = p
  }
  path.closePath()
  return (c: Context) => {
    for (const [scale, alpha] of [[1, 1], [.66, .35], [.36, .25], [1.18, .28]]) {
      c.save()
      c.translate(x, y)
      c.scale(scale, scale)
      c.globalAlpha = alpha
      c.strokeStyle = '#7FD3FF'
      c.lineWidth = 1.5 / scale
      if (scale === 1) {
        c.fillStyle = '#0F2236'
        c.fill(path)
        c.shadowColor = '#3FB8FF88'
        c.shadowBlur = 7
      }
      if (scale > 1) c.setLineDash([2, 4])
      c.stroke(path)
      c.restore()
    }
  }
}

function ring(c: Context, x: number, y: number, radius: number) {
  c.beginPath()
  c.arc(x, y, radius, 0, tau)
  c.stroke()
}

function radar(c: Context, s: MatchState) {
  const flag = s.ships.find(p => p.alive && p.team === 'green')
  if (!flag) return
  c.save()
  c.translate(flag.x, flag.y)
  c.strokeStyle = '#3FB8FF38'
  for (let r = 150; r <= 1800; r += 150) {
    ring(c, 0, 0, r)
    c.beginPath()
    for (let i = 0; i < 72; i++) {
      const a = tau * i / 72, len = i % 3 ? 4 : 10
      c.moveTo(r * Math.cos(a), r * Math.sin(a))
      c.lineTo((r - len) * Math.cos(a), (r - len) * Math.sin(a))
    }
    c.stroke()
  }
  c.rotate(tau * s.tick * DT / SWEEP_PERIOD)
  c.beginPath()
  c.moveTo(0, 0)
  c.arc(0, 0, 1900, -.24, 0)
  c.fillStyle = '#3FB8FF0D'
  c.fill()
  c.strokeStyle = '#7FD3FF99'
  c.beginPath()
  c.moveTo(0, 0)
  c.lineTo(1900, 0)
  c.stroke()
  c.restore()
}

function projectiles(c: Context, s: MatchState) {
  for (const group of [s.shells, s.torpedoes]) {
    for (const p of group) {
      c.save()
      c.translate(p.x, p.y)
      c.rotate(p.heading)
      c.strokeStyle = colors[s.ships[p.sourceId].team]
      c.lineWidth = 2
      c.beginPath()
      c.moveTo(0, 0)
      if (group === s.torpedoes) {
        c.lineTo(-14, 0)
        c.lineTo(-18, -3)
        c.moveTo(-14, 0)
        c.lineTo(-18, 3)
        c.stroke()
        c.setLineDash([3, 4])
        c.beginPath()
        c.moveTo(-20, 0)
        c.lineTo(-50, 0)
      } else {
        c.lineTo(-14, 0)
        c.fillStyle = '#fff'
        c.fillRect(-2, -2, 5, 5)
      }
      c.stroke()
      c.restore()
    }
  }
  for (const p of s.planes) {
    const carrier = s.ships[p.sourceId]
    const dest = p.returning ? carrier : p.destination
    c.save()
    c.translate(p.x, p.y)
    c.rotate(Math.atan2(dest.y - p.y, dest.x - p.x))
    c.fillStyle = colors[carrier.team]
    c.fillRect(-7, -1, 15, 2)
    c.fillRect(0, -7, 3, 14)
    c.fillRect(-7, -3, 2, 6)
    c.restore()
  }
}

function hull(c: Context, p: Ship, unit: number, scale: number) {
  const { L } = SHP[p.cls]
  const r = L / 2 + 5
  c.save()
  c.translate(p.x, p.y)
  c.scale(scale, scale)
  c.fillStyle = c.strokeStyle = colors[p.team]
  glyph(c, p.cls, p.heading)
  if (p.isPlayer) {
    c.strokeStyle = '#9FE3FF'
    ring(c, 0, 0, r)
  } else if (p.team === 'red') {
    for (const side of [-1, 1]) {
      c.beginPath()
      c.moveTo(side * (r - 4), -9)
      c.lineTo(side * r, -9)
      c.lineTo(side * r, 9)
      c.lineTo(side * (r - 4), 9)
      c.stroke()
    }
  }
  const ratio = p.hp / SHIP_SPECS[p.cls].maxHp
  const height = 3 / (unit * scale)
  c.fillStyle = '#ffffff22'
  c.fillRect(-L / 2, -r - height - 3, L, height)
  c.fillStyle = ratio < .3 ? '#FFB347' : colors[p.team]
  c.fillRect(-L / 2, -r - height - 3, L * ratio, height)
  c.restore()
}

type Effect = Point & { tick: number, kind: 'hit' | 'bomb' | 'sunk', ship?: Ship }

export class Scene {
  readonly rosterHp: number[] = []
  readonly sunk = new Set<number>()
  private islands
  private contacts = new Map<number, { tick: number, ship: Ship, alpha: number }>()
  private effects: Effect[] = []

  constructor(s: MatchState, seed: number) {
    this.islands = s.islands.map((island, i) => coastline(island.points, seed * 31 + i))
    this.observe(s)
  }

  // Exclude fading last-known positions from control overlap checks.
  readonly visibleShips: Point[] = []

  updateContacts(s: MatchState) {
    this.visibleShips.length = 0
    const seen = visibility(s, 'green')
    for (const p of s.ships) {
      const alpha = seen.get(p.id) ?? 0
      if (p.team === 'green' || alpha > 0) this.rosterHp[p.id] = p.hp / SHIP_SPECS[p.cls].maxHp
      const last = this.contacts.get(p.id)
      if (alpha > 0) {
        const ship = { ...p }
        this.contacts.set(p.id, { tick: s.tick, ship, alpha })
        this.visibleShips.push(ship)
      } else if (!p.alive || (last && (s.tick - last.tick) * DT > 2)) this.contacts.delete(p.id)
      else if (last) last.alpha = .15
    }
    return seen
  }

  // Observe every simulation tick, including ticks skipped by the display.
  observe(s: MatchState) {
    const seen = this.updateContacts(s)
    this.effects = this.effects.filter(e => (s.tick - e.tick) * DT < (e.kind === 'sunk' ? 2 : .35))
    for (const e of s.events) {
      if (e.type === 'sunk') this.sunk.add(e.targetId)
      if (e.type === 'bomb') this.effects.push({ kind: e.type, tick: s.tick, x: e.x, y: e.y })
      if (e.type === 'hit' || e.type === 'sunk') {
        const ship = s.ships[e.targetId]
        if (e.type === 'sunk' || seen.get(ship.id)) {
          this.effects.push({ kind: e.type, tick: s.tick, x: ship.x, y: ship.y, ship: { ...ship } })
        }
      }
    }
  }

  draw(canvas: HTMLCanvasElement, s: MatchState, reduced: boolean, ui: Overlay, aim?: { angle: number, dim: boolean }) {
    const { unitPx, shipScale } = renderInfo(canvas)
    if (!unitPx) return
    const ratio = unitPx * Math.min(devicePixelRatio, 2)
    const w = Math.round(WORLD_W * ratio), h = Math.round(WORLD_H * ratio)
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }
    const c = canvas.getContext('2d')!
    c.setTransform(w / WORLD_W, 0, 0, h / WORLD_H, 0, 0)
    c.fillStyle = '#0B1726'
    c.fillRect(0, 0, WORLD_W, WORLD_H)
    radar(c, s)
    for (const island of this.islands) island(c)
    const player = s.ships[0]
    const gun = SHIP_SPECS[player.cls].gun
    if (aim && player.isPlayer && player.alive && gun) {
      c.save()
      c.translate(player.x, player.y)
      c.rotate(aim.angle)
      c.globalAlpha = aim.dim ? .15 : player.reload > 0 ? .36 : .85
      c.strokeStyle = '#9FE3FF'
      c.lineWidth = 2 * shipScale
      c.setLineDash([6 * shipScale, 5 * shipScale])
      c.beginPath()
      c.moveTo(0, 0)
      c.lineTo(gun.range, 0)
      c.stroke()
      c.restore()
    }
    projectiles(c, s)
    for (const { ship, alpha } of this.contacts.values()) {
      c.globalAlpha = Math.max(.15, alpha)
      hull(c, ship, unitPx, shipScale)
    }
    c.globalAlpha = 1
    for (const e of this.effects) {
      const age = (s.tick - e.tick) * DT
      c.save()
      c.translate(e.x, e.y)
      if (e.kind === 'sunk' && e.ship) {
        c.scale(shipScale, shipScale)
        c.fillStyle = colors[e.ship.team]
        c.textAlign = 'center'
        c.font = 'bold 13px Georgia, serif'
        c.fillText(GAME_COPY.sunk, 0, -18)
        if (!reduced) {
          c.globalAlpha = age < .6 ? (.65 + .35 * Math.cos(30 * age)) : 1 - age / 2
          c.translate(0, age * 10)
        }
        glyph(c, e.ship.cls, e.ship.heading + (reduced ? .6 : age * .6))
      } else if (e.kind === 'bomb' || !reduced) {
        c.strokeStyle = '#EEF4FA'
        c.globalAlpha = reduced ? .5 : 1 - age / .35
        ring(c, 0, 0, e.kind === 'bomb' ? 30 : 6 + age * 45)
      }
      c.restore()
    }
    c.save()
    c.scale(1 / unitPx, 1 / unitPx)
    drawOverlay(c, s, unitPx, ui, reduced)
    c.restore()
    return true
  }
}

export type Overlay = {
  mode: 'mouse' | 'keyboard' | 'touch'
  cursor: Point | null, fan: number | null, assist: boolean, flash: number, lock: number
  active: boolean, items?: object[]
}

// Drawing and snapping share the same live contacts, never the fading hull cache.
function targets(s: MatchState) {
  const p = s.ships[0], gun = SHIP_SPECS[p.cls].gun
  const seen = visibility(s, 'green')
  return s.ships.flatMap(q => {
    const distance = Math.hypot(q.x - p.x, q.y - p.y)
    if (!gun || q.team === p.team || !seen.get(q.id) || distance > gun.range) return []
    const lead = aimPoint(s, p.id, q.id)
    return lead ? [{ q, distance, lead }] : []
  })
}

export function snap(s: MatchState, point: Point, unit: number, drag: boolean) {
  const p = s.ships[0], dx = point.x - p.x, dy = point.y - p.y
  const choices = targets(s).flatMap(({ q, distance, lead }) => {
    let d: number
    if (drag) {
      const t = ((lead.x-p.x)*dx + (lead.y-p.y)*dy) / (dx*dx + dy*dy)
      if (t < 0) return []
      d = Math.hypot(lead.x-p.x-dx*Math.min(t,1), lead.y-p.y-dy*Math.min(t,1))
    } else {
      d = Math.min(Math.hypot(q.x-point.x,q.y-point.y), Math.hypot(lead.x-point.x,lead.y-point.y))
    }
    return d*unit <= 40 ? [{ d, distance, lead, id: q.id }] : []
  })
  choices.sort((a,b) => a.d-b.d || (drag ? a.distance-b.distance : 0) || a.id-b.id)
  return choices[0]?.lead ?? point
}

const pulseColor = '#FFD166' // Both fleets use gold, opposing radar at half opacity.
function drawOverlay(c: Context, s: MatchState, u: number, ui: Overlay, reduced: boolean) {
  const seen = visibility(s, 'green')
  const local = (p: Point) => ({ x: p.x*u, y: p.y*u })
  const { items } = ui
  c.lineWidth = 1
  c.strokeStyle = c.fillStyle = pulseColor
  for (const q of s.ships) {
    if (q.cls !== 'CA' || !seen.get(q.id)) continue
    const left = Math.round((q.radarUntil-s.tick*DT)/DT)
    if (left <= 0) continue
    const age = Math.round(RADAR.duration/DT)-left
    const period = Math.round(RADAR.pulseEvery/DT)
    const t = age % period * DT / .8
    const { x,y } = local(q), shipId = q.id, r = RADAR.range*u
    const intensity = q.team === 'green' ? 1 : .5
    c.globalAlpha = intensity*.25
    ring(c,x,y,r)
    if (process.env.NEXT_PUBLIC_NAVAL_TEST === '1') items?.push({ type:'radarRange', shipId,x,y,r,alpha:c.globalAlpha })
    if (t < 1) {
      c.globalAlpha = intensity*(1-t)
      c.lineWidth = 2
      ring(c,x,y,r*t)
      c.lineWidth = 1
      if (process.env.NEXT_PUBLIC_NAVAL_TEST === '1') items?.push({ type:'radarWave', shipId,wave:Math.floor(age/period),x,y,r:r*t,alpha:c.globalAlpha })
    }
    c.globalAlpha = intensity
    const angle = age*DT*tau/2
    ring(c,x,y-20,6)
    c.beginPath()
    c.moveTo(x,y-20)
    c.arc(x,y-20,6,angle-.9,angle)
    c.fill()
    if (process.env.NEXT_PUBLIC_NAVAL_TEST === '1') items?.push({type:'radarIcon',shipId,x,y:y-20,angle})
  }
  const p = s.ships[0], { gun,special } = SHIP_SPECS[p.cls]
  if (!ui.active || !gun || !p.alive || !p.isPlayer) return
  c.globalAlpha = 1
  c.strokeStyle = c.fillStyle = '#9FE3FF'
  if (ui.fan !== null) {
    const {x,y} = local(p), r = DD_TORPEDO.range*u, center = ui.fan
    const half = (DD_TORPEDO.spacingDegrees+2)*Math.PI/180
    const start = center-half, end = center+half
    c.beginPath()
    c.moveTo(x,y)
    c.arc(x,y,r,start,end)
    c.closePath()
    c.globalAlpha = .22
    c.fill()
    c.globalAlpha = 1
    c.stroke()
    if (process.env.NEXT_PUBLIC_NAVAL_TEST === '1') items?.push({type:'torpedoFan',x,y,r,center,start,end})
  }
  if (ui.assist || ui.lock >= 0) for (const {q,lead} of targets(s)) {
    const lineFrom = local(q), lineTo = local(lead), {x,y} = lineTo
    if (q.id === ui.lock) ring(c,lineFrom.x,lineFrom.y,16)
    if (!ui.assist) continue
    c.setLineDash([3,4])
    c.globalAlpha = .5
    c.beginPath()
    c.moveTo(lineFrom.x,lineFrom.y)
    c.lineTo(x,y)
    c.stroke()
    c.setLineDash([])
    c.globalAlpha = 1
    c.beginPath()
    c.moveTo(x,y-6)
    c.lineTo(x+5,y)
    c.lineTo(x,y+6)
    c.lineTo(x-5,y)
    c.closePath()
    c.stroke()
    if (process.env.NEXT_PUBLIC_NAVAL_TEST === '1') items?.push({type:'diamond',targetId:q.id,x,y,lineFrom,lineTo})
  }
  const origin = ui.mode === 'keyboard' ? {x:p.x*u+28,y:p.y*u-28} : ui.mode === 'mouse' && ui.cursor
  if (!origin) return
  const {x,y} = origin, start = -Math.PI/2
  function arc(r:number,fraction:number,ready?:boolean) {
    const end = start+tau*fraction
    c.lineWidth = ready === undefined ? 2 : 1
    c.globalAlpha = .2
    ring(c,x,y,r)
    c.globalAlpha = 1
    if (fraction > 0) {
      c.beginPath()
      c.arc(x,y,r,start,end)
      c.stroke()
    }
    if (process.env.NEXT_PUBLIC_NAVAL_TEST === '1') {
      const geometry = {x,y,r,start,end,fraction}
      items?.push(ready === undefined ? {type:'reloadRing',...geometry} : {type:'specialRing',...geometry,ready})
    }
  }
  arc(17,1-p.reload/gun.reload)
  if (special) arc(13,1-p.specialCd/SPECIAL_COOLDOWN[special],p.specialCd===0)
  if (ui.mode !== 'mouse') return
  const scale = reduced ? 1 : 1+.3*ui.flash, mode = ui.fan === null ? 'gun' : 'torpedo'
  if (reduced && ui.flash > 0) c.strokeStyle = '#EEF4FA'
  c.translate(x,y)
  c.scale(scale,scale)
  c.lineWidth = 1.6
  c.beginPath()
  if (mode === 'gun') {
    c.moveTo(-8,0); c.lineTo(8,0)
    c.moveTo(0,-8); c.lineTo(0,8)
  } else for (const offset of [-4,0,4]) {
    c.moveTo(offset,-6); c.lineTo(offset,6)
  }
  c.stroke()
  if (process.env.NEXT_PUBLIC_NAVAL_TEST === '1') items?.push({type:'reticle',x,y,scale,mode})
}
