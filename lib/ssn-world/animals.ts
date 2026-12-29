import * as THREE from 'three'
import { startFliers } from './animals-air'
import { createBeasts, KINDS, NATURE, type Beast, type Home, type Kind } from './animals-ground'
import { beastMaterial, herd, shapeOf, type Herd } from './animals-shapes'
import type { InSteps } from './bit-by-bit'
import { GARDEN, GATE, GATE_FACING, TOWER } from './places'
import { STONE_BENCHES, type Seat } from './seats'
import { SHOPS } from './shop-spots'
import type { Prompt, Stage, System } from './stage'

const PETTED: Partial<Record<Kind, string[]>> = {
  dog: [
    'the dog accepts this',
    'good dog. it knew already',
    'tail speed: maximum',
    'you have been adopted for five minutes',
    'the dog expects a biscuit next time',
    'it has seen many batches come and go',
  ],
  cat: [
    'the cat allows it. briefly',
    'it was not asking',
    'purring, under protest',
    'you may go now',
  ],
}

/** The bench the macaques have taken over. Nobody else is sent to sit on it. */
export const PERCHES: readonly Seat[] = STONE_BENCHES.filter(seat => seat.where === 'lawn').slice(-1)

const DOGS: [number, number][] = [[-109, 134], [56, 168], [-8, -2], [716, 110], [318, 176], [150, 64], [-720, 80]]
const CATS: [number, number][] = [[-172, 152], [62, 150], [306, 160], [-80, -72]]
const SQUIRRELS: [number, number][] = [[GARDEN[0] + 9, GARDEN[1] + 7], [TOWER[0] - 44, TOWER[1] + 12], [GARDEN[0] - 12, GARDEN[1] - 6], [TOWER[0] + 30, TOWER[1] + 40], [110, 126], [GARDEN[0] + 4, GARDEN[1] - 14]]
const PEACOCKS: [number, number][] = [[GARDEN[0] + 26, GARDEN[1] - 10], [-700, 62]]
// Out past the gate, on the verge either side of the way in.
const COWS = [[29, 15], [33, 20], [25, 19], [30, 25]].map(([out, side]): [number, number] => [GATE[0] + GATE_FACING[0] * out - GATE_FACING[1] * side, GATE[1] + GATE_FACING[1] * out + GATE_FACING[0] * side])
const DRAWN: Record<Kind, number> = { dog: 1, cat: 1, cow: 1, macaque: 1, squirrel: 1.5, peacock: 1 }
/** Kinds that are up a tree after dark, and the ones that will not sit out in the rain. */
const ROOSTS = new Set<Kind>(['macaque', 'squirrel', 'peacock'])
const DRY = new Set<Kind>(['squirrel', 'cat'])

function homes(light: boolean): Home[] {
  const some = (kind: Kind, spots: [number, number][], few: number) => spots.slice(0, light ? few : spots.length).map(([x, z]): Home => ({ kind, x, z }))
  const troop: Home[] = []
  for (const seat of PERCHES) {
    // Two up on the bench and one on the grass in front of it.
    const [ax, az] = [Math.cos(seat.yaw), -Math.sin(seat.yaw)]
    troop.push({ kind: 'macaque', x: seat.x + ax * 0.5, z: seat.z + az * 0.5, perch: { height: seat.height, yaw: seat.yaw } })
    troop.push({ kind: 'macaque', x: seat.x - ax * 0.55, z: seat.z - az * 0.55, perch: { height: seat.height, yaw: seat.yaw + 0.5 } })
    troop.push({ kind: 'macaque', x: seat.x - Math.sin(seat.yaw) * 2.2, z: seat.z - Math.cos(seat.yaw) * 2.2 })
  }
  // And a few more keeping an eye on the snacks.
  const shop = SHOPS.find(one => one.id === 'rishabs') ?? SHOPS[0]
  if (!light) for (const [dx, dz] of [[7, 6], [9, 3.5], [6, 9]]) troop.push({ kind: 'macaque', x: shop.x + dx, z: shop.z + dz })
  return [...some('dog', DOGS, 3), ...some('cat', CATS, 2), ...some('cow', COWS, 3), ...troop, ...some('squirrel', SQUIRRELS, 3), ...some('peacock', PEACOCKS, 1)]
}

export type Animals = System & {
  /** True where an animal has a seat to itself, so nobody is sat down on top of it. */
  taken: (x: number, z: number) => boolean
  /** For tests and benches. */
  readonly beasts: readonly Beast[]
}

