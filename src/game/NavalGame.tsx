'use client'

import { Component, createRef, type KeyboardEvent, type PointerEvent } from 'react'
import { createPortal, flushSync } from 'react-dom'
import { controlsCopy as labels, GAME_COPY as copy } from './copy'
import { aimPoint, autoTarget, DD_TORPEDO, applyResult, createMatch, createRng, generateLineup, validTeammates, SPECIAL_COOLDOWN, SHIP_SPECS, DT, endMatch, ENGINE_MARKER, ladderDifficulty, parseRecords,
  scoreFor, step, WORLD_H, WORLD_W, type Difficulty, type MatchState, type PlayerClass,
  type PlayerInput, type RecordsV1, type Team } from './engine'
import { canComplete, FleetHud, randomSlots, Teammates, type Slots } from './Fleet'
import { renderInfo, Scene, snap, type Overlay } from './render'
import { Dial, StickMarks } from './Dials'
import styles from './game.module.css'

type Options = {
  title: string
  ship: PlayerClass | null
  difficulty: Difficulty | 'ladder'
  seed?: number
  watch: boolean
  debug: boolean
}
type Phase = 'menu' | 'playing' | 'paused' | 'over' | 'rotate'
const recordsKey = 'naval.records.v1'
const results = { green: 'win', red: 'loss', draw: 'draw' } as const
const watchResults = { win: copy.end.watchWin, loss: copy.end.watchLoss, draw: copy.end.watchDraw }
const idle: PlayerInput = { gear: 0, rudder: 0, fireForward: false, fireAt: null, special: false }
const controls = new Set(['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright',' ','e','u','j','p','escape','r'])

const assistKey = 'naval-aim-assist'
function loadAssist() {
  try { return localStorage.getItem(assistKey) !== 'off' }
  catch { return true }
}

function loadRecords() {
  try { return parseRecords(localStorage.getItem(recordsKey)) }
  catch { return parseRecords(null) }
}

function clock(seconds: number) {
  const t = Math.ceil(seconds)
  return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0')
}

export default class NavalGame extends Component<Options> {
  private root = createRef<HTMLDivElement>()
  private canvas = createRef<HTMLCanvasElement>()
  private motion = matchMedia('(prefers-reduced-motion: reduce)')
  private touch = matchMedia('(pointer: coarse)')
  private resize = new ResizeObserver(() => this.paint())
  private menuResize = new ResizeObserver(() => this.measure())
  private stick: { id: number, x: number, y: number, deadZone: boolean } | null = null
  private assist = loadAssist()
  private mode: Overlay['mode'] = 'keyboard'
  private cursor: Overlay['cursor'] = null
  private lastInside: Overlay['cursor'] = null
  // Keep client coordinates across restarts even when the reticle resets.
  private mousePosition: { x: number, y: number } | null = null
  private lastMouse = -Infinity
  private readyAt = -Infinity
  private skillReadyAt = -Infinity
  private lock = -1
  private drawId = 0
  private snapshot: {drawId:number,tick:number,items:object[]} | null = null
  private skill: {
    owner: string | number, start: number, timer: number, manual: boolean,
    pad?: {x:number,y:number}, angle?: number, outside: boolean
  } | null = null
  private requestedGear = 2
  private aimAngle: number | null = null
  private press: {
    id: number, start: number, timer: number, originX: number, originY: number,
    cx: number, cy: number, x: number, y: number, aiming: boolean, cancel: boolean,
    dragged: boolean, leftZone: boolean, original: number | null, preview: number | null
  } | null = null

  private getAim = () => {
    const angle = this.press ? this.press.preview : this.aimAngle
    return { angle: angle ?? this.match?.ships[0].heading ?? 0,
      follow: angle === null, aiming: this.press?.aiming ?? false }
  }
  private records = loadRecords()
  private newRecord = false
  private phase: Phase = 'menu'
  private match: MatchState | null = null
  private scene?: Scene
  private ship: PlayerClass = this.props.ship ?? 'DD'
  private slots: Slots = this.props.ship && this.props.seed !== undefined
    ? generateLineup(createRng(this.props.seed), 'green', this.ship).slice(1) : randomSlots(this.ship)
  private difficulty = this.props.difficulty
  private get level() {
    return this.difficulty === 'ladder' ? ladderDifficulty(this.records.streak) : this.difficulty
  }
  private watching = false
  private frozen = false
  private frame = 0
  private previous = 0
  private elapsed = 0
  private pending = { ...idle }
  private held = new Set<string>()
  private override: PlayerInput | null = null

