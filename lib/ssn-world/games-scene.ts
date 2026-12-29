import * as THREE from 'three'
import { shared } from './materials'
import { carriedMaterial, merged, tinted } from './props'
import type { Stage } from './stage'

/** The most circles on the ground at once. */
export const RINGS = 14
const UP = new THREE.Vector3(0, 1, 0)
const at = new THREE.Vector3()
const size = new THREE.Vector3()
const turn = new THREE.Quaternion()
const tilt = new THREE.Quaternion()
const AXIS = new THREE.Vector3(1, 0, 0)
const matrix = new THREE.Matrix4()

const drum = (colour: string, top: number, bottom: number, height: number, y = 0, sides = 14) =>
  tinted(new THREE.CylinderGeometry(top, bottom, height, sides).translate(0, y + height / 2, 0), colour)
const block = (colour: string, w: number, h: number, d: number, x: number, y: number, z: number) => tinted(new THREE.BoxGeometry(w, h, d).translate(x, y, z), colour)
const ball = (colour: string, rx: number, ry: number, rz: number, x: number, y: number, z: number, detail = 8) =>
  tinted(new THREE.SphereGeometry(1, detail, Math.max(4, detail - 2)).scale(rx, ry, rz).translate(x, y, z), colour)

/** Each is big enough to hold somebody sitting on the ground, which is the whole idea. */
const DISGUISES = {
  bin: () => merged([
    drum('#2f6b45', 0.6, 0.52, 1.02, 0.03), drum('#28583a', 0.64, 0.64, 0.07, 1.02), drum('#24503a', 0.2, 0.5, 0.12, 1.09), drum('#1d2422', 0.54, 0.54, 0.05),
    block('#e8e4d6', 0.5, 0.3, 0.02, 0, 0.62, 0.575), block('#2f6b45', 0.34, 0.035, 0.022, 0, 0.66, 0.578), block('#2f6b45', 0.24, 0.035, 0.022, 0, 0.58, 0.578),
  ]),
  hedge: () => {
    const shape = new THREE.BoxGeometry(1.5, 1.12, 1.15, 5, 4, 4).translate(0, 0.56, 0).toNonIndexed()
    const { position } = shape.attributes
    for (let i = 0; i < position.count; i++) {
      const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)]
      const bump = 1 + Math.sin(x * 9 + z * 7) * Math.sin(y * 11 + x * 5) * 0.045
      position.setXYZ(i, x * bump, y < 0.05 ? y : y * (0.985 + (bump - 1) * 0.7), z * bump)
    }
    shape.computeVertexNormals()
    const green = tinted(shape, '#64902c')
    const colour = green.getAttribute('color')
    for (let i = 0; i < colour.count; i += 3) {
      const shade = 0.86 + ((i * 7919) % 97) / 97 * 0.24
      for (let j = i; j < i + 3; j++) colour.setXYZ(j, colour.getX(j) * shade, colour.getY(j) * shade, colour.getZ(j) * shade)
    }
    return merged([green])
  },
  ball: () => merged([drum('#8f887b', 0.52, 0.6, 0.2, 0, 12), ball('#b9b1a2', 0.66, 0.64, 0.66, 0, 0.76, 0, 16)]),
}