/** Campus dogs and cats, cows at the gate, macaques, squirrels, a peacock, and the birds and butterflies, a little at a time. */
export function* startAnimals(stage: Stage): InSteps<Animals> {
  const light = stage.tier === 'low'
  const { ground, player, camera } = stage
  // Roads near the gate, as short straight pieces, to keep the cows on the verge.
  const lanes: number[][] = []
  for (const road of stage.campus.roads) {
    for (let i = 1; i < road.line.length; i++) {
      const [[ax, az], [bx, bz]] = [road.line[i - 1], road.line[i]]
      if (Math.hypot((ax + bx) / 2 - GATE[0], (az + bz) / 2 - GATE[1]) < 160) lanes.push([ax, az, bx, bz, road.width / 2 + 2.5])
    }
  }
  const paved = (x: number, z: number) => lanes.some(([ax, az, bx, bz, wide]) => {
    const [dx, dz] = [bx - ax, bz - az]
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)))
    return Math.hypot(x - ax - dx * t, z - az - dz * t) < wide
  })
  const world = createBeasts({ solid: ground.isSolid, blocked: ground.blocked, paved }, homes(light))
  yield
  const fliers = yield* startFliers(stage)
  yield
  const material = beastMaterial()
  const dummy = new THREE.Object3D()
  const tint = new THREE.Color()
  const reach = light ? 80 : 170

  const herds = new Map<Kind, { herd: Herd; frame: number[]; coats: THREE.Color[]; count: number }>()
  for (const kind of KINDS) {
    const size = world.beasts.filter(one => one.kind === kind).length
    if (!size) continue
    const shape = shapeOf(kind, !light)
    herds.set(kind, { herd: herd(stage.scene, `animals-${kind}`, shape.geometry, material, size, !light && kind !== 'squirrel', ['aMove', 'aGait', 'aKind']), frame: shape.frame, coats: shape.coats.map(coat => new THREE.Color(coat)), count: 0 })
    yield
  }

  const prompts = new Map<Beast, Prompt>()
  const at = new THREE.Vector3()
  for (const one of world.beasts) {
    const lines = PETTED[one.kind]
    if (!lines) continue
    prompts.set(one, {
      text: `pet the ${one.kind}`, distance: 9,
      run: () => {
        world.pet(one)
        stage.bus.emit('say', { text: lines[Math.floor(Math.random() * lines.length)], tone: 'good' })
        if (one.kind === 'dog') stage.bus.emit('sound', { kind: 'woof', at: at.set(one.x, 0.4, one.z) })
      },
    })
  }

  const near = { px: 0, pz: 0, playerOn: true, riding: false, running: false, hour: 12, night: 0, rain: 0, still: false }
  const show = (one: Beast, hidden: number) => {
    const entry = herds.get(one.kind)
    if (!entry || hidden >= 1) return
    const { herd: { mesh, sets: [move, gait, kind] }, frame } = entry
    const i = entry.count++
    dummy.position.set(one.x, ground.heightAt(one.x, one.z) + one.up, one.z)
    dummy.rotation.set(0, one.yaw + Math.PI, 0, 'YXZ')
    dummy.scale.setScalar(one.size * DRAWN[one.kind] * (1 - hidden))
    dummy.updateMatrix()
    mesh.setMatrixAt(i, dummy.matrix)
    mesh.setColorAt(i, tint.copy(entry.coats[one.coat % entry.coats.length]))
    move.setXYZW(i, one.phase, one.swing, one.lie, one.wag)
    gait.setXYZW(i, NATURE[one.kind].bounds ? 0 : one.trot, one.sit, one.head, NATURE[one.kind].bounds ? Math.min(1, one.speed) : 0)
    kind.setXYZW(i, frame[0], frame[1], frame[2], frame[3])
  }

  return {
    beasts: world.beasts,
    taken: (x, z) => world.beasts.some(one => one.perch > 0 && Math.hypot(one.perchX - x, one.perchZ - z) < 1.1),
    update(delta) {
      const { air } = stage
      near.px = player.position.x
      near.pz = player.position.z
      near.playerOn = player.enabled
      near.riding = !!player.riding
      near.running = player.speed > 3.4
      near.hour = air.hour
      near.night = air.night
      near.rain = air.rain
      near.still = stage.still
      world.step(delta, near)
      for (const entry of herds.values()) entry.count = 0
      const [ex, ez] = [camera.position.x, camera.position.z]
      const dark = Math.max(0, Math.min(1, (air.night - 0.5) * 5))
      const wet = Math.max(0, Math.min(1, air.rain * 3 - 0.5))
      for (const one of world.beasts) {
        if (Math.hypot(one.x - ex, one.z - ez) > reach) continue
        show(one, Math.max(ROOSTS.has(one.kind) ? dark : 0, DRY.has(one.kind) ? wet : 0))
        const prompt = prompts.get(one)
        if (!prompt || !player.enabled || player.riding) continue
        const gap = Math.hypot(player.position.x - one.x, player.position.z - one.z)
        if (gap > 2.4) continue
        prompt.distance = gap
        stage.offer(prompt)
      }
      for (const entry of herds.values()) entry.herd.finish(entry.count)
      fliers.update(delta, reach)
    },
    dispose() {
      for (const { herd: one } of herds.values()) one.dispose()
      material.skin.dispose()
      material.depth.dispose()
      fliers.dispose()
    },
  }
}