  private debug = process.env.NEXT_PUBLIC_NAVAL_TEST === '1' ? {
    drawLog: () => structuredClone(this.snapshot),
    getAim: this.getAim,
    getState: () => structuredClone(this.match),
    getRecords: () => ({ ...this.records }),
    getRenderInfo: () => renderInfo(this.canvas.current!),
    placeShip: (id: number, x: number, y: number) => {
      const ship = this.match?.ships.find(p => p.id === id)
      if (!ship || !this.match || !Number.isFinite(x) || !Number.isFinite(y)) return
      ship.x = x
      ship.y = y
      this.scene?.updateContacts(this.match)
      this.paint()
    },
    freeze: () => {
      this.frozen = true
      cancelAnimationFrame(this.frame)
    },
    unfreeze: () => {
      this.frozen = false
      this.schedule()
    },
    advance: (ticks: number) => {
      if (this.frozen && this.phase === 'playing' && Number.isSafeInteger(ticks) && ticks > 0)
        flushSync(() => this.advance(ticks))
    },
    setInput: (input: PlayerInput | null) => { this.override = structuredClone(input) },
    forceResult: (winner: Team | 'draw') => {
      if (this.phase !== 'playing' || !this.match || !Object.hasOwn(results, winner)) return
      endMatch(this.match, winner, 'forced')
      flushSync(() => this.settle())
    },
  } : null

  componentDidMount() {
    this.motion.addEventListener('change', this.refresh)
    this.touch.addEventListener('change', this.layout)
    window.addEventListener('resize', this.layout)
    window.addEventListener('blur', this.pause)
    document.addEventListener('visibilitychange', this.visibility)
    if (process.env.NEXT_PUBLIC_NAVAL_TEST === '1' && this.props.debug) Object.assign(window, { __naval: this.debug })
    if (this.props.watch || (this.props.ship && !this.portrait)) this.start(this.props.watch)
    else {
      this.layout()
      if (this.phase === 'menu') this.reveal()
    }
  }

  private get portrait() {
    return this.touch.matches && window.innerHeight > window.innerWidth
  }

  private get fullscreen() {
    return this.touch.matches && !this.portrait && !!this.match
  }

  private wasFullscreen = false

  private reveal = () => {
    const root = this.root.current
    if (!root || this.fullscreen) return
    const rect = root.getBoundingClientRect()
    if (this.touch.matches || this.wasFullscreen || rect.top < 0 || rect.left < 0 ||
        rect.bottom > window.innerHeight || rect.right > window.innerWidth) {
      root.scrollIntoView({ block: 'center', behavior: 'instant' })
    }
  }

  private layout = () => {
    if (this.portrait && (this.phase === 'menu' ||
        (!this.watching && (this.phase === 'playing' || this.phase === 'paused')))) {
      this.transition('rotate')
    } else if (!this.portrait && this.phase === 'rotate') {
      this.transition(this.match ? 'paused' : 'menu')
    } else {
      this.forceUpdate()
    }
  }

  componentDidUpdate() {
    const fullscreen = this.fullscreen
    if (this.wasFullscreen && !fullscreen) this.reveal()
    this.wasFullscreen = fullscreen
    this.paint()
  }

  // Moving into or out of the portal replaces the canvas DOM node.
  private attachCanvas = (node: HTMLCanvasElement | null) => {
    this.resize.disconnect()
    this.canvas.current = node
    if (node) this.resize.observe(node)
  }

  componentWillUnmount() {
    this.menuResize.disconnect()
    this.endSkill()
    this.cancelPress()
    this.resize.disconnect()
    this.motion.removeEventListener('change', this.refresh)
    this.touch.removeEventListener('change', this.layout)
    window.removeEventListener('resize', this.layout)
    window.removeEventListener('blur', this.pause)
    document.removeEventListener('visibilitychange', this.visibility)
    cancelAnimationFrame(this.frame)
    if (process.env.NEXT_PUBLIC_NAVAL_TEST === '1' && this.props.debug) Reflect.deleteProperty(window, '__naval')
    if (this.phase === 'playing') this.notify(false)
  }

