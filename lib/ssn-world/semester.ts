import { find, type Spot } from './directory'
import type { Point } from './types'

/** The rules of an attendance run. No three.js and no DOM, so a script can play it. */

/** `at` is just outside the way in. */
export type Room = { name: string; at: Point }

/** Where each class is if the map doesn't say. Normally the map does, and these are replaced by `roomsOf`. */
const ROOMS = {
  cse: { name: 'cse', at: [62, 153] },
  it: { name: 'it', at: [1, 153] },
  annexe: { name: 'cse annexe', at: [31, 90] },
  ece: { name: 'ece', at: [0, 183] },
  eee: { name: 'eee', at: [-98, 365] },
  civil: { name: 'civil', at: [16, 369] },
  bme: { name: 'biomedical', at: [153, 372] },
  chemical: { name: 'chemical', at: [40, 369] },
  mech: { name: 'mechanical', at: [-264, 57] },
  admin: { name: 'admin', at: [-137, 104] },
  cdc: { name: 'cdc', at: [-62, 107] },
  library: { name: 'central library', at: [-42, 172.4] },
  hall: { name: 'main auditorium', at: [375, -24] },
  field: { name: 'football ground', at: [-574, 3] },
  lawn: { name: 'the big lawn', at: [-148, 147] },
  steps: { name: 'the tower steps', at: [-28, -16] },
  theatre: { name: 'open-air theatre', at: [120, 127] },
} satisfies Record<string, Room>
export type RoomId = keyof typeof ROOMS
export type Rooms = Record<RoomId, Room>

/** The rooms as they stand on this map, a step outside each door. */
export function roomsOf(spots: readonly Spot[]): Rooms {
  const rooms: Rooms = { ...ROOMS } as Rooms
  for (const id of Object.keys(ROOMS) as RoomId[]) {
    const spot = find(spots, id)
    if (spot) rooms[id] = { name: spot.label, at: [spot.door[0] + spot.face[0] * 2, spot.door[1] + spot.face[1] * 2] }
  }
  return rooms
}

type Lesson = readonly [subject: string, room: RoomId]

/** Eight semesters of five classes. Each day zigzags across campus, because of course it does. */
export const SEMESTERS: readonly (readonly Lesson[])[] = [
  [['maths 1', 'annexe'], ['physics lab', 'ece'], ['workshop', 'mech'], ['basics of python', 'it'], ['orientation, again', 'hall']],
  [['maths 2', 'cdc'], ['circuits', 'eee'], ['fee receipt', 'admin'], ['c programming', 'cse'], ['engineering drawing', 'mech']],
  [['dsa', 'it'], ['pt hour', 'field'], ['bonafide certificate', 'admin'], ['digital logic', 'ece'], ['free hour', 'lawn']],
  [['dbms', 'cse'], ['environmental science', 'civil'], ['probability', 'annexe'], ['operating systems', 'it'], ['guest lecture', 'hall']],
  [['computer networks', 'annexe'], ['signals', 'ece'], ['open elective', 'chemical'], ['theory of computation', 'cse'], ['lanterns at instincts', 'steps']],
  [['compilers', 'cse'], ['scholarship form', 'admin'], ['culturals rehearsal', 'theatre'], ['biology for engineers', 'bme'], ['mini project review', 'cdc']],
  [['aptitude training', 'cdc'], ['ethics', 'bme'], ['fee receipt, again', 'admin'], ['cloud lab', 'annexe'], ['pre placement talk', 'hall']],
  [['project review', 'it'], ['no dues form', 'eee'], ['library books, overdue', 'library'], ['group photo', 'steps'], ['farewell', 'hall']],
]

export const PASS = 75
export const GOOD = 90
/** Seconds after the limit when the door is still, just about, open. */
export const GRACE = 12
/** Close enough to count as being in the room. */
export const DOOR = 7
/** Board times are scaled to a semester of this many metres, so one that starts nearer isn't worth more. */
export const STANDARD = 1500

const START = 75
const CALL = 3.4
const BREAK = 4.2
/** A brisk jog for the first class and close to a run by the fifth. Flat out is 10.5 m/s on foot, 13 on a cycle. */
const PACE = [6.4, 6.8, 7.2, 7.6, 8]

export type Mark = 'present' | 'late' | 'absent' | 'od'
type Tone = 'good' | 'bad' | 'plain'

const LINES: Record<Mark | 'proxy' | 'early', string[]> = {
  early: ['present, and early. nobody will believe you', 'early. the fan is all yours', 'before the professor. suspicious', 'first in. you may choose the last bench'],
  present: ['present', 'present. nobody looked up', 'you made it. the projector did not', 'present. so is the attendance sheet, briefly', 'marked. you may now sleep'],
  late: ['late. stand outside for a bit, then sit', 'late. marked present, with a look', 'late. the door was closing, so was the register', 'late. a monkey has your seat'],
  absent: ['absent. your name was called twice', 'absent. someone tried to answer for you', 'absent. the register is closed', 'absent. last seen following a peacock'],
  od: ['od slip used. officially you were elsewhere'],
  proxy: ['appeared out of nowhere. that is a proxy, so absent'],
}

const verdictFor = (attendance: number, semester: number) => {
  if (attendance >= 100) return 'full attendance. are you all right?'
  if (attendance >= GOOD) return 'od approved. the hod knows your name, for good reasons.'
  if (attendance >= PASS) return semester === 7 ? 'cleared. collect your degree from the admin block, after lunch.' : 'eligible to write the exam. nobody asked for more.'
  if (attendance >= 65) return 'condonation form. two copies, parent signature, passport photo.'
  return 'detained. same class next year, same seat.'
}

