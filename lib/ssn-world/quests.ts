import * as THREE from 'three'
import type { Live } from '../ssn-live/client'
import { brewCoffee, type Coffee } from './coffee'
import { directory } from './directory'
import { createGuide, createPetals, noticeBoard } from './guide'
import { isNumber, recall, remember } from './memory'
import { DOOR, GOOD, roomsOf, Semester, SEMESTERS, type Result } from './semester'
import type { Player, Stage, System, Tag } from './stage'
import { Wayfinder } from './wayfinding'

export type { Result, Semester } from './semester'

/** Moving further than this in one go means they didn't walk. */
const JUMP = 25
/** Milliseconds a frame spent learning the ground, until it is all known. */
const SURVEY = 1.6

export type Quests = System & {
  /** The semester being run, or null while just wandering. */
  readonly run: Semester | null
  /** The last finished semester, until it is dismissed. */
  readonly result: Result | null
  /** Which semester comes next, counting from 0. */
  readonly next: number
  readonly coffee: Pick<Coffee, 'found' | 'total' | 'spots'>
  /** Knows the ground. `fork` it to find a way of your own. */
  readonly ways: Wayfinder
  begin: () => void
  drop: () => void
  dismiss: () => void
}

/** Attendance runs and things to find. */
export function createQuests(stage: Stage, live: Live): Quests {
  const { bus, player } = stage
  const ways = new Wayfinder(stage.ground)
  const guide = createGuide(stage, ways)
  const petals = createPetals(stage)
  const spots = directory(stage.campus)
  const rooms = roomsOf(spots)
  const { at: BOARD, pin } = noticeBoard(stage)
  const last = new THREE.Vector3().copy(player.position)
  const tag: Tag = { text: '', at: new THREE.Vector3(), kind: 'goal', reach: 5000 }
  const sign: Tag = { text: 'time table', at: new THREE.Vector3(BOARD[0], stage.ground.heightAt(...BOARD) + 2.7, BOARD[1]), kind: 'place', reach: 45 }

  let run: Semester | null = null
  let result: Result | null = null
  let next = recall('semester', 0, isNumber) % SEMESTERS.length
  let hadSlip = false
  /** Set once the player has been walking since the run began, so the flight in doesn't count as a jump. */
  let settled = false
  /** Walked here by "walk there", which stops at the door. Going in is up to the player. */
  let brought = false

  const postTimetable = () => pin(`semester ${next + 1}`, SEMESTERS[next].map(([subject, room]) => `${subject} · ${rooms[room].name}`), 'minimum attendance 75%. no excuses')
  /** Lettering it takes a moment, so it goes up in the first frame rather than along with everything else here. */
  let posted = false

  const coffee = brewCoffee(stage, spots, (id, found) => {
    bus.emit('pickup', { id, found, total: coffee.total })
    bus.emit('say', found === coffee.total
      ? { text: 'twelve coffees. the clock tower has been given a tumbler. you will not sleep', tone: 'good' }
      : { text: `filter coffee, ${found} of ${coffee.total}`, tone: 'good' })
    live.submit('coffee', found)
  })

  const drop = () => {
    run = null
    guide.aim(null)
  }
  const begin = () => {
    result = null
    hadSlip = false
    settled = player.enabled
    last.copy(player.position)
    if (stage.air.hour >= 20 || stage.air.hour < 6) bus.emit('say', { text: 'classes at this hour. it can only be an arrear' })
    run = new Semester(next, rooms, {
      say: (text, tone) => bus.emit('say', { text, tone }),
      ring: () => bus.emit('bell'),
      aim(at) {
        ways.aim(at)
        guide.aim(at)
        tag.at.set(at[0], stage.ground.heightAt(...at) + 3.2, at[1])
        return ways.distance(player.position.x, player.position.z)
      },
    })
  }
  const finish = (done: Result) => {
    drop()
    result = done
    next = (next + 1) % SEMESTERS.length
    remember('semester', next)
    postTimetable()
    if (done.attendance >= GOOD) petals.throw()
    if (done.score === null) return
    if (done.score < recall('best', Infinity, isNumber)) remember('best', done.score)
    live.submit('attendance', done.score)
  }
  const start = { text: '', distance: 0, run: begin }
  const goIn = { text: '', distance: 0.4, run() { brought = false } }

  const follow = (delta: number) => {
    if (!run || !player.enabled) return
    const { x, z } = player.position
    if (settled && Math.hypot(x - last.x, z - last.z) > JUMP) run.jumped()
    settled = true
    last.copy(player.position)
    const away = Math.hypot(tag.at.x - x, tag.at.z - z)
    if ((player as Player & { journey?: object | null }).journey) brought = true
    else if (away >= DOOR) brought = false
    const waiting = brought && away < DOOR && (run.phase === 'go' || run.phase === 'late')
    if (waiting) {
      goIn.text = `attend ${run.subject}`
      stage.offer(goIn)
    }
    run.tick(delta, waiting ? DOOR : away)
    if (run.slip && !hadSlip) petals.throw()
    hadSlip = run.slip
    if (run.result) return finish(run.result)
    const busy = run.phase !== 'break'
    guide.show(busy)
    if (!busy) return
    guide.update(delta)
    tag.text = `${run.room.name} · ${Math.round(away)} m`
    stage.tags.push(tag)
  }

  return {
    get run() { return run },
    get result() { return result },
    get next() { return next },
    coffee, ways, begin, drop,
    dismiss() {
      result = null
    },
    update(delta) {
      if (!posted) {
        posted = true
        postTimetable()
      }
      if (!ways.ready) ways.survey(SURVEY)
      follow(delta)
      petals.update(delta)
      coffee.update()
      if (run || !player.enabled) return
      stage.tags.push(sign)
      const away = Math.hypot(BOARD[0] - player.position.x, BOARD[1] - player.position.z)
      if (away > 4.5) return
      start.text = `attend semester ${next + 1}`
      start.distance = away
      stage.offer(start)
    },
  }
}