  private refresh = () => this.forceUpdate()
  private paint() {
    this.snapshot = null
    this.measure()
    if (this.footer.current) this.menuResize.observe(this.footer.current)
    if (this.content.current) this.menuResize.observe(this.content.current)
    const canvas = this.canvas.current
    if (!this.match || !canvas || !this.scene) return
    if (this.plaque.current) {
      const b = this.plaque.current.getBoundingClientRect(), rect = canvas.getBoundingClientRect()
      const x = rect.left+(this.cursor?.x ?? -Infinity), y = rect.top+(this.cursor?.y ?? -Infinity)
      const hover = this.mode === 'mouse' && x>=b.left && x<=b.right && y>=b.top && y<=b.bottom
      this.plaque.current.style.opacity = this.phase === 'paused' || hover || this.match.tick*DT<10 ? '1':'.35'
    }
    const controls = this.fullscreen && this.phase === 'playing' && !this.watching
    const items = process.env.NEXT_PUBLIC_NAVAL_TEST === '1' ? [] as object[] : undefined
    const drawn = this.scene.draw(canvas, this.match, this.motion.matches, {
      active: this.phase === 'playing', mode:this.mode, cursor:this.cursor, assist:this.assist,
      fan:this.skill?.manual ? this.skillAngle() : null, lock:this.lock,
      flash:Math.max(0,1-(this.match.tick-this.readyAt)*DT/.25), items
    },
      controls ? { angle: this.getAim().angle, dim: !!this.press?.cancel } : undefined)
    if (items && drawn) this.snapshot = {drawId: ++this.drawId,tick:this.match.tick,items}
    if (!controls || !this.root.current) return

    const box = canvas.getBoundingClientRect()
    const unitPx = box.width / WORLD_W
    const centers = this.scene.visibleShips.map(({ x, y }) => ({
      x: box.left + x * unitPx, y: box.top + y * unitPx,
    }))
    for (const button of this.root.current.querySelectorAll<HTMLElement>('[data-dodge]')) {
      const rect = button.getBoundingClientRect()
      const cx = rect.left + rect.width / 2
      const cy = rect.top + rect.height / 2
      // Use the unscaled hit box even while the glass is pressed.
      const radius = button.offsetWidth / 2 + 12
      const dodge = centers.some(p => Math.hypot(p.x - cx, p.y - cy) <= radius)
      if (button.dataset.dodge !== String(dodge)) button.dataset.dodge = String(dodge)
    }
  }

  private schedule() {
    cancelAnimationFrame(this.frame)
    this.previous = performance.now()
    this.elapsed = 0
    if (!this.frozen && this.phase === 'playing') this.frame = requestAnimationFrame(this.animate)
  }

  private animate = (now: number) => {
    this.elapsed += Math.max(0, now - this.previous) / 1000
    this.previous = now
    const ticks = Math.floor(this.elapsed / DT)
    this.elapsed -= ticks * DT
    if (ticks) this.advance(Math.min(ticks, 5))
    if (this.phase === 'playing' && !this.frozen) this.frame = requestAnimationFrame(this.animate)
  }

  private advance(ticks: number) {
    const s = this.match!
    for (let i = 0; i < ticks; i++) {
      const left = this.held.has('a') || this.held.has('arrowleft')
      const right = this.held.has('d') || this.held.has('arrowright')
      this.pending.rudder = left === right ? 0 : left ? -1 : 1
      if (this.stick) {
        const { x, y } = this.stick
        const ship = s.ships[0]
        const gear = this.requestedGear
        this.pending.gear = gear === ship.gear ? 0 : gear > ship.gear ? 1 : -1
        const delta = Math.atan2(y, x) - ship.heading
        const turn = Math.atan2(Math.sin(delta), Math.cos(delta))
        this.pending.rudder = this.stick.deadZone || Math.abs(turn) <= SHIP_SPECS[ship.cls].turnRate * DT / 2
          ? 0 : turn > 0 ? 1 : -1
      }
      const {reload,specialCd,alive} = s.ships[0]
      step(s, this.override ?? this.pending)
      if (reload > 0 && !s.ships[0].reload) this.readyAt = s.tick
      if (specialCd > 0 && !s.ships[0].specialCd) this.skillReadyAt = s.tick
      if (alive && !s.ships[0].alive) this.clear()
      this.pending = { ...idle }
      this.scene?.observe(s)
      if (s.result) return this.settle()
    }
    this.refresh()
  }

  private settle() {
    const s = this.match!
    if (!s.result || !s.events.some(e => e.type === 'end') || this.phase !== 'playing') return
    if (!this.watching) {
      const next = applyResult(this.records, {
        result: results[s.result.winner], score: scoreFor(s), playerClass: this.ship,
        date: new Date().toISOString().slice(0, 10), counted: true,
      })
      this.newRecord = next.bestScore > this.records.bestScore
      this.save(next)
    }
    this.transition('over')
  }

  private save(records: RecordsV1) {
    this.records = records
    try { localStorage.setItem(recordsKey, JSON.stringify(records)) }
    catch { /* Keep the in-memory record when storage is unavailable. */ }
  }