export type Result = {
  semester: number
  attendance: number
  /** Running time in milliseconds, without the breaks. */
  time: number
  metres: number
  marks: Mark[]
  verdict: string
  /** What goes on the board, or null when attendance was too low to count. */
  score: number | null
}

export type Phase = 'call' | 'go' | 'late' | 'break' | 'done'

export type Told = {
  say: (text: string, tone: Tone) => void
  ring: () => void
  /** Points the way to the next room and says how far it is on foot. */
  aim: (at: Point) => number
}

/** One semester, from the first bell to the result card. Call `tick` every frame. */
export class Semester {
  phase: Phase = 'call'
  /** Which of the five classes this is. */
  index = -1
  attendance = START
  left = 0
  limit = 0
  marks: Mark[] = []
  /** An on-duty slip: covers one missed class. Yours the first time you pass 90. */
  slip = false
  result: Result | null = null
  private earned = false
  private warned = false
  /** Jumped between classes: the next one is already lost. */
  private caught = false
  private wait = 0
  private time = 0
  private metres = 0
  private lessons: readonly Lesson[]

  constructor(readonly number: number, private rooms: Rooms, private told: Told, private random = Math.random) {
    this.lessons = SEMESTERS[number % SEMESTERS.length]
    this.call()
  }

  get subject() {
    return this.lessons[this.index][0]
  }

  get room() {
    return this.rooms[this.lessons[this.index][1]]
  }

  get short() {
    return this.attendance < PASS
  }

  private pick(kind: keyof typeof LINES) {
    return LINES[kind][Math.floor(this.random() * LINES[kind].length)]
  }

  private call() {
    this.index++
    this.phase = 'call'
    this.wait = CALL
    const metres = this.told.aim(this.room.at)
    const far = Number.isFinite(metres) ? metres : 400
    this.metres += far
    this.limit = Math.max(20, Math.ceil((far / PACE[this.index] + 8) / 5) * 5)
    this.left = this.limit
    this.told.ring()
    this.told.say(`${this.subject}, ${this.room.name}, ${this.limit} seconds`, 'plain')
  }

  private mark(mark: Mark, line: string) {
    const change = { present: 5, late: 1, od: 0, absent: -8 }[mark] + (mark === 'present' && this.left > this.limit * 0.4 ? 2 : 0)
    this.attendance = Math.max(0, Math.min(100, this.attendance + change))
    this.marks.push(mark)
    // The call counts too, so a class next door is no bargain.
    this.time += this.limit - this.left + CALL
    this.told.say(line, mark === 'absent' ? 'bad' : mark === 'present' ? 'good' : 'plain')
    this.phase = 'break'
    this.wait = BREAK
  }

  /** What follows from the new number, said once the mark itself has been read. */
  private consequences() {
    if (this.attendance > GOOD && !this.earned && this.index < 4) {
      this.earned = this.slip = true
      this.told.say('above 90. here is an od slip, good for one missed class', 'good')
    } else if (this.short && !this.warned) {
      this.warned = true
      this.told.say('short of attendance. your parents have been informed, and nobody will hold the door', 'bad')
    } else if (!this.short) this.warned = false
  }

  private miss(kind: 'absent' | 'proxy') {
    this.left = -GRACE
    if (this.slip && kind === 'absent') {
      this.slip = false
      this.mark('od', this.pick('od'))
    } else this.mark('absent', this.pick(kind))
  }

  /** The player turned up somewhere without covering the ground in between. */
  jumped() {
    if (this.phase === 'break') this.caught = true
    else if (this.phase !== 'done') this.miss('proxy')
  }

  /** `away` is how far the player is from the door, in a straight line. */
  tick(delta: number, away: number) {
    if (this.phase === 'done') return
    if (this.phase === 'call' || this.phase === 'break') {
      const before = this.wait
      this.wait -= delta
      if (this.phase === 'break' && before > BREAK - 2 && this.wait <= BREAK - 2) this.consequences()
      if (this.wait > 0) return
      if (this.phase === 'call') {
        this.phase = 'go'
        if (this.caught) {
          this.caught = false
          this.miss('proxy')
        }
      }
      else if (this.index < this.lessons.length - 1) this.call()
      else this.finish()
      return
    }
    if (away < DOOR) {
      if (this.phase === 'late') this.mark('late', this.pick('late'))
      else {
        const early = this.left > this.limit * 0.4
        this.mark('present', this.pick(early ? 'early' : 'present'))
      }
      return
    }
    this.left -= delta
    if (this.left <= 0 && this.phase === 'go') {
      // Nobody holds the door for someone who is already short.
      if (this.short) return this.miss('absent')
      this.phase = 'late'
      this.told.say('attendance is being taken. run', 'plain')
    }
    if (this.left <= -GRACE) this.miss('absent')
  }

  private finish() {
    this.phase = 'done'
    const time = Math.round(this.time * 1000)
    this.result = {
      semester: this.number, attendance: this.attendance, time, metres: Math.round(this.metres), marks: this.marks,
      verdict: verdictFor(this.attendance, this.number % SEMESTERS.length),
      score: this.short ? null : Math.round((time * STANDARD) / Math.max(1, this.metres)),
    }
  }
}
