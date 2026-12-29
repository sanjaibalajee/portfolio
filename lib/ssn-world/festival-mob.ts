import * as THREE from 'three'
import { awayFrom, chance, type Maker } from './festival-kit'
import { hand } from './games-keepsakes-tasks'
import { ACT } from './people-acts'
import { TOWER } from './places'
import type { Tag } from './stage'

/** The routine, in seconds from the start: everyone does the same thing at once, which is the whole trick. */
const ROUTINE: [number, number][] = [[0, ACT.shuffle], [22, ACT.clap], [30, ACT.dance], [48, ACT.kuthu], [66, ACT.shuffle], [78, ACT.clap], [84, ACT.kuthu], [104, ACT.point], [110, ACT.none]]
const COUNTS = ['five', 'six', 'seven', 'eight']
const OVER = 110
/** Seconds between one person joining and the next. */
const JOIN = 1.5

/** People standing about far too casually, then not, then as if nothing had happened. */
export const mobShow: Maker = ({ stage, troupe, of }, event) => {
  const { bus, player } = stage
  const [cx, cz] = event.at
  const count = of(9, 16, 25)
  const wide = Math.ceil(Math.sqrt(count * 1.6))
  const actors = troupe.hire(count, event.seed % 9000)
  // By the tower they face outwards, to where people walk. On the lawn, anywhere will do.
  const [ox, oz] = [cx - TOWER[0], cz - TOWER[1]]
  const front = Math.hypot(ox, oz) < 60 ? Math.atan2(-ox, -oz) : (event.seed % 628) / 100
  const [sin, cos] = [Math.sin(front), Math.cos(front)]
  const places = actors.map((_, i) => {
    const row = Math.floor(i / wide)
    const across = (i % wide) - (Math.min(wide, count - row * wide) - 1) / 2
    const [side, back] = [across * 1.35, (row - 1) * 1.5]
    return { x: cx + cos * side + sin * back, z: cz - sin * side + cos * back }
  })
  const idle = [ACT.phone, ACT.folded, ACT.chat, ACT.pocket, ACT.call, ACT.hips]
  actors.forEach((actor, i) => {
    const turn = chance(event.seed % 1000 + i) * Math.PI * 2
    const r = 5 + chance(i * 7.7) * 5
    const [x, z] = [cx + Math.cos(turn) * r, cz + Math.sin(turn) * r]
    const spot = stage.ground.blocked(x, z) ? places[i] : { x, z }
    actor.tx = spot.x
    actor.tz = spot.z
    // They drift in from a little way off.
    actor.x = spot.x + Math.cos(turn) * 9
    actor.z = spot.z + Math.sin(turn) * 9
    actor.face = turn + chance(i) * 6
    actor.act = idle[i % idle.length]
  })
  const call: Tag = { text: '', at: new THREE.Vector3(), kind: 'person', reach: 70 }
  let joined = 0
  let over = false
  let inside = 0
  return {
    update(delta, at) {
      if (at >= OVER) {
        if (over) return
        over = true
        troupe.leave(actors)
        actors.forEach((actor, i) => {
          const turn = chance(i * 3.3) * Math.PI * 2
          actor.tx = actor.x + Math.cos(turn) * 16
          actor.tz = actor.z + Math.sin(turn) * 16
          actor.pace = 1.3
          actor.face = null
          actor.act = i % 2 ? ACT.phone : ACT.none
        })
        if (at < OVER + 5) {
          if (awayFrom(stage, cx, cz) < 90) bus.emit('crowd', { mood: 'cheer' })
          if (awayFrom(stage, cx, cz) < 60) bus.emit('say', { text: 'and that was that. nobody knows anything about it.' })
        }
        return
      }
      if (at < 0) return
      const now = Math.min(actors.length, 1 + Math.floor(Math.max(0, at - 3) / JOIN))
      let step: number = ACT.none
      for (let i = 0; i < ROUTINE.length && at >= ROUTINE[i][0]; i++) step = ROUTINE[i][1]
      for (let i = 0; i < now; i++) {
        const actor = actors[i]
        if (i >= joined) {
          actor.tx = places[i].x
          actor.tz = places[i].z
          actor.pace = 2.6
          // One seed for all of them keeps every arm in time.
          actor.seed = 0.5
        }
        actor.face = front
        actor.act = step
      }
      joined = Math.max(joined, now)
      // No speaker was brought, so somebody has to count.
      const beat = Math.floor(at * 2)
      if (beat % 16 < 4 && at < OVER - 8) {
        const lead = actors[0]
        if (lead) {
          call.text = COUNTS[beat % 16]
          call.at.set(lead.x, 2.25, lead.z)
          stage.tags.push(call)
        }
      }
      if (awayFrom(stage, cx, cz) < 7 && player.enabled) {
        inside += delta
        if (inside > 14) hand(stage, 'mob', 'you are in it now. somebody has put a wristband on you.')
      }
    },
    dispose() {
      troupe.leave(actors)
    },
  }
}