  private start(watch: boolean) {
    this.menuResize.disconnect()
    const seed = this.props.seed ?? Date.now()
    const difficulty = this.level
    const teammates = watch ? undefined : this.slots.filter(cls => cls !== null)
    this.match = createMatch({ seed, playerClass: watch ? null : this.ship, difficulty, teammates })
    this.readyAt = this.skillReadyAt = this.lastMouse = -Infinity
    if (this.mode === 'mouse') this.mode = 'keyboard'
    this.cursor = this.lastInside = null
    this.aimAngle = null
    this.requestedGear = this.match.ships[0].gear
    this.scene = new Scene(this.match, seed)
    this.watching = watch
    this.newRecord = false
    this.transition('playing')
  }

  private notify(active: boolean) {
    window.dispatchEvent(new CustomEvent('naval-game:active', { detail: { active } }))
  }

  private transition(next: Phase) {
    const active = this.phase === 'playing'
    this.clear()
    if (next === 'menu') {
      this.match = null
      this.scene = undefined
    }
    if (this.portrait && (next === 'menu' || (next === 'playing' && !this.watching))) next = 'rotate'
    this.phase = next
    if (active !== (next === 'playing')) this.notify(!active)
    this.schedule()
    this.forceUpdate(() => {
      this.root.current?.focus({ preventScroll: true })
      this.reveal()
    })
  }

  private pause = () => {
    if (this.phase === 'playing') this.transition('paused')
  }
  private visibility = () => {
    if (document.visibilityState === 'hidden') this.pause()
  }
  private clear = () => {
    this.releaseStick()
    this.endSkill()
    this.lock = -1
    this.override = null
    if (this.press) { this.cancelPress(); this.refresh() }
    this.held.clear()
    this.pending = { ...idle }
    this.refresh()
  }

