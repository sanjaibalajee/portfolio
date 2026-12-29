import * as THREE from 'three'
import { LAWN } from './festival-calendar'
import { AVATAR_PARTS } from '../ssn-live/avatar'
import { awayFrom, chance, createBin, painted, seenFrom, smooth, type Maker } from './festival-kit'
import { hand } from './games-keepsakes-tasks'
import { matter, Mould } from './landmark-kit'
import { ACT } from './people-acts'

const POWDER = ['#f0368a', '#ffc21a', '#2fb35a', '#7a4bd0', '#ff7a1c', '#22a9d8']
const TOPS = ['pink', 'yellow', 'green', 'purple', 'orange', 'sky'].map(name => (AVATAR_PARTS.topColour as readonly string[]).indexOf(name))
const HAIR = ['pink', 'blue'].map(name => (AVATAR_PARTS.hairColour as readonly string[]).indexOf(name))
/** Seconds between one handful and the next. */
const BEAT = 1.5
const ROOM = 13

/** A puff of powder that has come down on the grass: thick in the middle, a dusting at the edge. */
const splat = () => painted(128, 128, brush => {
  const dust = brush.createImageData(128, 128)
  for (let i = 0; i < 128 * 128; i++) {
    const [x, y] = [(i % 128) / 64 - 1, Math.floor(i / 128) / 64 - 1]
    const ragged = 0.78 + 0.16 * Math.sin(Math.atan2(y, x) * 5 + 1) + 0.1 * Math.sin(Math.atan2(y, x) * 11)
    const thick = 1 - Math.hypot(x, y) / ragged
    dust.data.set([255, 255, 255, thick > 0 && chance(i) < thick * 2.2 ? 90 + Math.min(1, thick * 1.8) * 140 : 0], i * 4)
  }
  brush.putImageData(dust, 0, 0)
})

