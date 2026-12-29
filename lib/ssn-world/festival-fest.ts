import * as THREE from 'three'
import { FEST } from './festival-calendar'
import { awayFrom, chance, createBin, painted, type Maker } from './festival-kit'
import type { Actor } from './festival-troupe'
import { hand } from './games-keepsakes-tasks'
import { lightPools, matter, Mould, type Vec } from './landmark-kit'
import { ACT } from './people-acts'
import type { Happenings } from './stage'

type Stall = { name: string; line: string; got: string; sound: Happenings['sound']['kind']; red?: boolean; paint: string }
const STALLS: Stall[] = [
  { name: 'bajji', line: 'one plate per person per queue', got: 'one bajji. it was worth being fourth in line for.', sound: 'crunch', paint: '#e8a020', red: true },
  { name: 'lime soda', line: 'sweet, salt or both', got: 'lime soda, sweet and salt. you said both.', sound: 'sip', paint: '#3f9d5a' },
  { name: 'henna', line: 'dries before the results do', got: 'a small leaf on one hand. do not touch anything for an hour.', sound: 'paper', paint: '#a2402c' },
  { name: 'photo booth', line: 'smile. it takes a while', got: 'the photograph will be ready next semester.', sound: 'shutter', paint: '#2f5fa8' },
  { name: 'lucky dip', line: 'everyone wins something', got: 'you won a pen. it does not work. it never did.', sound: 'paper', paint: '#7a3f9a' },
  { name: 'ring toss', line: 'three rings, no refunds', got: 'three rings, no bottles. as the stall intended.', sound: 'clink', paint: '#c23a56', red: true },
  { name: 'badges', line: 'wear it and look busy', got: 'a badge that says volunteer. this is your problem now.', sound: 'coin', paint: '#1f8a86' },
  { name: 'queue enquiries', line: 'please join the queue', got: 'this was the queue for asking about queues. thank you for waiting.', sound: 'paper', paint: '#4a5560' },
]
const APART = 4.7
const AISLE = 7.6
const HALF = 1.6
const EAVE = 2.25
/** Seconds each person takes at the counter. */
const SERVE = 9
const LOST = 2.6

/** Where stall `i` stands and which way it looks: two rows facing each other. */
function plot(cx: number, cz: number, i: number) {
  const row = i % 2 ? 1 : -1
  const x = cx + (Math.floor(i / 2) - (STALLS.length / 2 - 1) / 2) * APART
  return { x, z: cz + row * AISLE, front: -row }
}