  private key = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase()
    if (k === 'meta' || k === 'control' || k === 'alt') {
      if (e.type === 'keyup') this.held.clear()
      this.lock = -1
      if (this.skill?.owner === 'u' || this.skill?.owner === 'e') this.endSkill()
      this.refresh()
      return
    }
    if (e.type === 'keyup') this.held.delete(k)
    if (e.ctrlKey || e.metaKey || e.altKey) {
      if (e.type === 'keyup' && this.skill?.owner === k) { this.endSkill(); this.refresh() }
      return
    }
    if (document.activeElement !== this.root.current && document.activeElement !== this.canvas.current) return
    if (!controls.has(k)) return
    e.preventDefault()
    if (e.type === 'keyup') {
      if (this.skill?.owner === k) this.finishSkill(e.timeStamp)
      if (k === 'j' || k === ' ') { this.lock = -1; this.refresh() }
      return
    }
    if (e.repeat) return
    if (k === 'escape' || k === 'p') {
      if (this.phase === 'paused') this.transition('playing')
      else this.pause()
    } else if (k === 'r' && (this.phase === 'paused' || this.phase === 'over')) {
      this.start(this.watching)
    } else if (this.playable) {
      if (['j','u',' ','e'].includes(k) && performance.now()-this.lastMouse >= 3000) {
        this.mode = 'keyboard'
        this.refresh()
      }
      this.held.add(k)
      if (k === 'w' || k === 'arrowup') this.pending.gear = 1
      if (k === 's' || k === 'arrowdown') this.pending.gear = -1
      if (k === ' ' || k === 'j') {
        this.pending.fireForward = true
        this.lock = autoTarget(this.match!,0)
        this.refresh()
      }
      if (k === 'e' || k === 'u') this.beginSkill(k,e.timeStamp)
    }
  }

  private get playable() {
    return this.phase === 'playing' && !this.watching && this.match?.ships[0].alive
  }

  private releaseStick = () => {
    if (!this.stick) return
    this.stick = null
    this.refresh()
  }

  private steer = (e: PointerEvent<HTMLDivElement>) => {
    if (e.type === 'pointerdown' && !this.stick) {
      e.preventDefault()
      this.root.current?.focus({ preventScroll: true })
      e.currentTarget.setPointerCapture(e.pointerId)
    } else if (this.stick?.id !== e.pointerId) return
    const box = e.currentTarget.getBoundingClientRect()
    const x = e.clientX - box.left - box.width / 2
    const y = e.clientY - box.top - box.height / 2
    // The press transform shrinks the glass, not the input radius.
    const amount = Math.hypot(x, y) / (e.currentTarget.offsetWidth / 2)
    this.requestedGear = amount < .33 ? 1 : amount < .70 ? 2 : 3
    const scale = Math.min(1, .8 / amount)
    this.stick = { id: e.pointerId, x: x * scale, y: y * scale, deadZone: amount < .15 }
    this.refresh()
  }

  private beginSkill(owner: string | number, start:number, pad?: {x:number,y:number}) {
    if (!this.playable || this.skill || this.pending.special || this.ship === 'BB' || this.match!.ships[0].specialCd) return
    if (this.ship === 'CA') {
      this.pending.special = true
      if (!pad) return
    }
    this.skill = {owner,start,pad,outside:false,manual:!!pad && this.ship === 'DD',
      timer:pad ? 0 : window.setTimeout(() => {
        if (this.skill) { this.skill.manual = true; this.refresh() }
      },201)}
    if (owner !== 'right') this.refresh()
  }

  private endSkill() {
    if (this.skill) window.clearTimeout(this.skill.timer)
    this.skill = null
  }

  private skillAngle(auto = false) {
    const state = this.match!, p = state.ships[0]
    if (this.skill?.pad && this.skill.angle !== undefined) return this.skill.angle
    if (!auto && !this.skill?.pad && this.mode === 'mouse' && this.lastInside) {
      const unit = renderInfo(this.canvas.current!).unitPx
      return Math.atan2(this.lastInside.y-p.y*unit,this.lastInside.x-p.x*unit)
    }
    const target = aimPoint(state,0,autoTarget(state,0),DD_TORPEDO.speed)
    return target ? Math.atan2(target.y-p.y,target.x-p.x) : p.heading
  }

  private finishSkill(time:number) {
    const g = this.skill!
    const angle = this.skillAngle(time-g.start <= 200)
    this.endSkill()
    if (this.playable && this.ship === 'DD' && !(g.pad && g.angle !== undefined && !g.outside)) {
      const p = this.match!.ships[0]
      this.pending.special = true
      this.pending.specialAt = {x:p.x+DD_TORPEDO.range*Math.cos(angle),y:p.y+DD_TORPEDO.range*Math.sin(angle)}
    }
    if (g.owner !== 'right') this.refresh()
  }

  private skillPad = (e:PointerEvent<HTMLButtonElement>) => {
    if (e.type === 'pointerdown') {
      e.preventDefault()
      this.root.current?.focus({preventScroll:true})
      const b = e.currentTarget.getBoundingClientRect()
      this.beginSkill(e.pointerId,e.timeStamp,{x:b.left+b.width/2,y:b.top+b.height/2})
      if (this.skill?.owner === e.pointerId) e.currentTarget.setPointerCapture(e.pointerId)
    }
    const g = this.skill
    if (!g?.pad || g.owner !== e.pointerId) return
    const x = e.clientX-g.pad.x, y = e.clientY-g.pad.y
    g.outside = Math.hypot(x,y)>12
    if (g.outside) g.angle = Math.atan2(y,x)
    if (e.type === 'pointerup') this.finishSkill(e.timeStamp)
    else this.refresh()
  }

  private cancelPointer = (e:PointerEvent) => {
    if (e.pointerType === 'mouse') {
      if (this.skill?.owner === 'right') this.endSkill()
    }
    if (this.skill?.owner === e.pointerId) this.endSkill()
    if (this.press?.id === e.pointerId) this.cancelPress()
    if (this.stick?.id === e.pointerId) this.releaseStick()
    this.refresh()
  }

  private assisted(point:{x:number,y:number},drag=false) {
    return this.assist ? snap(this.match!,point,renderInfo(this.canvas.current!).unitPx,drag) : point
  }

  private cancelPress() {
    if (!this.press) return
    window.clearTimeout(this.press.timer)
    this.aimAngle = this.press.original
    this.press = null
  }

  private shoot(tap=true,drag=false) {
    const ship = this.match!.ships[0]
    const gun = SHIP_SPECS[ship.cls].gun
    if (!gun || ship.reload !== 0 || !ship.alive) return
    const { angle } = this.getAim()
    const point = { x: ship.x + gun.range * Math.cos(angle), y: ship.y + gun.range * Math.sin(angle) }
    this.pending.fireAt = tap ? aimPoint(this.match!,0,autoTarget(this.match!,0)) ?? point
      : drag ? this.assisted(point,true) : point
  }

  private preview(held: boolean) {
    const p = this.press
    if (!p) return
    if (Math.hypot(p.x - p.originX, p.y - p.originY) >= 12) p.dragged = true
    p.aiming = p.aiming || held || p.dragged
    const x = p.x - p.cx, y = p.y - p.cy
    const outside = Math.hypot(x, y) >= 16
    if (outside) p.leftZone = true
    p.cancel = p.dragged && p.leftZone && !outside
    if (p.dragged && outside) p.preview = Math.atan2(y, x)
  }

  private firePointer = (e: PointerEvent<HTMLButtonElement>) => {
    const { clientX: x, clientY: y, pointerId: id } = e
    if (e.type === 'pointerdown') {
      e.preventDefault()
      if (this.press || e.button !== 0) return
      this.root.current?.focus({ preventScroll: true })
      e.currentTarget.setPointerCapture(id)
      const box = e.currentTarget.getBoundingClientRect()
      this.press = { id, x, y, originX: x, originY: y, start: e.timeStamp,
        cx: box.left + box.width / 2, cy: box.top + box.height / 2,
        aiming: false, dragged: false, cancel: false, leftZone: false, original: this.aimAngle, preview: this.aimAngle,
        timer: window.setTimeout(() => { this.preview(true); this.refresh() }, 200) }
      this.preview(false)
    } else {
      const p = this.press
      if (!p || p.id !== id) return
      if (e.type === 'lostpointercapture') this.cancelPress()
      else {
        p.x = x
        p.y = y
        this.preview(e.timeStamp - p.start >= 200)
        if (e.type === 'pointerup') {
          this.cancelPress()
          if (!p.cancel) {
            if (p.aiming) this.aimAngle = p.preview
            this.shoot(!p.aiming,p.dragged)
          }
        }
      }
    }
    this.refresh()
  }

  private touchControls() {
    const { special, gun } = SHIP_SPECS[this.ship]
    const player = this.match!.ships[0]
    const stick = this.stick
    const ready = special ? 1 - player.specialCd / SPECIAL_COOLDOWN[special] : 0
    return <>
      <button className={styles.pause} data-action="pause" onClick={this.pause}>{copy.pause}</button>
      {!this.watching && player.alive && gun && <>
        <div className={styles.stick} data-touch-joystick data-dodge="false" data-gear={this.requestedGear} data-pressed={!!stick}
          onPointerDown={this.steer} onPointerMove={this.steer}
          onLostPointerCapture={e => { if (e.pointerId === this.stick?.id) this.releaseStick() }}
          onPointerUp={e => { if (e.pointerId === this.stick?.id) this.releaseStick() }}>
          <StickMarks />
          <span key={this.requestedGear} data-touch-knob
            style={{ transform: stick ? `translate(${stick.x}px, ${stick.y}px)` : undefined }} />
        </div>
        <button className={styles.fire} data-touch-fire data-dodge="false" aria-label={copy.touch.fire}
          data-ready={player.reload === 0} data-aiming={!!this.press?.aiming} data-pressed={!!this.press}
          onPointerDown={this.firePointer} onPointerMove={this.firePointer}
          onPointerUp={this.firePointer} onLostPointerCapture={this.firePointer}
          onClick={e => { if (!e.detail) this.shoot() }}>
          <Dial pressed={!!this.press} flash={!this.motion.matches && (this.match!.tick-this.readyAt)*DT < .25} kind="fire" progress={1 - player.reload / gun.reload} />
        </button>
        {(special === 'torpedo' || special === 'radar') &&
          <button className={styles.special} data-touch-special data-dodge="false" aria-label={copy.hud.specials[special]}
            data-pressed={!!this.skill?.pad} data-ready={player.specialCd === 0}
            onPointerDown={this.skillPad} onPointerMove={this.skillPad} onPointerUp={this.skillPad}>
            <span data-touch-face aria-hidden="true" />
            <Dial kind={special} pressed={!!this.skill?.pad} flash={!this.motion.matches && !player.specialCd && (this.match!.tick-this.skillReadyAt)*DT < .25} progress={ready} />
          </button>}
      </>}
    </>
  }

  private aim = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!this.playable) return
    const moving = e.type === 'pointermove'
    // A layout-triggered move can look like a left release without any mouse input.
    if (e.pointerType === 'mouse' && moving && e.button === 0 && e.buttons === 0) return
    const box = e.currentTarget.getBoundingClientRect()
    const local = {x:e.clientX-box.left,y:e.clientY-box.top}
    if (e.pointerType === 'touch' && this.mode !== 'touch') {
      this.mode = 'touch'
      this.refresh()
    }
    let fire = e.type === 'pointerdown' && e.button === 0
    if (e.type === 'pointerdown') {
      e.preventDefault()
      this.root.current?.focus({preventScroll:true})
    }
    if (e.pointerType === 'mouse') {
      if (!moving || this.mousePosition?.x !== e.clientX || this.mousePosition.y !== e.clientY) {
        this.mousePosition = { x: e.clientX, y: e.clientY }
        this.lastMouse = performance.now()
        this.mode = 'mouse'
      }
      const inside = local.x >= 0 && local.x < box.width && local.y >= 0 && local.y < box.height
      this.cursor = inside ? local : null
      if (inside) this.lastInside = local

      // Chorded button changes arrive as moves on the same pointer.
      if (moving) fire = e.button === 0 && !!(e.buttons & 1)
      if (e.button === 2) {
        if (e.type === 'pointerdown' || (moving && (e.buttons & 2))) {
          e.currentTarget.setPointerCapture(e.pointerId)
          this.beginSkill('right',e.timeStamp)
        } else if (this.skill?.owner === 'right') {
          this.finishSkill(e.timeStamp)
        }
      }
      if (this.frozen || !moving) this.refresh()
    }
    if (fire) {
      const x = local.x*WORLD_W/box.width, y = local.y*WORLD_H/box.height
      const ship = this.match!.ships[0]
      if (e.pointerType === 'touch') {
        this.aimAngle = Math.atan2(y-ship.y,x-ship.x)
        this.paint()
        if (ship.reload) return
      }
      this.pending.fireAt = this.assisted({x,y})
    }
  }

  private plaque = createRef<HTMLDivElement>()
  private footer = createRef<HTMLDivElement>()
  private content = createRef<HTMLDivElement>()
  private measure = () => {
    const footer = this.footer.current, content = this.content.current
    if (!footer || !content) return
    if (!this.touch.matches) footer.parentElement!.style.scrollPaddingBottom = footer.getBoundingClientRect().height+'px'
    else footer.dataset.more = String(content.scrollHeight-content.scrollTop-content.clientHeight>4)
  }

  private keys(plaque=false) {
    return labels.rows.map(({keys,label}) => {
      const skill = keys.length > 1
      if (skill && plaque && this.ship === 'BB') return null
      return <span key={label}><kbd>{keys[0]}</kbd>{skill && <>{plaque ? ` ${labels.slash} ` : labels.slash}<kbd>{keys[1]}</kbd></>} {skill && plaque && this.ship !== 'BB' ? labels[this.ship] : label}{' '}</span>
    })
  }

  private menu() {
    const records = this.records
    return <section className={styles.panel + ' ' + styles.menu}>
      <h2>{this.props.title}</h2>
      <div className={styles.content} ref={this.content} onScroll={this.measure}>
      <div className={styles.columns}>
        <section>
          <h3>{copy.chooseShip}</h3>
          {(['DD','CA','BB'] as const).map(cls =>
            <button key={cls} data-ship={cls} aria-pressed={this.ship === cls} onClick={() => {
              this.ship = cls
              if (!canComplete(validTeammates(cls), this.slots)) this.slots = randomSlots(cls)
              this.refresh()
            }}>
              <b>{copy.ships[cls].name} / {SHIP_SPECS[cls].points}</b>
              <span>{copy.ships[cls].description}</span>
            </button>)}
        </section>
        <Teammates ship={this.ship} slots={this.slots} change={slots => {
          this.slots = slots
          this.refresh()
        }} />
      </div>
      <div className={styles.row}>
        <h3>{copy.difficulty}</h3>
        {(['ladder','recruit','officer','veteran'] as const).map(level =>
          <button key={level} data-difficulty={level} aria-pressed={this.difficulty === level}
            onClick={() => { this.difficulty = level; this.refresh() }}>{copy.difficulties[level]}</button>)}
        <button aria-label={labels.assist} aria-pressed={this.assist} onClick={() => {
          this.assist = !this.assist
          try { localStorage.setItem(assistKey, this.assist ? 'on' : 'off') }
          catch { /* Keep the current choice in memory. */ }
          this.refresh()
        }}>{labels.assist} {this.assist ? labels.on : labels.off}</button>
        {this.difficulty === 'ladder'  && <p>{copy.ladderHint}</p>}
      </div>
      <div className={styles.row}>
        <span data-record="streak">{copy.records.streak} <b>{records.streak}</b></span>
        <span data-record="best-streak">{copy.records.bestStreak} <b>{records.bestStreak}</b></span>
        <span data-record="best-score">{copy.records.bestScore} <b>{records.bestScore}</b></span>
        <p>{copy.records.note}</p>
        <button data-action="reset-records" onClick={() => { this.save(parseRecords(null)); this.refresh() }}>
          {copy.records.reset}
        </button>
      </div>
      {this.touch.matches && <p>{copy.touchHelp}</p>}
      </div>
      <div className={styles.footer} ref={this.footer}>
      {this.touch.matches ? <span className={styles.more}>{labels.more}</span> :
        <div className={styles.keys} role="group" aria-label={copy.help}>{this.keys()}</div>}
      <div className={styles.actions}>
        <button data-action="start" disabled={this.slots.includes(null)} onClick={() => this.start(false)}>{copy.start}</button>
        <button data-action="watch" onClick={() => this.start(true)}>{copy.watch}</button>
      </div>
      </div>
    </section>
  }

  private overlay(s: MatchState) {
    if (this.phase === 'playing') return <>
      <div className={styles.hud}>
        <span>{copy.hud.time} <b data-hud="time">{clock(s.timeLeft)}</b></span>
        {!this.watching && <>
          <span>{copy.hud.score} <b data-hud="score">{scoreFor(s)}</b></span>
          <span>{copy.hud.streak} <b data-hud="streak">{this.records.streak}</b></span>
        </>}
      </div>
      <FleetHud ships={s.ships} scene={this.scene!} />
      {this.touch.matches ? this.touchControls() : !this.watching &&
        <p className={styles.hint} data-focus-hint>{copy.focusHint}</p>}
    </>
    if (this.phase === 'paused') return <section className={styles.panel} data-pause>
      <h2>{copy.paused}</h2>
      <div className={styles.actions}>
        <button data-action="resume" onClick={() => this.transition('playing')}>{copy.resume}</button>
        <button data-action="quit" onClick={() => this.transition('menu')}>{copy.quit}</button>
      </div>
    </section>
    const result = results[s.result!.winner]
    const { shotsFired, shotsHit, playerDamage, playerSinks } = s.stats
    return <section className={styles.panel} data-over data-result={result}>
      <h2>{this.watching ? watchResults[result] : copy.results[result]}</h2>
      {this.newRecord && <strong data-new-record>{copy.newRecord}</strong>}
      {!this.watching && <div className={styles.stats}>
        <span>{copy.stats.sinks}<b data-stat="sinks">{playerSinks.length}</b></span>
        <span>{copy.stats.damage}<b data-stat="damage">{Math.floor(playerDamage)}</b></span>
        <span>{copy.stats.accuracy}<b data-stat="accuracy">{shotsFired ? Math.round(100 * shotsHit / shotsFired) + '%' : '—'}</b></span>
        <span>{copy.stats.score}<b data-stat="score">{scoreFor(s)}</b></span>
      </div>}
      <div className={styles.actions}>
        <button data-action="play-again" onClick={() => this.start(this.watching)}>{copy.playAgain}</button>
        <button data-action="change-ship" onClick={() => this.transition('menu')}>{copy.changeShip}</button>
      </div>
    </section>
  }

  render() {
    const game = <div data-fullscreen={this.fullscreen} ref={this.root} className={styles.game} tabIndex={0} data-naval-game
      data-engine={ENGINE_MARKER} data-phase={this.phase} data-touch={this.touch.matches}
      data-reduced-motion={this.motion.matches} data-tick={this.match?.tick ?? 0}
      data-difficulty={this.match?.difficulty ?? this.level}
      onKeyDown={this.key} onKeyUp={this.key} onBlur={this.clear}
      onPointerCancel={this.cancelPointer} onLostPointerCapture={this.cancelPointer}
      onPointerDownCapture={e => {
        if (this.phase === 'menu') this.mode = 'keyboard'
        if (e.pointerType === 'touch') { this.mode = 'touch'; this.refresh() }
      }} onKeyDownCapture={() => { if (this.phase === 'menu') this.mode = 'keyboard' }}>
      <canvas ref={this.attachCanvas} data-naval-canvas role="img" aria-label={copy.canvasLabel}
        hidden={!this.match} onPointerDown={this.aim} onPointerMove={this.aim} onPointerUp={this.aim}
        style={{cursor:this.playable && this.mode === 'mouse' ? 'none':'auto'}}
        onContextMenu={e => { if (this.playable) e.preventDefault() }}
        onPointerLeave={e => { if (e.pointerType === 'mouse') { this.cursor = null; this.refresh() } }} />
      {this.phase === 'rotate' ? <section data-rotate-hint className={styles.panel}>
        <h2>{copy.rotate}</h2>
        {!this.match && <button data-action="watch" onClick={() => this.start(true)}>{copy.watch}</button>}
      </section> : this.match ? this.overlay(this.match) : this.menu()}
      {this.match?.ships[0].alive && !this.watching && this.mode !== 'touch' &&
        (this.phase === 'playing' || this.phase === 'paused') &&
        <div className={styles.plaque} role="group" aria-label={copy.help} ref={this.plaque}>{this.keys(true)}</div>}
      {this.portrait && (this.phase === 'rotate' || this.watching) &&
        <div className={styles.banner}>
          <span aria-hidden="true">{labels.alertMark}</span>
          {labels.banner}
          <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="6" y="2" width="12" height="20" rx="3"/><path d="M10 18h4"/></svg>
        </div>}
    </div>
    return this.fullscreen ? createPortal(game, document.body) : game
  }
}
