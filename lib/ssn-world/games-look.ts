import * as THREE from 'three'
import { EDGE } from './games-bots'
import { along, BENDS, beside, holds, LAP, PACE, PRIX, ROUND_FLAGS, spotAt } from './games-prix'
import { FLAG, has, isBot, type Round, type Row } from './games-round'
import { carrierOf, COURSE, decoys, FLAGS, START, timetable, Troop, type Land } from './games-rules'
import { RINGS, type Ring, type Scene, type Thing } from './games-scene'
import type { Stage, Tag } from './stage'
import type { Point } from './types'

type Spot = { x: number; z: number }
type Looking = {
  stage: Stage
  scene: Scene
  land: Land
  now: () => number
  me: () => number
  placeOf: (name: number) => (Spot & { yaw: number }) | null
  nameOf: (name: number) => string
  /** The monkeys that count, when this page is the one counting. */
  troop: () => Troop | null
}

const GUISES: readonly Thing[] = ['bin', 'hedge', 'stone ball']
/** What each game will want drawn, so it can be made while people are still gathering. */
export const NEEDS: Record<Round['game'], readonly Thing[]> = {
  lock: ['arrow', 'lock'], hide: [...GUISES, 'arrow'], race: ['flag', 'arrow'], panic: ['arrow'], dance: [], monkey: ['monkey', 'snack', 'arrow'], prix: ['flag', 'arch', 'arrow', 'way on', 'slow down', 'left bend', 'right bend'],
}
const MARKER = 4.4
/** Where the arch stands. */
const LINE = spotAt(0)
/** The arrows on the road: how far apart, and how many of them are ahead of you at once. */
const APART = LAP / Math.round(LAP / 9)
const ARROWS = 9
/** The boards at the bends, on the outside, each turned to whoever is coming. */
const BOARDS = BENDS.flatMap(({ from, to, turn }) => {
  const count = Math.max(1, Math.round((to - from) / 7))
  return Array.from({ length: count + 1 }, (_, i) => {
    const at = from + ((to - from) * i) / count
    const [x, z] = beside(at, Math.sign(turn) * 6.2)
    return { x, z, yaw: spotAt(at - 12).yaw, thing: turn > 0 ? 'left bend' as const : 'right bend' as const }
  })
})

