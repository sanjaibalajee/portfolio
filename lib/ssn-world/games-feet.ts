import type { Round } from './games-round'
import { beatAt, routineOf, tempoOf, TIMING, type Beat } from './games-rules'

/** Keeps count of one dancer's steps. No three.js and no DOM. */
export class Feet {
  score = 0
  /** Steps in a row, for the crowd. */
  streak = 0
  word = ''
  wordAt = -Infinity
  private done = new Map<number, number>()
  private round = -1

  /** Forgets the last dance when a new one starts. */
  follow(round: Round) {
    // Numbers come round again, so the routine counts too.
    const key = round.id * 65536 + round.seed
    if (key === this.round) return
    this.round = key
    this.score = this.streak = 0
    this.word = ''
    this.wordAt = -Infinity
    this.done.clear()
  }

  /** A button. Counts towards the nearest step of the routine that hasn't been danced yet. */
  press(round: Round, step: number, now: number) {
    this.follow(round)
    if (round.phase !== 'play') return 0
    const beat = beatAt(round, now)
    const second = 60 / tempoOf(round)
    let best: Beat | null = null
    let off: number = TIMING[TIMING.length - 1].within
    for (const each of routineOf(round.seed)) {
      const gap = Math.abs(each.beat - beat) * second
      if (gap > off || this.done.has(each.beat)) continue
      off = gap
      best = each
    }
    const good = best?.step === step ? TIMING.find(({ within }) => off <= within) : undefined
    const points = good?.points ?? 0
    // A wrong button uses the step up, so pressing all three at once is no help.
    if (best) this.done.set(best.beat, points)
    this.score += points
    this.streak = points ? this.streak + 1 : 0
    this.word = good?.word ?? (best ? 'other foot' : 'freestyle')
    this.wordAt = now
    return points
  }

  /** Points for one step: 0 for a miss, null while it can still be danced. */
  marked(beat: number) {
    return this.done.get(beat) ?? null
  }
}
