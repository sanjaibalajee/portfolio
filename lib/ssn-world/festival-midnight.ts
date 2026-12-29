import * as THREE from 'three'
import { awayFrom, chance, taking, type Kit, type Maker } from './festival-kit'
import { release, scatter } from './festival-lanterns'
import { hand } from './games-keepsakes-tasks'
import { AVENUE } from './landmark-terrace'
import { ACT } from './people-acts'
import { TOWER } from './places'
import type { Tag } from './stage'

const WAITING = [ACT.chat, ACT.phone, ACT.laugh, ACT.folded, ACT.point, ACT.none]
const PARTY = [ACT.dance, ACT.kuthu, ACT.cheer, ACT.kuthu, ACT.phone, ACT.clap]
const WATCHING = [ACT.watch, ACT.point, ACT.phone, ACT.chat, ACT.clap, ACT.watch]
const SOAKED = [ACT.kuthu, ACT.dance, ACT.cheer, ACT.kuthu, ACT.shuffle]
const COLOURS = ['#ffa630', '#ff5a48', '#38cfb0', '#b06cff', '#ffcf6a', '#5c92ff', '#ff62a4']

/** Slow lights a long way behind the trees, never two at once, never a flash. The same ones for everybody. */
function lights({ stage, bursts }: Kit, seed: number, from: number, to: number) {
  bursts.prepare('light')
  // Someone who prefers less motion gets fewer of them.
  const gap = stage.still ? 6.5 : 2.6
  let last = -1
  const [ax, az] = AVENUE
  return (at: number) => {
    const next = Math.floor((at - from) / gap)
    if (at < from || at > to || next === last) return
    last = next
    if (chance(next * 1.7 + (seed % 50)) < 0.18) return
    const [side, back, up] = [(chance(next * 2.3 + (seed % 70)) - 0.5) * 190, 150 + chance(next * 3.1) * 70, 58 + chance(next * 4.7) * 42]
    bursts.light(TOWER[0] - ax * back - az * side, up, TOWER[1] - az * back + ax * side, COLOURS[Math.floor(chance(next * 5.9) * COLOURS.length)], 24 + chance(next * 6.1) * 14)
  }
}

/** The last fifteen minutes of the year by the clock tower, and the first twelve of the next. */
export const midnightShow: Maker = (kit, event) => {
  const { stage, of } = kit
  const { bus, player } = stage
  const show = release(kit, event.seed, { count: of(170, 330, 460), people: of(16, 32, 52), first: 0.45, spread: 260 })
  const sky = lights(kit, event.seed, 1.5, stage.still ? 200 : 330)
  const count: Tag = { text: '', at: new THREE.Vector3(TOWER[0], 30.5, TOWER[1]), kind: 'goal', reach: 500 }
  const length = (event.to - event.from) / 1000
  let rang = false
  let gone = false
  return {
    update(delta, at) {
      show.update(delta, at, at > 0 && at < length)
      if (at < 0 && at > -10) {
        count.text = String(Math.ceil(-at))
        stage.tags.push(count)
      } else if (at >= 0 && at < 40) {
        count.text = 'happy new year'
        stage.tags.push(count)
      } else if (at < 0 && at > -600) {
        const left = Math.ceil(-at / 60)
        count.text = left > 1 ? `${left} minutes` : 'one minute'
        stage.tags.push(count)
      }
      if (at > 0 && !rang) {
        rang = true
        if (at < 8) {
          bus.emit('bell')
          bus.emit('crowd', { mood: 'cheer' })
        }
      }
      if (at > 0 && at < length && player.enabled) hand(stage, 'page', 'you were here for it. have the last page of the calendar.')
      if (at < -14) taking(show.actors, WAITING, at, 5, 31)
      else if (at > 14 && at < 210) taking(show.actors, PARTY, at, 3, 19)
      if (at > length && !gone) {
        gone = true
        kit.troupe.leave(show.actors)
        scatter(show.actors)
      }
      sky(at)
    },
    dispose: show.dispose,
  }
}

/** Eight minutes of the same slow lights on the evenings of deepavali. */
export const lightsShow: Maker = (kit, event) => {
  const { stage, troupe, of } = kit
  const length = (event.to - event.from) / 1000
  const sky = lights(kit, event.seed, 0, length - 8)
  const actors = troupe.hire(of(6, 10, 16), event.seed % 9000)
  const facing = Math.atan2(AVENUE[0], AVENUE[1])
  actors.forEach((actor, i) => {
    const [out, side] = [33 + chance(i * 2.2) * 6, (i % 2 ? 1 : -1) * (4.5 + chance(i * 3.3) * 11)]
    actor.x = actor.tx = TOWER[0] + AVENUE[0] * out - AVENUE[1] * side
    actor.z = actor.tz = TOWER[1] + AVENUE[1] * out + AVENUE[0] * side
    actor.yaw = actor.face = facing + (chance(i) - 0.5) * 0.8
  })
  return {
    update(_, at) {
      sky(at)
      taking(actors, WATCHING, at, 7, 17)
    },
    dispose: () => troupe.leave(actors),
  }
}

/** Real rain in Chennai, and some people who have stopped pretending to mind. */
export const rainShow: Maker = (kit, event) => {
  const { stage, troupe, of } = kit
  const [cx, cz] = event.at
  const actors = troupe.hire(of(7, 14, 22), event.seed % 9000)
  const dry = 2
  actors.forEach((actor, i) => {
    const turn = (i / actors.length) * Math.PI * 2
    const r = i < dry ? 7.5 : 1.5 + chance(i * 3.1) * 4.5
    actor.tx = cx + Math.cos(turn) * r
    actor.tz = cz + Math.sin(turn) * r
    actor.x = actor.tx + Math.cos(turn) * 8
    actor.z = actor.tz + Math.sin(turn) * 8
    actor.pace = 2.8
    actor.face = i < dry ? Math.atan2(actor.tx - cx, actor.tz - cz) : turn
    actor.umbrella = i < dry ? 1 : 0
  })
  const stop = stage.bus.on('emote', () => {
    if (stage.air.rain > 0.25 && awayFrom(stage, cx, cz) < 16) hand(stage, 'hanky', 'soaked through. somebody lends you a handkerchief, also soaked.')
  })
  let leaving = false
  return {
    update(delta, at) {
      if (at * 1000 > event.to - event.from) {
        if (leaving) return
        leaving = true
        troupe.leave(actors)
        actors.forEach((actor, i) => {
          actor.tx = cx + Math.cos(i * 2.4) * 20
          actor.tz = cz + Math.sin(i * 2.4) * 20
        })
        return
      }
      taking(actors, SOAKED, at, 2.7, 9)
      for (let i = 0; i < actors.length; i++) {
        const actor = actors[i]
        if (i < dry) actor.act = ACT.folded
        // Turning slowly on the spot: there is no routine for this.
        else if (actor.face !== null && !stage.still) actor.face += delta * 0.36 * (i % 2 ? 1 : -1)
      }
    },
    dispose() {
      stop()
      troupe.leave(actors)
    },
  }
}
