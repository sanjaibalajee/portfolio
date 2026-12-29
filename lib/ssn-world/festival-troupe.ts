import * as THREE from 'three'
import { turnTo } from './festival-kit'
import { blankDraw, Figures, gait } from './figure'
import { ACT, freeLegs } from './people-acts'
import { someone, type Look } from './people-looks'
import type { Stage } from './stage'

/** One person in a show. Set where they should be and what they should be doing, and they see to the walking. */
export type Actor = {
  x: number; z: number; yaw: number
  /** Where they are heading. */
  tx: number; tz: number
  /** Which way to face once there, or null to stay as they are. */
  face: number | null
  /** Metres a second when they have somewhere to go. */
  pace: number
  /** One of ACT, done once they have arrived, or on the way too if it leaves the legs free. */
  act: number
  /** The same number for several people puts their dancing in step. */
  seed: number
  umbrella: number
  look: Look
  /** 1 when properly here; less while coming or going. */
  here: number
  leaving: boolean
  row: number
  phase: number; stride: number; doing: number; weight: number
}

export type Troupe = {
  /** Up to `count` people, fewer if the rest are busy elsewhere. They appear where you put them. */
  hire: (count: number, seed: number) => Actor[]
  /** Makes the figures ahead of time, so hiring is quick. False if it had to do so just now. */
  ready: () => boolean
  /** Whether they are there already. They go again after a few seconds of nobody needing them. */
  readonly made: boolean
  /** Call after changing somebody's `look`. */
  dress: (actor: Actor) => void
  /** They walk off, fading once they are `far` on their way. */
  leave: (actors: Actor[], instant?: boolean) => void
  update: (delta: number) => void
  dispose: () => void
  readonly busy: number
}

/** How close, in metres, one of these people comes to the player. */
const ROOM = 0.8

const ease = (rate: number, delta: number) => 1 - Math.exp(-rate * delta)

/** A small crowd of its own for the shows, made when first needed and put away again when nobody is on. */
export function createTroupe(stage: Stage): Troupe {
  const size = stage.tier === 'low' ? 22 : stage.tier === 'mid' ? 44 : 68
  let figures: Figures | null = null
  let idle = 0
  const actors: Actor[] = []
  const rows: number[] = Array.from({ length: size }, (_, i) => size - 1 - i)
  const draw = blankDraw()

  const move = (actor: Actor, delta: number) => {
    const [dx, dz] = [actor.tx - actor.x, actor.tz - actor.z]
    const away = Math.hypot(dx, dz)
    const step = Math.min(away, actor.pace * delta * Math.min(1, 0.25 + away))
    const walking = away > 0.06
    if (walking) {
      actor.x += (dx / away) * step
      actor.z += (dz / away) * step
      actor.yaw = turnTo(actor.yaw, Math.atan2(-dx, -dz), ease(7, delta))
    } else if (actor.face !== null) actor.yaw = turnTo(actor.yaw, actor.face, ease(5, delta))
    const length = walking && delta > 0 ? gait(step / delta) : 0
    actor.stride += (length - actor.stride) * ease(9, delta)
    if (actor.stride > 0.02) actor.phase = (actor.phase + step / Math.max(actor.stride, 0.3)) % 1
    const wanted = walking && !freeLegs(actor.act) ? ACT.none : actor.act
    if (actor.doing !== wanted) {
      actor.weight -= delta * 4
      if (actor.weight <= 0) {
        actor.weight = 0
        actor.doing = wanted
      }
    } else actor.weight = Math.min(1, actor.weight + delta * 3.5)
    actor.here = actor.leaving ? actor.here - delta / 1.2 * (away < 4 ? 1 : 0) : Math.min(1, actor.here + delta * 2)
  }

  /** Nobody walks through you: they give way, or go round. */
  const giveWay = (actor: Actor, delta: number) => {
    const { position: at, enabled, riding } = stage.player
    const [dx, dz] = [actor.x - at.x, actor.z - at.z]
    const near = Math.hypot(dx, dz)
    if (near >= ROOM || near < 0.01 || !enabled || riding) return
    actor.x = at.x + (dx / near) * ROOM
    actor.z = at.z + (dz / near) * ROOM
    if (Math.hypot(actor.tx - at.x, actor.tz - at.z) < ROOM + 0.1) {
      actor.tx = actor.x
      actor.tz = actor.z
    } else {
      actor.x -= (dz / near) * actor.pace * delta
      actor.z += (dx / near) * actor.pace * delta
    }
  }

  const ready = () => {
    idle = 0
    if (figures) return true
    figures = new Figures(stage.scene, size, stage.tier)
    return false
  }
  const drop = (actor: Actor) => {
    rows.push(actor.row)
    actors.splice(actors.indexOf(actor), 1)
  }

  return {
    get busy() {
      return actors.length
    },
    get made() {
      return figures !== null
    },
    ready,
    hire(count, seed) {
      ready()
      const hired: Actor[] = []
      // Those already on their way out make room at once.
      for (let i = actors.length - 1; i >= 0 && rows.length < count; i--) if (actors[i].leaving) drop(actors[i])
      for (let i = 0; i < count && rows.length; i++) {
        const row = rows.pop()!
        const look = someone('student', (seed + i * 37) % 9973)
        const own = ((seed + i * 61) % 997) / 997
        const actor: Actor = {
          x: 0, z: 0, yaw: 0, tx: 0, tz: 0, face: null, pace: 1.2 + own * 0.4, act: ACT.none, seed: own, umbrella: 0, look, here: 0, leaving: false,
          row, phase: own, stride: 0, doing: 0, weight: 0,
        }
        figures?.setLook(row, look)
        actors.push(actor)
        hired.push(actor)
      }
      return hired
    },
    dress: actor => figures?.setLook(actor.row, actor.look),
    leave(leaving, instant = false) {
      for (const actor of leaving) {
        if (!actors.includes(actor)) continue
        if (instant) drop(actor)
        else actor.leaving = true
      }
    },
    update(delta) {
      if (!figures) return
      figures.begin(stage.camera)
      for (let i = actors.length - 1; i >= 0; i--) {
        const actor = actors[i]
        move(actor, delta)
        giveWay(actor, delta)
        if (actor.leaving && actor.here <= 0) {
          drop(actor)
          continue
        }
        const y = stage.ground.heightAt(actor.x, actor.z)
        if (actor.here <= 0 || !figures.sees(actor.x, y, actor.z)) continue
        draw.x = actor.x
        draw.y = draw.ground = y
        draw.z = actor.z
        draw.yaw = actor.yaw
        draw.look = actor.row
        draw.seed = actor.seed
        draw.phase = actor.phase
        draw.stride = actor.stride
        draw.act = actor.doing
        draw.weight = THREE.MathUtils.smoothstep(actor.weight, 0, 1)
        draw.umbrella = actor.umbrella
        draw.scale = Math.min(1, 0.6 + actor.here * 0.4)
        figures.add(draw)
      }
      figures.end()
      idle = actors.length ? 0 : idle + delta
      if (idle > 5) {
        figures.dispose()
        figures = null
      }
    },
    dispose() {
      figures?.dispose()
      figures = null
      actors.length = 0
    },
  }
}
