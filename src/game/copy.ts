const help = 'W/S throttle · A/D rudder · Click to fire · J auto-aim · U or right-click special · Esc to pause'
export const controlsCopy = {
  alertMark: '!', slash: '/',
  assist: 'Aim assist', on: 'On', off: 'Off',
  more: 'Scroll for more ↓', banner: 'Watch only. Turn your phone sideways to play.',
  DD: 'torpedoes (tap: auto-aim)', CA: 'radar pulse',
  rows: help.split(' · ').map(part => {
    const words = part.replace(' to ', ' ').split(' ')
    const label = words.pop()!
    return { label, keys: words.join(' ').replace('right-click', 'Right-click').split(' or ') }
  }),
}

export const GAME_COPY = {
  chooseShip: 'Choose your ship',
  ships: {
    DD: { name: 'Destroyer', description: 'Fast and fragile. Carries torpedoes.' },
    CA: { name: 'Cruiser', description: 'Balanced, with a radar pulse.' },
    BB: { name: 'Battleship', description: 'Slow and tough, with long-range guns.' },
    CV: { name: 'Carrier', description: 'Sends bombers to the last place an enemy was seen.' },
    SS: { name: 'Submarine', description: 'Hard to spot. Fires a pair of torpedoes up close.' },
  },
  chooseTeammates: 'Choose your teammates',
  teammateSlot: 'Teammate',
  randomTeammates: 'Random',
  clearTeammates: 'Clear',
  points: 'Points',
  teammatesHint: 'Pick three. The fleet must add up to 12 points.',
  difficulty: 'Difficulty',
  difficulties: { ladder: 'Ladder', recruit: 'Recruit', officer: 'Officer', veteran: 'Veteran' },
  ladderHint: 'Each win sends a tougher fleet.',
  start: 'Set sail',
  watch: 'Watch a match',
  records: {
    bestStreak: 'Best streak', bestScore: 'Best score', streak: 'Current streak',
    note: 'Saved only in your own browser.', reset: 'Reset',
  },
  hud: { time: 'Time', score: 'Score', streak: 'Streak', guns: 'Guns', speed: 'Speed',
    gears: ['R', '0', '1/2', 'Full'],
    specials: { torpedo: 'Torpedoes', radar: 'Radar pulse' } },
  help, controls: controlsCopy,
  touch: { fire: 'Fire' },
  touchHelp: 'Left stick to steer · Fire button: tap to auto-aim, hold to aim · Small button for special',
  focusHint: 'Click the radar to take the helm.',
  pause: 'Pause',
  paused: 'Paused',
  resume: 'Continue',
  quit: 'Back to menu',
  results: { win: 'Victory', loss: 'Defeat', draw: 'Draw' },
  end: { watchWin: 'Green fleet wins', watchLoss: 'Red fleet wins', watchDraw: 'Draw' },
  stats: { sinks: 'Sunk', damage: 'Damage', accuracy: 'Accuracy', score: 'Score' },
  newRecord: 'New record!',
  playAgain: 'Play again',
  changeShip: 'Change ship',
  rotate: 'Turn your phone sideways to play.',
  canvasLabel: 'Naval battle on a radar screen',
  sunk: 'SUNK',
  classes: { DD: 'DD', CA: 'CA', BB: 'BB', CV: 'CV', SS: 'SS' },
} as const