/** Colours on the big lawn. Everybody gets some, and it all washes off. */
export const holiShow: Maker = (kit, event) => {
  const { stage, troupe, bursts, shared, of } = kit
  const { player, bus } = stage
  const bin = createBin(stage)
  const [cx, cz] = event.at
  const light = stage.tier === 'low'

  const mould = new Mould()
  const plates = 6
  for (let i = 0; i < plates; i++) {
    const turn = (i / plates) * Math.PI * 2
    const [x, z] = [cx + Math.cos(turn) * 4.6, cz + Math.sin(turn) * 4.6]
    for (const side of [-0.3, 0.3]) mould.box(x + side, 0, z, 0.06, 0.42, 0.4, '#7a5a38')
    mould.box(x, 0.42, z, 0.8, 0.05, 0.5, '#8f6c44')
    for (const side of [-0.19, 0.19]) {
      mould.lathe([[0.001, 0.47], [0.15, 0.475], [0.17, 0.5]], x + side, 0, z, '#c9a24a', 'plain', light ? 8 : 14)
      mould.lathe([[0.15, 0.49], [0.09, 0.56], [0.001, 0.61]], x + side, 0, z, POWDER[(i * 2 + (side > 0 ? 1 : 0)) % POWDER.length], 'plain', light ? 7 : 12)
    }
  }
  const buckets = [[cx + 9, cz + 2.4], [cx - 8.4, cz - 3.6]] as const
  for (const [x, z] of buckets) for (const [dx, colour] of [[0, '#2b6fc2'], [0.55, '#c23a30']] as const) {
    mould.lathe([[0.001, 0.02], [0.17, 0], [0.22, 0.4], [0.2, 0.4], [0.19, 0.33], [0.001, 0.33]], x + dx, 0, z, colour, 'plain', light ? 8 : 14)
  }
  const things = bin.add(new THREE.Mesh(mould.geometry(), matter()), 'plates')
  things.castShadow = things.receiveShadow = !light

  const most = of(50, 90, 140)
  const marks = bin.add(new THREE.InstancedMesh(new THREE.PlaneGeometry(2.3, 2.3).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: splat(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }), most), 'splats')
  marks.receiveShadow = !light
  marks.frustumCulled = false
  marks.count = 0
  bin.fix()
  bursts.prepare('powder')
  const tint = new THREE.Color()
  const holder = new THREE.Object3D()
  const laid: { x: number; z: number; size: number; turn: number }[] = []
  let laidAt = 0
  const lay = (x: number, z: number, colour: string, size: number) => {
    const i = laidAt++ % most
    laid[i] = { x, z, size, turn: chance(laidAt) * 6 }
    place(i, 1)
    marks.setColorAt(i, tint.set(colour).multiplyScalar(0.85))
    marks.count = Math.max(marks.count, i + 1)
    if (marks.instanceColor) marks.instanceColor.needsUpdate = true
  }
  const place = (i: number, scale: number) => {
    const { x, z, size, turn } = laid[i]
    holder.position.set(x, 0.05 + (i % 7) * 0.003, z)
    holder.rotation.y = turn
    holder.scale.setScalar(Math.max(0.001, size * scale))
    holder.updateMatrix()
    marks.setMatrixAt(i, holder.matrix)
    marks.instanceMatrix.needsUpdate = true
  }

  const actors = troupe.hire(of(10, 20, 32), event.seed % 9000)
  const busy: { act: number; until: number }[] = actors.map(() => ({ act: ACT.none, until: 0 }))
  const roam = (i: number, turn: number) => {
    const angle = chance(i * 5.1 + turn * 1.7) * Math.PI * 2
    const r = 2.5 + chance(i + turn * 3.3) * (ROOM - 3)
    actors[i].tx = cx + Math.cos(angle) * r
    actors[i].tz = cz + Math.sin(angle) * r
    actors[i].pace = 1.5 + chance(i + turn) * 1.4
  }
  actors.forEach((actor, i) => {
    roam(i, 0)
    actor.x = actor.tx
    actor.z = actor.tz
  })
  const hair = actors.map(({ look }) => look.hair)
  const dust = new THREE.Color()
  const stain = (i: number, colour: string) => {
    const { look } = actors[i]
    const part = Math.floor(chance(i + laidAt) * 3)
    // On hair it is a dusting: a whole head of it looks like a swimming cap.
    if (part === 1) look.hair = `#${tint.set(hair[i]).lerp(dust.set(colour), 0.3).getHexString()}`
    else look[part ? 'bottom' : 'top'] = colour
    look.pattern = 0
    troupe.dress(actors[i])
  }

  let clock = 0
  let beat = -1
  let thrown = -10
  let choice = event.seed % POWDER.length
  let painted = false
  let got = 0
  const say = (text: string, tone?: 'good') => bus.emit('say', { text, tone })
  const paintYou = (n: number) => {
    kit.wear(avatar => ({ ...avatar, topColour: TOPS[n % TOPS.length], ...(got > 1 && { hairColour: HAIR[n % HAIR.length] }) }))
    painted = true
    got += 1
    if (!hand(stage, 'colour', 'somebody got you. you have been given a pinch of pink to keep.') && got === 2) say('that was your hair. there are buckets, when you want them.')
  }
  const clean = (text: string) => {
    if (!painted) return
    painted = false
    got = 0
    kit.wear(null)
    if (text) say(text)
  }
  const wash = () => {
    bus.emit('sound', { kind: 'splash', at: player.position })
    clean('clean again, apart from behind the ears.')
  }
  const toss = () => {
    thrown = clock
    const n = choice++ % POWDER.length
    const colour = POWDER[n]
    const [x, z] = [player.position.x - Math.sin(player.yaw) * 2.8, player.position.z - Math.cos(player.yaw) * 2.8]
    bursts.powder(x, 1.15, z, colour)
    lay(x, z, colour, 0.4 + chance(clock) * 0.4)
    shared.tell('powder', x, z, n)
    actors.forEach((actor, i) => {
      if (Math.hypot(actor.x - x, actor.z - z) > 2.2) return
      stain(i, colour)
      busy[i] = { act: ACT.laugh, until: clock + 2.5 }
    })
  }
  const stop = shared.on('powder', act => {
    if (stage.now() - act.at > 12_000) return
    const colour = POWDER[act.choice % POWDER.length]
    bursts.powder(act.x, 1.15, act.z, colour)
    lay(act.x, act.z, colour, 0.7)
  })
  // A new outfit from the panel is clean by definition.
  const dressed = () => {
    painted = false
    got = 0
  }
  window.addEventListener('ssn-avatar', dressed)
  const length = (event.to - event.from) / 1000
  let packed = false
  let rinsed = -1

  // Somebody arriving late finds the lawn already used.
  const catchUp = (at: number) => {
    const many = Math.min(most, Math.floor(at / BEAT))
    for (let i = 0; i < many; i++) lay(cx + (chance(i * 2.9) - 0.5) * ROOM * 2, cz + (chance(i * 4.3) - 0.5) * ROOM * 2, POWDER[i % POWDER.length], 0.4 + chance(i) * 0.45)
    if (at > 40) actors.forEach((_, i) => (stain(i, POWDER[i % POWDER.length]), stain(i, POWDER[(i + 2) % POWDER.length])))
  }

  return {
    update(delta, at) {
      clock = at
      const next = Math.floor(at / BEAT)
      if (beat < 0 && at > 0 && at < length) catchUp(at)
      if (at > 0 && at < length && next !== beat) {
        const [from, to] = [next * 7, next * 11 + 3].map(n => ((n % actors.length) + actors.length) % actors.length)
        const colour = POWDER[Math.floor(chance(next + (event.seed % 100)) * POWDER.length)]
        const near = seenFrom(stage, cx, cz)
        if (player.enabled && awayFrom(stage, cx, cz) < ROOM && next % 9 === 4) {
          bursts.powder(player.position.x - Math.sin(player.yaw) * 0.9, 1.2, player.position.z - Math.cos(player.yaw) * 0.9, colour)
          paintYou(next)
        } else if (actors.length) {
          const target = actors[to]
          if (near < 90) bursts.powder(target.x, 1.2, target.z, colour)
          stain(to, colour)
          lay(target.x + (chance(next) - 0.5), target.z + (chance(next + 0.5) - 0.5), colour, 0.4 + chance(next * 1.3) * 0.45)
          busy[to] = { act: next % 3 ? ACT.laugh : ACT.cheer, until: at + 2.6 }
          busy[from] = { act: ACT.point, until: at + 1.2 }
        }
      }
      beat = next
      if (!packed) for (let i = 0; i < actors.length; i++) {
        roam(i, Math.floor((at + i * 2.3) / 7))
        actors[i].act = busy[i].until > at ? busy[i].act : i % 6 === 0 ? ACT.kuthu : i % 5 === 0 ? ACT.dance : ACT.none
      }
      if (at > length && !packed) {
        packed = true
        rinsed = at
        troupe.leave(actors)
        actors.forEach((actor, i) => {
          actor.tx = cx + Math.cos(i * 2.4) * 26
          actor.tz = cz + Math.sin(i * 2.4) * 26
          actor.act = ACT.none
        })
        clean('the hose came out. everybody is clean, more or less.')
      }
      // Rain does the hose's job for it.
      if (stage.air.rain > 0.4) clean('the rain has washed it all off.')
      if (rinsed >= 0) {
        const left = 1 - smooth(at - rinsed, 2, 40)
        for (let i = 0; i < marks.count; i++) place(i, left)
        if (left <= 0) marks.count = 0
      }
      if (at < length && at > -40) stage.tags.push(sign)
      if (!player.enabled || player.riding) return
      if (painted) for (const [x, z] of buckets) {
        const near = awayFrom(stage, x + 0.27, z)
        if (near < 2.4) stage.offer({ text: 'wash it off', distance: near * 0.5, run: wash })
      }
      if (at > 0 && at < length && at - thrown > 0.8 && awayFrom(stage, cx, cz) < ROOM + 3) stage.offer({ text: 'throw some colour', distance: 2, run: toss })
    },
    dispose() {
      window.removeEventListener('ssn-avatar', dressed)
      stop()
      clean('')
      troupe.leave(actors)
      bin.empty(matter())
    },
  }
}
const sign = { text: 'colours', at: new THREE.Vector3(LAWN[0], 7, LAWN[1]), kind: 'place' as const, reach: 220 }
