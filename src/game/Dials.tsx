import { useId } from 'react'
import styles from './game.module.css'

// A1 glass: fixed CSS pixel strokes on the 88px fire and 52px special faces.
export function Dial({kind,progress,pressed,flash}: {
  kind:'fire'|'torpedo'|'radar',progress:number,pressed:boolean,flash:boolean
}) {
  const id = useId(), r = kind === 'fire' ? 44 : 26
  const acc = 'var(--acc, #9fe3ff)'
  const cool = progress < 1
  return <svg className={styles.dial} aria-hidden="true" viewBox={[-r,-r,r*2,r*2].join(' ')}
    fill="none" stroke={acc} strokeLinecap="round" style={{overflow:'visible'}}>
    <defs>
      <radialGradient id={id+'f'} cy=".28" r=".8">
        <stop stopColor="#1E4262" stopOpacity={pressed?.75:.62}/>
        <stop offset="1" stopColor="#0B1726" stopOpacity={pressed?.8:.62}/>
      </radialGradient>
      <radialGradient id={id+'v'}>
        <stop offset=".74" stopOpacity="0"/><stop offset="1" stopOpacity=".38"/>
      </radialGradient>
      <linearGradient id={id+'h'}>
        <stop stopColor="#EEF4FA" stopOpacity="0"/><stop offset=".5" stopColor="#EEF4FA" stopOpacity=".6"/>
        <stop offset="1" stopColor="#EEF4FA" stopOpacity="0"/>
      </linearGradient>
    </defs>
    <circle r={r} fill={'url(#'+id+'f)'} stroke="none"/>
    <circle r={r-.5} fill={'url(#'+id+'v)'} stroke="none"/>
    <path d={`M${-r*.62} ${-r*.62}A${r*.88} ${r*.88} 0 0 1 ${r*.62} ${-r*.62}`} stroke={'url(#'+id+'h)'} strokeWidth="1.2"/>
    <circle r={r} opacity=".28"/>
    {progress > 0 && <circle r={r} strokeWidth="2" transform="rotate(-90)" strokeDasharray={progress*2*Math.PI*r+' 400'}/>}
    {flash && <circle r={r+3} strokeWidth="1.5" opacity=".55"/>}
    <g strokeWidth="2" stroke={cool?'#A9BFD3':acc} opacity={cool?.42:1}>
      {kind==='fire' ? <>
        <circle r="13"/><path d="M0-20v13M0 7v13M-20 0h13M7 0h13"/>
      </> : kind==='radar' ? <>
        <circle r="14"/><circle r="7"/><path d="M0 0V-14A14 14 0 0 1 12 -7Z" fill="currentColor" fillOpacity=".3"/>
      </> : <path d="M-12 4L4-12M-8 8L8-8M-4 12L12-4"/>}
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