const padlock = () => merged([
  block('#f0b429', 0.42, 0.34, 0.16, 0, 0, 0), block('#2a2520', 0.06, 0.13, 0.17, 0, -0.02, 0),
  tinted(new THREE.TorusGeometry(0.13, 0.034, 6, 10, Math.PI).translate(0, 0.17, 0), '#c9d0d4'),
])
const pointer = () => merged([tinted(new THREE.ConeGeometry(0.26, 0.5, 4).rotateX(Math.PI), '#ffcf4a'), tinted(new THREE.BoxGeometry(0.16, 0.34, 0.16).translate(0, 0.4, 0), '#ffcf4a')])
const flag = () => merged([
  tinted(new THREE.CylinderGeometry(0.035, 0.045, 3.2, 6).translate(0, 1.6, 0), '#e9e6dc'), drum('#b5402f', 0.2, 0.26, 0.12, 0, 8),
  tinted(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0.03, 3.15, 0, 0.03, 2.35, 0, 1.15, 2.75, 0], 3)).setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3)), '#e0452f'),
])
/** Over the start and finish line: two posts and a chequered banner between them. */
const arch = () => merged([
  ...[-1, 1].flatMap(side => [tinted(new THREE.CylinderGeometry(0.09, 0.11, 5.6, 8).translate(side * 5.4, 2.8, 0), '#e9e6dc'), tinted(new THREE.CylinderGeometry(0.3, 0.36, 0.16, 8).translate(side * 5.4, 0.08, 0), '#b5402f')]),
  ...Array.from({ length: 36 }, (_, i) => block((i + Math.floor(i / 18)) % 2 ? '#f4f1e8' : '#1c1d1f', 0.6, 0.5, 0.08, (i % 18) * 0.6 - 5.1, 4.55 + Math.floor(i / 18) * 0.5, 0)),
])
/** Painted on the road, pointing the way it goes. Faces -z, and lies flat. */
const chevron = (colour: string) => () => merged([-1, 1].map(side => {
  const spots = [0, 0, -2.4, side * 1.25, 0, 0.9, side * 1.25, 0, 2.5, 0, 0, -0.8]
  const order = side > 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]
  const points = order.flatMap(i => spots.slice(i * 3, i * 3 + 3))
  return tinted(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(points, 3)).setAttribute('normal', new THREE.Float32BufferAttribute(order.flatMap(() => [0, 1, 0]), 3)), colour)
}))
/** The board on the outside of a bend, seen by whoever is riding towards -z. `side` is the way its arrows point: -1 is left. */
const board = (side: number) => () => merged([
  ...[-0.75, 0.75].map(x => tinted(new THREE.CylinderGeometry(0.04, 0.04, 1.5, 5).translate(x, 0.75, 0), '#c9d0d4')), block('#c8322b', 2.3, 0.95, 0.06, 0, 1.5, 0),
  ...[-0.7, 0, 0.7].flatMap(x => [-1, 1].map(up => tinted(new THREE.BoxGeometry(0.5, 0.17, 0.02).rotateZ(side * up * -0.85).translate(x, 1.5 + up * 0.17, 0.045), '#fbf7ea'))),
])
const snack = () => merged([
  tinted(new THREE.ConeGeometry(0.1, 0.32, 8).rotateX(Math.PI).translate(0, 0, 0), '#c98a3f'),
  ball('#f6e3d3', 0.13, 0.11, 0.13, 0, 0.19, 0), ball('#e58fa8', 0.1, 0.09, 0.1, 0, 0.32, 0), ball('#c62f2f', 0.03, 0.03, 0.03, 0, 0.42, 0, 5),
])
/** A bonnet macaque, sitting up and looking the way it is pointed. Faces -z. */
const macaque = () => merged([
  ball('#8d7455', 0.16, 0.24, 0.17, 0, 0.27, 0.03), ball('#d3bd9c', 0.1, 0.17, 0.06, 0, 0.26, -0.115), ball('#97805f', 0.125, 0.12, 0.125, 0, 0.58, -0.05),
  ball('#d9a58c', 0.075, 0.085, 0.05, 0, 0.555, -0.15), ball('#5a4632', 0.115, 0.05, 0.11, 0, 0.675, -0.03),
  ball('#17120e', 0.013, 0.015, 0.01, -0.032, 0.58, -0.196, 5), ball('#17120e', 0.013, 0.015, 0.01, 0.032, 0.58, -0.196, 5),
  ball('#d9a58c', 0.035, 0.045, 0.015, -0.125, 0.6, -0.05, 5), ball('#d9a58c', 0.035, 0.045, 0.015, 0.125, 0.6, -0.05, 5),
  ...[-1, 1].flatMap(side => [
    tinted(new THREE.CylinderGeometry(0.035, 0.03, 0.34, 5).rotateX(-0.5).translate(side * 0.13, 0.25, -0.12), '#8d7455'),
    ball('#7d6648', 0.07, 0.09, 0.15, side * 0.12, 0.09, -0.02, 6), ball('#4a3a2c', 0.035, 0.025, 0.07, side * 0.12, 0.03, -0.18, 5),
  ]),
  tinted(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0, 0.1, 0.15], [0, 0.08, 0.4], [0, 0.3, 0.58], [0, 0.62, 0.52], [0, 0.72, 0.4]].map(([x, y, z]) => new THREE.Vector3(x, y, z))), 8, 0.02, 4), '#6e5a42'),
])

export type Ring = { x: number; z: number; radius: number; bright: number }

