import type { InSteps } from './bit-by-bit'
import { createCricketMatch } from './cricket-match'
import { createBrush } from './figures'
import { createLamp } from './fixtures'
import { createFootballMatch } from './football-match'
import { createHoopsMatch } from './hoops-match'
import { isNumber, recall, remember } from './memory'
import { createGaze, createInput, type Game, type Scoreline, type Tools } from './play'
import type { Stage, System } from './stage'

export type { Scoreline } from './play'

export type Sports = System & {
  /** The game being played, or null when there isn't one. Safe to read every frame. */
  readonly current: Scoreline | null
  /** This visitor's best scores, kept between visits. */
  readonly best: Readonly<Record<Scoreline['game'], number>>
  /** Called once with the score when a full over or all five shots are done. Never called with 0. Returns a way to stop listening. */
  onScore: (handler: (board: 'cricket' | 'football', value: number) => void) => () => void
  /** Walks away from whatever is being played, without a word. Nothing happens when nothing is. */
  leave: () => void
}

/** The most each game can give, so a tampered store can't show nonsense. */
const MOST: Record<Scoreline['game'], number> = { cricket: 36, football: 10, hoops: 999 }

const readBest = (game: Scoreline['game']) => Math.max(0, Math.min(MOST[game], Math.floor(recall(`best-${game}`, 0, isNumber))))

/** Cricket, football and a bit of basketball, a little at a time. */
export function* startSports(stage: Stage): InSteps<Sports> {
  const best = { cricket: readBest('cricket'), football: readBest('football'), hoops: readBest('hoops') }
  const handlers = new Set<(board: 'cricket' | 'football', value: number) => void>()
  const brush = createBrush(stage.scene, stage.tier === 'low', 12, 24)
  const games: Game[] = []
  const lamp = createLamp(stage.scene)
  const lamps = { cricket: lamp, football: stage.tier === 'low' ? lamp : createLamp(stage.scene) }
  const input = createInput(stage, (from, ago, touch) => games.some(game => game.press(from, ago, touch)), kept => games.forEach(game => game.release(kept)))
  const gaze = createGaze(stage)

  const tools: Tools = {
    stage, brush, input, gaze, lamps,
    best: board => best[board],
    record(board, value) {
      if (value > best[board]) {
        best[board] = value
        remember(`best-${board}`, value)
      }
      if (board !== 'hoops' && value > 0) handlers.forEach(handler => handler(board, value))
    },
  }
  yield
  games.push(yield* createCricketMatch(tools))
  games.push(yield* createFootballMatch(tools))
  games.push(createHoopsMatch(tools))
  yield
  const current = () => {
    for (const game of games) if (game.current) return game.current
    return null
  }

  const hidden = () => {
    if (document.hidden) games.forEach(game => game.leave())
  }
  document.addEventListener('visibilitychange', hidden)

  return {
    best,
    get current() { return current() },
    leave() {
      for (const game of games) if (game.current) game.leave()
    },
    onScore(handler) {
      handlers.add(handler)
      return () => void handlers.delete(handler)
    },
    update(delta) {
      input.tick()
      gaze.update(delta)
      brush.clear()
      lamps.cricket.begin()
      lamps.football.begin()
      for (const game of games) game.update(delta)
      gaze.zoom(games[0].current ? 0.78 : 1, delta)
      brush.flush()
    },
    dispose() {
      document.removeEventListener('visibilitychange', hidden)
      games.forEach(game => game.leave())
      gaze.reset()
      input.dispose()
      handlers.clear()
    },
  }
}