function tents(mould: Mould, cx: number, cz: number, light: boolean) {
  const bulb = (x: number, y: number, z: number) => mould.ball(x, y, z, 0.05, '#c98a34', 'glow', 1, light ? 0 : 1)
  const string = (a: Vec, b: Vec, sag: number, bulbs: number) => {
    const at = (t: number): Vec => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - Math.sin(t * Math.PI) * sag, a[2] + (b[2] - a[2]) * t]
    const links = light ? 4 : 8
    for (let i = 0; i < links; i++) mould.bar(at(i / links), at((i + 1) / links), 0.012, '#2a2723')
    for (let i = 1; i < bulbs; i++) {
      const [x, y, z] = at(i / bulbs)
      bulb(x, y - 0.06, z)
    }
  }
  STALLS.forEach(({ red }, i) => {
    const { x, z, front } = plot(cx, cz, i)
    const cloth = red ? '#b32d2a' : '#e9e6dd'
    const trim = red ? '#e9e6dd' : '#b32d2a'
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) mould.bar([x + sx * HALF, 0, z + sz * HALF], [x + sx * HALF, EAVE, z + sz * HALF], 0.06, '#c9ccce')
    // The roof sweeps up to a point, the way hired tents do.
    const levels: [number, number][] = [[HALF + 0.1, EAVE], [0.72, EAVE + 0.5], [0.2, EAVE + 1.05], [0.02, EAVE + 1.5]]
    for (let level = 0; level < 3; level++) {
      const [[r0, y0], [r1, y1]] = [levels[level], levels[level + 1]]
      for (const [ax, az, bx, bz] of [[-1, 1, 1, 1], [1, 1, 1, -1], [1, -1, -1, -1], [-1, -1, -1, 1]]) {
        const out: Vec = [ax + bx, 1, az + bz]
        const corners: [Vec, Vec, Vec, Vec] = [[x + ax * r0, y0, z + az * r0], [x + bx * r0, y0, z + bz * r0], [x + bx * r1, y1, z + bz * r1], [x + ax * r1, y1, z + az * r1]]
        mould.sheet(...corners, out, cloth, 'sheet')
        if (!level) mould.sheet(...corners, [-out[0], -1, -out[2]], red ? '#7e2320' : '#a9a69d', 'plain')
      }
    }
    // Scalloped edge, then the back and side cloths.
    const bits = light ? 5 : 9
    for (let side = 0; side < 4; side++) for (let n = 0; n < bits; n++) {
      const [a, b] = [-1 + (2 * n) / bits, -1 + (2 * (n + 1)) / bits].map(v => v * (HALF + 0.1))
      const r = HALF + 0.1
      const drop = EAVE - 0.26
      const [p, q]: [Vec, Vec] = side === 0 ? [[x + a, EAVE, z + r], [x + b, EAVE, z + r]] : side === 1 ? [[x + r, EAVE, z + a], [x + r, EAVE, z + b]] : side === 2 ? [[x + a, EAVE, z - r], [x + b, EAVE, z - r]] : [[x - r, EAVE, z + a], [x - r, EAVE, z + b]]
      const shade = n % 2 ? trim : cloth
      for (const way of [1, -1]) mould.sheet(p, q, [q[0], drop, q[2]], [p[0], drop, p[2]], side % 2 ? [way, 0, 0] : [0, 0, way], shade, 'plain')
    }
    const back = z - front * HALF
    mould.box(x, 0, back, HALF * 2, EAVE, 0.03, cloth, 'sheet')
    for (const side of [-1, 1]) mould.box(x + side * HALF, 0.9, z - front * 0.5, 0.03, EAVE - 0.9, HALF * 1.2, cloth, 'sheet')
    // Counter, with things on it, and a tube light under the roof.
    const counter = z + front * (HALF - 0.35)
    mould.box(x, 0, counter, HALF * 1.9, 0.92, 0.55, '#8a6238')
    mould.box(x, 0.92, counter, HALF * 1.95, 0.04, 0.62, trim)
    for (let n = 0; n < 6; n++) {
      const [px, tall] = [x - 1.2 + n * 0.48, 0.1 + chance(i * 9 + n) * 0.16]
      mould.box(px, 0.96, counter - front * 0.05, 0.24, tall, 0.22, ['#d9a03a', '#e6e2d6', '#6fa05a', '#c2553a', '#4f86b5', '#efd9a8'][(i + n) % 6], 'plain', chance(n + i) * 0.6)
    }
    mould.box(x, EAVE - 0.12, z + front * 0.7, 1.3, 0.05, 0.05, '#d9c9a0', 'glow')
  })
  for (let i = 0; i < STALLS.length; i += 2) {
    const [a, b] = [plot(cx, cz, i), plot(cx, cz, i + 1)]
    const next = i + 3 < STALLS.length ? plot(cx, cz, i + 3) : null
    const top = EAVE + 1.45
    string([a.x, top, a.z], [b.x, top, b.z], 1.1, light ? 8 : 15)
    if (next) string([a.x, top, a.z], [next.x, top, next.z], 1.3, light ? 8 : 15)
  }
  // The way in, with a board over it.
  const gate = cx - APART * (STALLS.length / 4) - 2.6
  for (const side of [-1, 1]) {
    mould.tube([gate, 0, cz + side * 2.7], [gate, 3.7, cz + side * 2.7], 0.055, '#8d6b3f', 'plain', 6)
    mould.box(gate, 0, cz + side * 2.7, 0.4, 0.3, 0.4, '#8f8a80', 'cast')
    string([gate, 3.6, cz + side * 2.7], [plot(cx, cz, side < 0 ? 0 : 1).x, EAVE + 1.45, cz + side * AISLE], 0.6, light ? 5 : 9)
  }
  return gate
}

/** Every printed board on one picture: eight shop signs and the one over the way in. */
const boards = (sharp: number) => painted(1024, 640, brush => {
  brush.textAlign = 'center'
  brush.textBaseline = 'middle'
  STALLS.forEach(({ name, line, paint }, i) => {
    const [x, y] = [(i % 2) * 512, Math.floor(i / 2) * 128]
    brush.fillStyle = paint
    brush.fillRect(x, y, 512, 128)
    brush.fillStyle = 'rgb(255 255 255 / .16)'
    for (let n = -2; n < 12; n++) {
      brush.beginPath()
      brush.moveTo(x + n * 50, y + 128)
      brush.lineTo(x + n * 50 + 22, y + 128)
      brush.lineTo(x + n * 50 + 70, y)
      brush.lineTo(x + n * 50 + 48, y)
      brush.save()
      brush.clip()
      brush.fillRect(x, y, 512, 128)
      brush.restore()
    }
    brush.fillStyle = '#fffaf0'
    brush.font = '700 58px ui-rounded, "Trebuchet MS", sans-serif'
    brush.fillText(name, x + 256, y + 48, 480)
    brush.font = '500 26px ui-rounded, "Trebuchet MS", sans-serif'
    brush.fillText(line, x + 256, y + 100, 480)
  })
  brush.fillStyle = '#9c2a28'
  brush.fillRect(0, 512, 1024, 128)
  brush.fillStyle = '#fff3d8'
  brush.font = '700 78px ui-rounded, "Trebuchet MS", sans-serif'
  brush.fillText('mini fest', 330, 580)
  brush.font = '500 30px ui-rounded, "Trebuchet MS", sans-serif'
  brush.fillText('entry this way. so is the exit', 770, 580)
}, sharp)