/** Chalk on the ground: circles of any size with a line of the same width, all in one draw. */
function chalk(stage: Stage, room: number) {
  const steps = stage.tier === 'low' ? 72 : 128
  const strip = new THREE.BufferGeometry()
  const spots: number[] = []
  const order: number[] = []
  for (let i = 0; i <= steps; i++) {
    const angle = (i / steps) * Math.PI * 2
    spots.push(Math.cos(angle), 0, Math.sin(angle), Math.cos(angle), 1, Math.sin(angle))
    if (i < steps) order.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3)
  }
  strip.setAttribute('position', new THREE.Float32BufferAttribute(spots, 3))
  strip.setIndex(order)
  const circle = new THREE.InstancedBufferAttribute(new Float32Array(room * 4), 4).setUsage(THREE.DynamicDrawUsage)
  strip.setAttribute('circle', circle)
  const mesh = new THREE.InstancedMesh(strip, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uNight: shared.night, uWet: shared.wet },
    vertexShader: `attribute vec4 circle;varying vec3 vAt;varying float vAcross,vBright;void main(){
      vec2 p=position.xz*(circle.z+(position.y-.5)*mix(.16,.42,smoothstep(3.,20.,circle.z)));vAcross=position.y;vBright=circle.w;
      vec4 w=vec4(p.x+circle.x,instanceMatrix[3].y+.07,p.y+circle.y,1.);vAt=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader: `uniform float uNight,uWet;varying vec3 vAt;varying float vAcross,vBright;
      float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
      void main(){float far=distance(vAt,cameraPosition);float grit=mix(.45+.55*step(.32,h(floor(vAt.xz*28.))),.78,smoothstep(8.,24.,far));
      float a=grit*(1.-smoothstep(70.,120.,far))*vBright*(1.-.4*uWet)*smoothstep(0.,.2,vAcross)*smoothstep(1.,.8,vAcross);
      if(a<.02)discard;gl_FragColor=vec4(vec3(.97,.95,.88)*mix(1.,.62,uNight),a*.92);}`,
  }), room)
  mesh.frustumCulled = false
  mesh.renderOrder = 4
  mesh.name = 'games chalk'
  return {
    mesh,
    draw(rings: readonly Ring[]) {
      let count = 0
      const { x, z } = stage.camera.position
      for (const ring of rings) {
        if (count === room || Math.hypot(ring.x - x, ring.z - z) - ring.radius > 120) continue
        circle.setXYZW(count, ring.x, ring.z, ring.radius, ring.bright)
        // One height each: rings are only drawn where the ground is level under them.
        mesh.setMatrixAt(count++, matrix.makeTranslation(0, stage.ground.heightAt(ring.x + ring.radius, ring.z), 0))
      }
      mesh.count = count
      mesh.visible = count > 0
      circle.needsUpdate = mesh.instanceMatrix.needsUpdate = count > 0
    },
  }
}

const SETS = {
  bin: { shape: DISGUISES.bin, room: 20 }, hedge: { shape: DISGUISES.hedge, room: 20 }, 'stone ball': { shape: DISGUISES.ball, room: 20 },
  lock: { shape: padlock, room: 8 }, arrow: { shape: pointer, room: 4 }, flag: { shape: flag, room: 24 }, arch: { shape: arch, room: 1 },
  'way on': { shape: chevron('#ffd75e'), room: 14 }, 'slow down': { shape: chevron('#ff5a3c'), room: 14 }, 'left bend': { shape: board(-1), room: 16 }, 'right bend': { shape: board(1), room: 16 }, snack: { shape: snack, room: 1 }, monkey: { shape: macaque, room: 8 },
}
export type Thing = keyof typeof SETS
/** Seen as well by night as by day, or they would be no use. */
const BRIGHT: ReadonlySet<Thing> = new Set<Thing>(['way on', 'slow down', 'left bend', 'right bend'])

export type Scene = ReturnType<typeof createScene>

/** Everything the games put in the world. Shapes are made the first time they are needed, so nobody pays for a game nobody plays. */
export function createScene(stage: Stage) {
  const group = new THREE.Group()
  group.name = 'games'
  stage.scene.add(group)
  const paint = carriedMaterial()
  const bright = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
  const lines = chalk(stage, RINGS)
  group.add(lines.mesh)
  const sets = new Map<Thing, THREE.InstancedMesh>()
  const setOf = (thing: Thing) => {
    let mesh = sets.get(thing)
    if (!mesh) {
      const { shape, room } = SETS[thing]
      mesh = new THREE.InstancedMesh(shape(), BRIGHT.has(thing) ? bright : paint, room)
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      mesh.frustumCulled = false
      mesh.castShadow = stage.tier !== 'low' && (thing === 'bin' || thing === 'hedge' || thing === 'stone ball' || thing === 'monkey')
      mesh.count = 0
      mesh.name = `games ${thing}`
      sets.set(thing, mesh)
      group.add(mesh)
    }
    return mesh
  }
  return {
    rings: lines.draw,
    /** Makes what a game will need, and readies it for the graphics card, before anyone is moving. */
    prepare(things: readonly Thing[]) {
      for (const thing of things) setOf(thing)
      stage.renderer?.compileAsync(group, stage.camera, stage.scene).catch(() => {})
    },
    begin() {
      for (const mesh of sets.values()) mesh.count = 0
    },
    /** `squash` makes it shorter and fatter; `pitch` tips it forwards. */
    put(thing: Thing, x: number, y: number, z: number, yaw = 0, scale = 1, squash = 1, pitch = 0) {
      const mesh = setOf(thing)
      if (mesh.count >= SETS[thing].room) return
      turn.setFromAxisAngle(UP, yaw)
      if (pitch) turn.multiply(tilt.setFromAxisAngle(AXIS, pitch))
      const wide = scale / Math.sqrt(squash)
      mesh.setMatrixAt(mesh.count++, matrix.compose(at.set(x, y, z), turn, size.set(wide, scale * squash, wide)))
    },
    end() {
      for (const mesh of sets.values()) {
        mesh.visible = mesh.count > 0
        if (mesh.visible) mesh.instanceMatrix.needsUpdate = true
      }
    },
    dispose() {
      stage.scene.remove(group)
      for (const mesh of [lines.mesh, ...sets.values()]) {
        mesh.geometry.dispose()
        mesh.dispose()
      }
      lines.mesh.material.dispose()
      paint.dispose()
      bright.dispose()
    },
  }
}
