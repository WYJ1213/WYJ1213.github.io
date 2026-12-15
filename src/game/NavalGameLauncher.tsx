'use client'

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactElement, type ReactNode } from 'react'

const subscribe = () => () => {}
const client = () => true
const server = () => false

function parse(search: string) {
  const query = new URLSearchParams(search)
  const ship = query.get('ship')
  const level = query.get('difficulty')
  const seed = query.get('seed')
  return {
    ship: ship === 'DD' || ship === 'CA' || ship === 'BB' ? ship : null,
    difficulty: level === 'recruit' || level === 'officer' || level === 'veteran' ? level : 'ladder',
    seed: seed && /^-?\d+$/.test(seed) && Number.isSafeInteger(+seed) ? +seed : undefined,
    watch: query.get('watch') === '1',
    debug: query.get('debug') === '1',
    launch: query.get('launch') === '1',
  } as const
}

export default function NavalGameLauncher({ title, launchLabel, children }: {
  title: string, launchLabel: string, children: ReactNode
}) {
  const mounted = useSyncExternalStore(subscribe, client, server)
  const frame = useRef<HTMLDivElement>(null)
  const focusMenu = useRef(false)
  const options = useRef<ReturnType<typeof parse>>({
    ship: null, difficulty: 'ladder', seed: undefined, watch: false, debug: false, launch: false,
  })
  const [game, setGame] = useState<ReactElement | null>(null)

  const launch = useCallback(async () => {
    const { default: Game } = await import('./NavalGame')
    setGame(<Game {...options.current} title={title} />)
  }, [title])

  useEffect(() => {
    if (process.env.NEXT_PUBLIC_NAVAL_TEST === '1') {
      options.current = parse(window.location.search)
      if (options.current.launch) void launch()
    }
  }, [launch])

  useEffect(() => {
    if (game && focusMenu.current) {
      frame.current?.querySelector<HTMLButtonElement>('[data-naval-game] button:enabled')?.focus({ preventScroll: true })
    }
  }, [game])

  return (
    <div ref={frame} className="game" data-game-frame data-launched={game ? 'true' : undefined}>
      <div aria-hidden="true" className="gscope"><i className="sw" /></div>
      {game ?? (
        <div className="gin">
          {children}
          {mounted ? (
            <button className="big" data-action="launch" onClick={event => {
              focusMenu.current = event.detail === 0
              void launch()
            }}>{launchLabel}</button>
          ) : <span className="big dim">{launchLabel}</span>}
        </div>
      )}
      {['tl', 'tr', 'bl', 'br'].map(corner => <i key={corner} className={'gc ' + corner} aria-hidden="true" />)}
    </div>
  )
}