/** What the games look like from here. Rules and scores live elsewhere: this only reads them. */
export function createLook({ stage, scene, land, now, me, placeOf, nameOf, troop }: Looking) {
  const { player } = stage
  const rings: Ring[] = []
  const spare: Ring[] = Array.from({ length: RINGS }, () => ({ x: 0, z: 0, radius: 0, bright: 0 }))
  const goal: Tag = { text: '', at: new THREE.Vector3(), kind: 'goal', reach: 900 }
  let told = { away: -1, text: '' }
  /** People who are being things. */
  const unseen = new Set<string>()
  const hiding = new Set<number>()
  /** Things standing about in hide and seek, worked out once a round. */
  let things: { id: number; list: ReturnType<typeof decoys> } = { id: -1, list: [] }
  /** Our own monkeys, when somebody else is counting. */
  let mine: { id: number; troop: Troop } | null = null
  let room: { key: number; name: string; at: Spot } = { key: -1, name: '', at: { x: 0, z: 0 } }

  const ring = (x: number, z: number, radius: number, bright: number) => {
    const next = spare[rings.length]
    if (!next) return
    next.x = x
    next.z = z
    next.radius = radius
    next.bright = bright
    rings.push(next)
  }
  const height = (x: number, z: number) => stage.ground.heightAt(x, z)
  const bob = (speed: number, by: number) => (stage.still ? 0 : Math.sin(stage.time * speed) * by)
  const spin = (speed: number) => (stage.still ? 0 : stage.time * speed)
  const above = (thing: Thing, { x, z }: Spot, up: number, scale = 1) => scene.put(thing, x, height(x, z) + up + bob(3, 0.05), z, spin(1.4), scale)
  /** The one place to be: an arrow over it, and its name on the screen however far off it is. */
  const mark = (x: number, z: number, text: string, up = MARKER) => {
    scene.put('arrow', x, height(x, z) + up + bob(2.6, 0.25), z, spin(1), 2.4)
    const away = Math.round(Math.hypot(x - player.position.x, z - player.position.z))
    if (away !== told.away || text !== told.text) {
      told = { away, text }
      goal.text = text ? `${text} · ${away} m` : `${away} m`
    }
    goal.at.set(x, height(x, z) + up + 1.7, z)
    stage.tags.push(goal)
  }
  /** Something breathing inside a bin gives itself away now and then, if you happen to be looking. */
  const fidget = (name: number) => {
    if (stage.still) return 1
    const t = (now() / 1000 + (name % 17) * 1.7) % 11
    return t < 1 ? 1 + Math.sin(t * 21) * 0.09 * (1 - t) : 1
  }

  const drawLock = (round: Round) => {
    for (const row of round.rows) {
      if (has(row, FLAG.gone) || row.name === me()) continue
      const body = placeOf(row.name)
      if (body && has(row, FLAG.it)) above('arrow', body, 2.75, 0.8)
      else if (body && has(row, FLAG.done)) above('lock', body, 2.6, 1.15)
    }
  }
  const drawHide = (round: Round) => {
    if (things.id !== round.seed) things = { id: round.seed, list: decoys(round) }
    for (const { x, z, kind } of things.list) scene.put(GUISES[kind], x, height(x, z), z, x * 3.1)
    for (const row of round.rows) {
      if (has(row, FLAG.gone)) continue
      const body = placeOf(row.name)
      if (!body) continue
      if (has(row, FLAG.it)) {
        if (row.name !== me()) above('arrow', body, 2.75, 0.8)
      } else if (has(row, FLAG.prop)) {
        // Turned to match the real ones, which don't look at anybody.
        scene.put(GUISES[row.a] ?? 'bin', body.x, height(body.x, body.z), body.z, body.x * 3.1, 1, fidget(row.name))
        if (row.name === me()) continue
        unseen.add(nameOf(row.name))
        hiding.add(isBot(row.name) ? row.name : row.name + 1)
      }
    }
  }
  /** A pair of flags either side of each point, seen from the one before it, and the arrow over the pair that is next. */
  const drawFlags = (course: readonly Point[], start: Point, next: number, last: boolean, under = false) => {
    for (let i = 0; i < course.length; i++) {
      const [x, z] = course[i]
      const [px, pz] = course[i - 1] ?? start
      const finish = i === course.length - 1
      const length = Math.hypot(x - px, z - pz)
      const [sx, sz] = [-(z - pz) / length, (x - px) / length]
      if (!(finish && under) && Math.hypot(x - player.position.x, z - player.position.z) < 260) for (let side = -1; side < 2; side += 2) {
        const [fx, fz] = [x + sx * side * FLAGS * 0.42, z + sz * side * FLAGS * 0.42]
        scene.put('flag', fx, height(fx, fz), fz, Math.atan2(sz * side, sx * side) + Math.PI, finish ? 1.3 : 1)
      }
      if (i === next) mark(x, z, finish && last ? 'the finish' : '', finish && under ? MARKER + 2.4 : MARKER)
    }
  }
  const nextOf = (own: Row | null) => (own && !has(own, FLAG.done) ? own.a : -1)
  const drawPrix = (own: Row | null) => {
    const next = nextOf(own)
    const { x, z, yaw } = LINE
    if (Math.hypot(x - player.position.x, z - player.position.z) < 260) scene.put('arch', x, height(x, z), z, yaw)
    for (const { x, z, yaw, thing } of BOARDS) if (Math.hypot(x - player.position.x, z - player.position.z) < 150 && !stage.ground.blocked(x, z)) scene.put(thing, x, height(x, z), z, yaw)
    if (next >= 0) {
      const first = Math.ceil((along(player.position.x, player.position.z) + 5) / APART)
      for (let i = first; i < first + ARROWS; i++) {
        const { x, z, yaw } = spotAt(i * APART)
        scene.put(holds(i * APART) < PACE.alone - 1.5 ? 'slow down' : 'way on', x, height(x, z) + 0.07, z, yaw)
      }
    }
    drawFlags(ROUND_FLAGS, ROUND_FLAGS[ROUND_FLAGS.length - 1], next < 0 ? -1 : next % ROUND_FLAGS.length, next === PRIX.length - 1, true)
  }
  const drawPanic = (round: Round, own: Row | null) => {
    const key = round.seed * 8 + round.a
    if (room.key !== key) {
      const { name, at: [x, z] } = land.rooms[timetable(round.seed, land)[round.a]]
      room = { key, name, at: { x, z } }
    }
    const { x, z } = room.at
    ring(x, z, 8, 1)
    if (own && !has(own, FLAG.done) && !round.b) mark(x, z, room.name)
  }
  const drawMonkeys = (round: Round, delta: number) => {
    const carrier = carrierOf(round)
    const body = carrier && placeOf(carrier.name)
    let pack = troop()
    if (!pack) {
      if (mine?.id !== round.seed) mine = { id: round.seed, troop: new Troop(land, round.seed) }
      pack = mine.troop
      if (round.phase === 'play') {
        const thief = pack.step(delta, body)
        if (thief) pack.fed(thief)
      }
    }
    for (const one of pack.monkeys) {
      if (Math.hypot(one.x - stage.camera.position.x, one.z - stage.camera.position.z) > 130) continue
      const hop = one.hop ? Math.abs(Math.sin(one.hop * 1.7)) : 0
      scene.put('monkey', one.x, height(one.x, one.z) + hop * 0.32, one.z, one.yaw, 1.25, 1 + (hop - 0.4) * 0.16, -hop * 0.45)
    }
    const [fx, fz] = land.feast
    ring(fx, fz, 9, 1)
    if (!body || !carrier) return
    if (carrier.name === me()) mark(fx, fz, 'deliver it here')
    if (carrier.name === me() && player.view === 'first') {
      // In your own hand it sits low and to the right, where you can worry about it.
      const [sin, cos] = [Math.sin(player.yaw), Math.cos(player.yaw)]
      scene.put('snack', body.x - sin * 0.7 + cos * 0.36, player.position.y + player.lift + 1.2, body.z - cos * 0.7 - sin * 0.36, player.yaw, 0.36 + round.b * 0.045)
    } else above('snack', body, 2.35, 1.2 + round.b * 0.2)
  }

  return {
    ring,
    unseen: unseen as ReadonlySet<string>,
    hiding: hiding as ReadonlySet<number>,
    begin() {
      rings.length = 0
      unseen.clear()
      hiding.clear()
      scene.begin()
    },
    draw(round: Round, own: Row | null, delta: number) {
      const edge = EDGE[round.game]
      if (round.phase !== 'play' && round.phase !== 'ready') return
      if (edge) ring(edge.at[0], edge.at[1], edge.radius, 1)
      switch (round.game) {
        case 'lock': return drawLock(round)
        case 'hide': return drawHide(round)
        case 'race': return drawFlags(COURSE, START, nextOf(own), true)
        case 'prix': return drawPrix(own)
        case 'panic': return drawPanic(round, own)
        case 'monkey': return drawMonkeys(round, delta)
        case 'dance': return ring(land.stage[0], land.stage[1], 4.6, 1)
      }
    },
    end() {
      scene.rings(rings)
      scene.end()
    },
  }
}
