import { GAME_COPY as copy } from './copy'
import { generateLineup, SHIP_SPECS, SPECIAL_COOLDOWN, TEAM_BUDGET, validTeammates,
  type PlayerClass, type Ship, type ShipClass } from './engine'
import { SHP } from './icons'
import type { Scene } from './render'
import styles from './game.module.css'

export type Slots = (ShipClass | null)[]

export function randomSlots(ship: PlayerClass) {
  return generateLineup({ next: Math.random }, 'green', ship).slice(1)
}

export function canComplete(pool: ShipClass[][], slots: Slots) {
  return pool.some(row => {
    const remaining = [...row]
    return slots.every(cls => {
      if (!cls) return true
      const index = remaining.indexOf(cls)
      if (index < 0) return false
      remaining.splice(index, 1)
      return true
    })
  })
}

function Icon({ cls }: { cls: ShipClass }) {
  const { L, h, p } = SHP[cls]
  return <svg aria-hidden="true" width="16" height="32" viewBox="-8 -16 16 32" fill="currentColor">
    {p.map((poly, i) => <polygon key={i} points={poly.map(([u,v]) => [v*h, (.5-u)*L].join(',')).join(' ')} />)}
  </svg>
}

export function Teammates({ ship, slots, change }: {
  ship: PlayerClass, slots: Slots, change: (slots: Slots) => void
}) {
  const pool = validTeammates(ship)
  const points = slots.reduce<number>((n, cls) => n + (cls ? SHIP_SPECS[cls].points : 0), SHIP_SPECS[ship].points)
  return <section data-teammates className={styles.fleet}>
    <h3>{copy.chooseTeammates}</h3>
    <p>{copy.teammatesHint}</p>
    {slots.map((current, i) => <div key={i} data-teammate-slot={i+1} className={styles.slot}
      role="group" aria-label={copy.teammateSlot + ' ' + (i+1)}>
      <span>{copy.teammateSlot} {i+1}</span>
      {Object.values(copy.classes).map(cls => {
        const selected = current === cls
        const candidate = [...slots]
        candidate[i] = cls
        const info = copy.ships[cls]
        return <button key={cls} data-teammate-class={cls} aria-pressed={selected}
          aria-label={info.name} title={info.name + ' — ' + info.description}
          disabled={!canComplete(pool, candidate)}
          onClick={() => change(selected ? slots.map((v,k) => k === i ? null : v) : candidate)}>
          <Icon cls={cls} />{copy.classes[cls]} / {SHIP_SPECS[cls].points}
        </button>
      })}
    </div>)}
    <div className={styles.row}>
      <b data-teammate-points>{copy.points} {points} / {TEAM_BUDGET}</b>
      <button data-action="random-teammates" onClick={() => change(randomSlots(ship))}>{copy.randomTeammates}</button>
      <button data-action="clear-teammates" onClick={() => change(slots.map(() => null))}>{copy.clearTeammates}</button>
    </div>
  </section>
}

function Meter({ kind, label, value, ready = false, max = 100 }: {
  kind: 'hp-bar' | 'reload' | 'special', label: string, value: number, ready?: boolean, max?: number
}) {
  const now = Math.max(0, Math.min(max, Math.round(value)))
  return <div role="meter" aria-label={label} data-hud={kind} aria-valuemin={0} aria-valuemax={max}
    aria-valuenow={now} data-ready={ready} className={styles.meter}>
    <i style={{ width: now / max * 100 + '%' }} />
  </div>
}

export function FleetHud({ ships, scene }: { ships: Ship[], scene: Scene }) {
  const player = ships[0]
  const { maxHp, gun, special } = SHIP_SPECS[player.cls]
  const hp = Math.ceil(player.hp)
  const name = copy.ships[player.cls].name
  return <>
    {player.isPlayer && gun && <div data-hud="own" className={styles.own}>
      <b data-hud="own-class">{name}</b><span data-hud="hp">{hp} / {maxHp}</span>
      <Meter kind="hp-bar" label={name} value={hp} max={maxHp} />
      <div className={styles.gear} data-hud="gear" data-gear={player.gear}>
        {copy.hud.speed}
        {copy.hud.gears.map((label, n) => (
          <span key={n} data-gear-step={n} data-active={n === player.gear}>{label}</span>
        ))}
      </div>
      {copy.hud.guns}<Meter kind="reload" label={copy.hud.guns} value={(1-player.reload/gun.reload)*100} />
      {(special === 'torpedo' || special === 'radar') && <>
        {copy.hud.specials[special]}<Meter kind="special" ready={player.specialCd === 0} label={copy.hud.specials[special]}
          value={(1-player.specialCd/SPECIAL_COOLDOWN[special])*100} />
      </>}
    </div>}
    <div data-roster aria-hidden="true" className={styles.roster}>
      {ships.map(p => {
        const ratio = scene.rosterHp[p.id] ?? 1
        return <div key={p.id} data-roster-ship data-id={p.id} data-team={p.team}
          data-player={p.isPlayer} data-sunk={scene.sunk.has(p.id)} data-hp={(Math.round(ratio * 100) / 100).toFixed(2)}>
          <Icon cls={p.cls} />
          <div className={styles.meter}><i style={{ width: ratio * 100 + '%' }} /></div>
        </div>
      })}
    </div>
  </>
}