function board(wide: number, tall: number, cell: number) {
  const plane = new THREE.PlaneGeometry(wide, tall)
  const uv = plane.attributes.uv
  const [u, v, w, h] = cell === 8 ? [0, 0, 1, 0.2] : [(cell % 2) / 2, 1 - (Math.floor(cell / 2) + 1) * 0.2, 0.5, 0.2]
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u + uv.getX(i) * w, v + uv.getY(i) * h)
  return plane
}

/**
 * The landmark material with its lamplight moved here from the clock tower: a glow round a ring the size of the two rows.
 * It is the same shader, so there is nothing new to compile.
 */
function litBy(x: number, z: number) {
  const base = matter()
  const material = new THREE.MeshLambertMaterial({ vertexColors: true })
  const light = { value: new THREE.Vector4(x, z, AISLE, 0) }
  material.onBeforeCompile = (shader, renderer) => {
    base.onBeforeCompile(shader, renderer)
    shader.uniforms.uLit = light
  }
  material.customProgramCacheKey = base.customProgramCacheKey
  return { material, light }
}

type Line = (Actor | 'you')[]

/** Eight stalls, strings of lights, and a queue for each of them. */
export const festShow: Maker = (kit, event) => {
  const { stage, troupe, of } = kit
  const { player, bus } = stage
  const bin = createBin(stage)
  const [cx, cz] = event.at
  const light = stage.tier === 'low'
  const mould = new Mould()
  const gate = tents(mould, cx, cz, light)
  const cloth = litBy(cx, cz)
  const solid = bin.add(new THREE.Mesh(mould.geometry(), cloth.material), 'tents')
  solid.castShadow = solid.receiveShadow = !light
  const signs = STALLS.map((_, i) => {
    const { x, z, front } = plot(cx, cz, i)
    const plane = board(2.9, 0.72, i)
    if (front < 0) plane.rotateY(Math.PI)
    return plane.translate(x, 0.5, z + front * (HALF - 0.05))
  })
  const over = [Math.PI / 2, -Math.PI / 2].map((turn, i) => board(5.2, 0.65, 8).rotateY(turn).translate(gate + (i ? -0.03 : 0.03), 3.35, cz))
  const picture = boards(light ? 0.5 : 1)
  const printed = new THREE.MeshLambertMaterial({ map: picture, emissiveMap: picture, emissive: '#ffffff', emissiveIntensity: 0 })
  const merge = new THREE.BufferGeometry()
  const all = [...signs, ...over].map(plane => plane.toNonIndexed())
  for (const name of ['position', 'normal', 'uv'] as const) {
    const parts = all.map(plane => plane.attributes[name].array as Float32Array)
    const joined = new Float32Array(parts.reduce((sum, part) => sum + part.length, 0))
    parts.reduce((o, part) => (joined.set(part, o), o + part.length), 0)
    merge.setAttribute(name, new THREE.BufferAttribute(joined, name === 'uv' ? 2 : 3))
  }
  bin.add(new THREE.Mesh(merge, printed), 'signs')
  const pools = lightPools(stage.scene, 'festival-pools', STALLS.map((_, i) => {
    const { x, z, front } = plot(cx, cz, i)
    return [x, z + front * 1.9, 3.4]
  }), 0.06)
  bin.add(pools, 'pools')
  bin.fix()

  const open = of(5, 8, 8)
  const deep = of(3, 4, 6)
  const lines: Line[] = STALLS.map(() => [])
  const slot = (stall: number, k: number) => {
    const { x, z, front } = plot(cx, cz, stall)
    // Straight out for a few, then along the aisle, because nobody plans for this many.
    const straight = Math.min(k, 3)
    return { x: x + (stall % 4 < 2 ? 0.25 : -0.25) + Math.max(0, k - 3) * 0.85, z: z + front * (HALF + 0.55 + straight * 0.85) }
  }
  const actors = troupe.hire(open * deep, event.seed % 9000)
  const waiting = [ACT.phone, ACT.none, ACT.folded, ACT.chat, ACT.hips, ACT.none, ACT.laugh]
  const settle = (stall: number, there = false) => lines[stall].forEach((one, k) => {
    if (one === 'you') return
    const at = slot(stall, k)
    one.tx = at.x
    one.tz = at.z
    one.pace = 1.25
    one.face = plot(cx, cz, stall).front > 0 ? 0 : Math.PI
    one.act = k ? waiting[(one.row + k) % waiting.length] : ACT.point
    if (!there) return
    one.x = at.x
    one.z = at.z
    one.yaw = one.face
  })
  actors.forEach((actor, i) => lines[i % open].push(actor))
  lines.forEach((_, stall) => settle(stall, true))

  let served = -1
  let mine: number | null = null
  let strayed = 0
  const say = (text: string, tone?: 'good') => bus.emit('say', { text, tone })
  const quit = (text: string) => {
    if (mine === null) return
    lines[mine] = lines[mine].filter(one => one !== 'you')
    settle(mine)
    mine = null
    if (text) say(text)
  }
  const join = (stall: number) => {
    quit('')
    mine = stall
    strayed = 0
    lines[stall].push('you')
    say(lines[stall].length > 1 ? `you are number ${lines[stall].length}. keep up with the line.` : 'no queue at all. suspicious.')
  }
  const serve = (stall: number) => {
    const first = lines[stall].shift()
    if (!first) return
    if (first === 'you') {
      const { got, sound } = STALLS[stall]
      mine = null
      bus.emit('sound', { kind: sound, at: player.position })
      if (!hand(stage, 'token', `${got} also, you may keep token number 47.`)) say(got, 'good')
    } else {
      // Straight on to the next queue. It is that sort of evening.
      let next = (stall + 1 + (first.row % 3)) % open
      if (lines[next].length > deep + 1) next = stall
      lines[next].push(first)
      settle(next)
      first.act = ACT.eat
    }
    settle(stall)
  }

  /** Tents are not on the map, so they gently see you out themselves. */
  const keepOut = () => {
    for (let i = 0; i < STALLS.length; i++) {
      const { x, z } = plot(cx, cz, i)
      const [dx, dz, room] = [player.position.x - x, player.position.z - z, HALF + 0.35]
      if (Math.abs(dx) >= room || Math.abs(dz) >= room) continue
      if (room - Math.abs(dx) < room - Math.abs(dz)) player.position.x = x + Math.sign(dx || 1) * room
      else player.position.z = z + Math.sign(dz || 1) * room
    }
  }
  const length = (event.to - event.from) / 1000
  let packed = false

  return {
    update(delta, at) {
      const night = stage.air.night
      printed.emissiveIntensity = night * kit.power * 0.62
      cloth.light.value.w = kit.power * 0.55
      if (at > length && !packed) {
        packed = true
        quit('')
        troupe.leave(actors)
        actors.forEach((actor, i) => {
          actor.tx = cx + Math.cos(i * 2.4) * 24
          actor.tz = cz + Math.sin(i * 2.4) * 24
        })
      }
      if (packed) return
      if (at < length) stage.tags.push(sign)
      const turn = Math.floor(at / (SERVE / open))
      if (turn !== served) {
        served = turn
        if (at > 0) serve(((turn % open) + open) % open)
      }
      if (!player.enabled || awayFrom(stage, cx, cz) > 24) {
        if (mine !== null) quit('you left the queue. it closed behind you at once.')
        return
      }
      if (!player.riding) keepOut()
      if (mine !== null) {
        const ahead = lines[mine].indexOf('you')
        const at = slot(mine, ahead)
        strayed = Math.hypot(player.position.x - at.x, player.position.z - at.z) > LOST ? strayed + delta : 0
        if (strayed > 5) quit('you lost your place. a bag has it now.')
        else stage.offer({ text: ahead ? `leave the queue (${ahead} ahead of you)` : 'leave the queue (you are next)', distance: 1.4, run: () => quit('a brave decision, this close to the front.') })
        return
      }
      if (at < 0 || player.riding) return
      let [best, near] = [-1, 2.4]
      for (let i = 0; i < open; i++) {
        const tail = slot(i, lines[i].length)
        const away = Math.hypot(player.position.x - tail.x, player.position.z - tail.z)
        if (away < near) [best, near] = [i, away]
      }
      if (best >= 0) stage.offer({ text: `join the queue for ${STALLS[best].name}`, distance: near, run: () => join(best) })
    },
    dispose() {
      troupe.leave(actors)
      bin.empty()
    },
  }
}
const sign = { text: 'mini fest', at: new THREE.Vector3(FEST[0], 6, FEST[1]), kind: 'place' as const, reach: 260 }
