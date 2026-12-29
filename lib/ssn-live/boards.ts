/** Today's best ten on each board. A day is a day in Chennai. */
import { believable, BELIEVABLE, BOARDS, type Board, type Score } from './protocol'

type Row = Score & { key: string }
export type BoardsState = { day: number; rows: Record<Board, Row[]> }

const SHOWN = 10
const CHENNAI = 5.5 * 3_600_000

export const chennaiDay = (now: number) => Math.floor((now + CHENNAI) / 86_400_000)
const blank = (day: number): BoardsState => ({ day, rows: { attendance: [], cricket: [], football: [], coffee: [] } })

export class Boards {
  private state: BoardsState

  constructor(now: number, saved?: BoardsState) {
    this.state = saved ?? blank(chennaiDay(now))
  }

  /** The place it earned, 0 being the best today, or -1. One row a visitor; an earlier equal score stays ahead. */
  submit(board: Board, score: Score & { key: string }, now: number) {
    this.turn(now)
    if (!believable(board, score.value)) return -1
    const beats = (a: number, b: number) => (BELIEVABLE[board].lowerWins ? a < b : a > b)
    const rows = this.state.rows[board]
    const own = rows.findIndex(row => row.key === score.key)
    if (own >= 0 && !beats(score.value, rows[own].value)) return -1
    if (own >= 0) rows.splice(own, 1)
    const at = rows.findIndex(row => beats(score.value, row.value))
    const place = at < 0 ? rows.length : at
    if (place >= SHOWN) return -1
    rows.splice(place, 0, { key: score.key, name: score.name, look: score.look, value: score.value })
    rows.length = Math.min(rows.length, SHOWN)
    return place
  }

  top(board: Board, now: number): Score[] {
    this.turn(now)
    return this.state.rows[board].map(({ name, look, value }) => ({ name, look, value }))
  }

  save() {
    return this.state
  }

  private turn(now: number) {
    const day = chennaiDay(now)
    // Never backwards: a clock put back a minute at midnight shouldn't wipe the boards.
    if (day > this.state.day) this.state = blank(day)
  }
}

export const isBoard = (value: string): value is Board => (BOARDS as readonly string[]).includes(value)
