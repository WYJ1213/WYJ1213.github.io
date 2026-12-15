import type { CSSProperties } from 'react'
import styles from './game.module.css'

export function Dial({ kind, progress }: {
  kind: 'fire' | 'torpedo' | 'radar', progress: number
}) {
  const arc = Math.max(0, Math.min(1, progress)) * 2 * Math.PI * 44
  return <svg className={styles.dial} aria-hidden="true" viewBox="0 0 100 100"
    style={{ '--arc': arc } as CSSProperties} fill="none" stroke="currentColor" strokeWidth="3">
    <circle cx="50" cy="50" r="44" opacity=".2" />
    <circle className={styles.arc} cx="50" cy="50" r="44" transform="rotate(-90 50 50)" />
    <g strokeLinecap="round" strokeLinejoin="round">
      {kind === 'fire' ? <>
        <circle cx="50" cy="50" r="19" />
        <path d="M50 22v17m0 22v17M22 50h17m22 0h17" />
        <circle cx="50" cy="50" r="3" fill="currentColor" />
      </> : kind === 'radar' ? <>
        <circle cx="50" cy="50" r="26" />
        <circle cx="50" cy="50" r="14" />
        <path d="M50 50l19-19" />
        <circle cx="33" cy="43" r="3" fill="currentColor" />
      </> : <path strokeWidth="4" d="M38 54L60 32Q66 26 75 25Q74 34 68 40L46 62L32 68ZM41 59L26 74M31 51l-9 9M49 69l-9 9" />}
    </g>
  </svg>
}

export function StickMarks() {
  return <svg className={styles.dial} viewBox="-50 -50 100 100" aria-hidden="true"
    fill="none" stroke="currentColor">
    <circle r="35" strokeDasharray="3 4" opacity=".65" />
    <circle r="7.5" stroke="var(--signal)" strokeDasharray="2 2" />
    <path d="M0-46v7M0 46v-7M-46 0h7M46 0h-7" strokeWidth="2" />
  </svg>
}
