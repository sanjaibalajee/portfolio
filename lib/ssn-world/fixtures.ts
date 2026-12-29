import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Vec } from './ball'
import type { InSteps } from './bit-by-bit'
import { HOOP, type Field } from './fields'
import { GOAL } from './football'
import { bounds, random } from './geo'
import { RIM, type Hoop } from './hoops'
import { NOISE, shared } from './materials'
import { netMaterial, sheet } from './sports-kit'
import { glowTexture } from './textures'
import type { Point } from './types'

const v = (x: number, y: number, z: number): Vec => ({ x, y, z })

function coloured(geometry: THREE.BufferGeometry, value: THREE.ColorRepresentation) {
  const { r, g, b } = new THREE.Color(value)
  const colours = new Float32Array(geometry.attributes.position.count * 3)
  for (let i = 0; i < colours.length; i += 3) {
    colours[i] = r
    colours[i + 1] = g
    colours[i + 2] = b
  }
  return geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3))
}

/** Collects posts, boards and bars, and draws them as one piece. */
export type Kit = ReturnType<typeof assembly>
export function assembly() {
  const parts: THREE.BufferGeometry[] = []
  const up = new THREE.Vector3(0, 1, 0)
  return {
    parts,
    add(colour: string, geometry: THREE.BufferGeometry) {
      parts.push(coloured(geometry, colour))
    },
    /** `y` is the underside. */
    box(colour: string, x: number, y: number, z: number, w: number, h: number, d: number, yaw = 0) {
      parts.push(coloured(new THREE.BoxGeometry(w, h, d).rotateY(yaw).translate(x, y + h / 2, z), colour))
    },
    bar(colour: string, a: Vec, b: Vec, radius: number, sides = 8) {
      const along = new THREE.Vector3(b.x - a.x, b.y - a.y, b.z - a.z)
      const length = along.length()
      const turned = new THREE.Quaternion().setFromUnitVectors(up, along.normalize())
      parts.push(coloured(new THREE.CylinderGeometry(radius, radius, length, sides).applyQuaternion(turned).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2), colour))
    },
    build(parent: THREE.Object3D) {
      const mesh = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshLambertMaterial({ vertexColors: true, emissive: '#14140f' }))
      mesh.castShadow = mesh.receiveShadow = true
      parent.add(mesh)
      return mesh
    },
  }
}

/**
 * Bare earth and white paint on top of the grass. Edges break up into grass instead of stopping dead,
 * and everything is one flat piece drawn straight after the ground, so it never fights with it over depth.
 */
export function turfWork(light: boolean) {
  const parts: THREE.BufferGeometry[] = []
  const add = (geometry: THREE.BufferGeometry, colour: string, fade: (x: number, z: number) => number) => {
    const flat = coloured(geometry, colour)
    flat.deleteAttribute('uv')
    const { position } = flat.attributes
    flat.setAttribute('fade', new THREE.BufferAttribute(Float32Array.from({ length: position.count }, (_, i) => fade(position.getX(i), position.getZ(i))), 1))
    parts.push(flat)
  }
  return {
    /** A worn rectangle. `soft` is how many metres the edge takes to turn back into grass. */
    strip(colour: string, x: number, z: number, w: number, d: number, soft: number, worn = 0) {
      const flat = new THREE.PlaneGeometry(w, d, Math.min(light ? 10 : 24, Math.ceil(w / soft) + 1), Math.min(light ? 26 : 60, Math.ceil(d / soft) + 1)).rotateX(-Math.PI / 2).translate(x, 0, z)
      add(flat, colour, (px, pz) => Math.max(worn, 1 - Math.min(w / 2 - Math.abs(px - x), d / 2 - Math.abs(pz - z)) / soft))
    },
    patch(colour: string, x: number, z: number, rx: number, rz: number, worn = 0) {
      const flat = new THREE.RingGeometry(0, 1, light ? 14 : 26, 3).rotateX(-Math.PI / 2).scale(rx, 1, rz).translate(x, 0, z)
      add(flat, colour, (px, pz) => Math.min(1, worn + (1 - worn) * Math.hypot((px - x) / rx, (pz - z) / rz) ** 1.6))
    },
    /** Hard-edged paint, or matting. */
    /** A round spot of paint. */
    spot(x: number, z: number, radius: number, colour = '#e9e6da') {
      add(new THREE.CircleGeometry(radius, 8).rotateX(-Math.PI / 2).translate(x, 0, z), colour, () => 0.16)
    },
    line(x: number, z: number, w: number, d: number, colour = '#e9e6da') {
      add(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2).translate(x, 0, z), colour, () => 0.16)
    },
    build(parent: THREE.Object3D) {
      const material = new THREE.MeshLambertMaterial({ vertexColors: true, depthTest: false, depthWrite: false })
      material.onBeforeCompile = shader => {
        shader.uniforms.uWet = shared.wet
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nattribute float fade;varying float vFade;varying vec2 vSpot;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFade=fade;vSpot=(modelMatrix*vec4(position,1.)).xz;')
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', `#include <common>\nvarying float vFade;varying vec2 vSpot;uniform float uWet;${NOISE}`)
          .replace('#include <color_fragment>', `#include <color_fragment>
            {float broad=fbm(vSpot*1.3),fine=noise2(vSpot*17.);if(broad*.62+fine*.38<vFade*.92-.04)discard;
            diffuseColor.rgb*=(.74+.34*broad+.16*fine)*(1.-.4*uWet);}`)
      }
      material.customProgramCacheKey = () => 'worn-turf'
      const mesh = new THREE.Mesh(mergeGeometries(parts), material)
      // After the painted ground, which is drawn from -90 up, and before anything standing on it.
      mesh.renderOrder = -70
      mesh.receiveShadow = true
      parent.add(mesh)
      return mesh
    },
  }
}

const EARTH = '#96694a'
const CLAY = '#b58c6b'
const RED = '#8d553c'

/** The strip in the middle: rolled clay, bare run-ups, trodden grass beside it, and the creases. */
export function* cricketTurf(parent: THREE.Object3D, light: boolean): InSteps<void> {
  const work = turfWork(light)
  work.strip(EARTH, 0, 0, 5.2, 33, 1.3, 0.3)
  yield
  work.strip(CLAY, 0, 0, 3.05, 22.6, 0.35)
  yield
  for (const end of [-1, 1]) {
    work.patch(RED, 0.4 * end, end * 14.5, 1.9, 4.2, 0.12)
    // Where every batter has scraped his guard.
    work.patch(RED, end * -0.2, end * 8.9, 0.75, 0.6, 0.1)
    work.line(0, end * 10.06, 2.64, 0.05)
    work.line(0, end * 8.84, 3.66, 0.05)
    for (const side of [-1, 1]) work.line(side * 1.32, end * 10, 0.05, 2.4)
    yield
  }
  work.build(parent)
}

/** Sight screens behind each bowler and white boards along the rope, where the aerial has them. */
export function* cricketFixtures({ ring }: Field, kit: Kit): InSteps<void> {
  const { z0, z1 } = bounds(ring)
  for (const [x, z, facing] of [[-1.8, z0 + 0.5, 1], [-0.8, z1 + 3.5, -1]]) {
    kit.box('#e8e9e4', x, 0.7, z, 7.6, 4.6, 0.1)
    kit.box('#7fa2bd', x, 0.7, z - facing * 0.08, 7.6, 4.6, 0.04)
    for (const side of [-3.2, -1.1, 1.1, 3.2]) {
      yield
      kit.bar('#5b6a74', v(x + side, 0.3, z - facing * 0.18), v(x + side, 5.3, z - facing * 0.18), 0.05, 6)
      kit.bar('#5b6a74', v(x + side, 4.2, z - facing * 0.18), v(x + side, 0.25, z - facing * 1.9), 0.045, 6)
      for (const deep of [0.25, -1.85]) kit.bar('#26282a', v(x + side - 0.06, 0.22, z + facing * deep), v(x + side + 0.06, 0.22, z + facing * deep), 0.22, 10)
    }
    for (const y of [0.9, 2.9, 5]) kit.bar('#5b6a74', v(x - 3.7, y, z - facing * 0.16), v(x + 3.7, y, z - facing * 0.16), 0.04, 6)
  }
  const angle = ([x, z]: Point) => (Math.atan2(z, x) * 180) / Math.PI
  for (const [i, from] of ring.entries()) {
    const to = ring[(i + 1) % ring.length]
    const at = angle([(from[0] + to[0]) / 2, (from[1] + to[1]) / 2])
    if (!([[-38, -4], [-143, -116], [-176, -150]] as const).some(([low, high]) => at > low && at < high)) continue
    yield
    const [dx, dz] = [to[0] - from[0], to[1] - from[1]]
    const length = Math.hypot(dx, dz)
    const boards = Math.max(1, Math.round(length / 3))
    for (let b = 0; b < boards; b++) {
      const k = (b + 0.5) / boards
      kit.box('#e9e7de', (from[0] + dx * k) * 0.985, 0.08, (from[1] + dz * k) * 0.985, length / boards - 0.12, 0.85, 0.07, -Math.atan2(dz, dx))
    }
  }
}

const LANES = 3

/** The practice nets: three lanes in one cage. */
export function* netFixtures({ across, along }: Field, parent: THREE.Object3D, light: boolean): InSteps<void> {
  const kit = assembly()
  const high = 3.6
  const [wide, long] = [(across * 2) / LANES, along * 2]
  const [left, near, far, z] = [-across, -along, along, 0]
  const sheets: THREE.BufferGeometry[] = []
  for (let i = 0; i <= LANES; i++) {
    const side = left + i * wide
    for (const deep of [near, z, far]) kit.bar('#2f5a43', v(side, 0, deep), v(side, high, deep), 0.045, 6)
    kit.bar('#2f5a43', v(side, high, near), v(side, high, far), 0.03, 6)
    sheets.push(sheet(v(side, high, near), v(0, 0, long), v(0, -high, 0), 1, 1))
  }
  for (const deep of [near, z, far]) kit.bar('#2f5a43', v(left, high, deep), v(left + LANES * wide, high, deep), 0.03, 6)
  sheets.push(sheet(v(left, high, near), v(LANES * wide, 0, 0), v(0, 0, long), 1, 1), sheet(v(left, high, far), v(LANES * wide, 0, 0), v(0, -high, 0), 1, 1))
  parent.add(new THREE.Mesh(mergeGeometries(sheets), netMaterial('rgba(52,96,72,.95)', '#0a140e')))
  yield

  const lanesWorn = turfWork(light)
  for (let i = 0; i < LANES; i++) {
    lanesWorn.strip(EARTH, left + (i + 0.5) * wide, -along - 5, 2.6, 9, 0.9, 0.1)
    lanesWorn.line(left + (i + 0.5) * wide, z, 2.4, long - 1, '#a39a8b')
    lanesWorn.line(left + (i + 0.5) * wide, far - 2.6, 2.4, 0.05)
    for (const side of [-0.12, 0, 0.12]) kit.box('#dcc79c', left + (i + 0.5) * wide + side, 0, far - 1.4, 0.04, 0.72, 0.04)
    yield
  }
  kit.build(parent)
  yield
  lanesWorn.build(parent)
}

/** Goal frames, corner flags, and the mud where everybody stands. */
export function* footballFixtures({ across, along }: Field, kit: Kit, parent: THREE.Object3D, light: boolean): InSteps<void> {
  const work = turfWork(light)
  const next = random(17)
  const { half, height, depth, post } = GOAL
  const top = height + post
  for (const side of [-1, 1]) {
    const line = side * along
    for (const x of [-half, half]) {
      kit.bar('#efeee8', v(x, 0, line), v(x, top, line), post, 12)
      kit.bar('#8b9094', v(x, top, line), v(x, 0.04, line + side * depth), 0.025, 6)
      kit.bar('#8b9094', v(x, 0.04, line), v(x, 0.04, line + side * depth), 0.025, 6)
      kit.bar('#8b9094', v(x, height, line), v(x, height, line + side * depth), 0.02, 6)
      kit.bar('#8b9094', v(x, 0, line + side * depth), v(x, height, line + side * depth), 0.025, 6)
    }
    yield
    kit.bar('#efeee8', v(-half - post, top, line), v(half + post, top, line), post, 12)
    kit.bar('#8b9094', v(-half, 0.04, line + side * depth), v(half, 0.04, line + side * depth), 0.025, 6)
    kit.bar('#8b9094', v(-half, height, line + side * depth), v(half, height, line + side * depth), 0.02, 6)
    yield
    work.patch(EARTH, 0, line - side * 2.2, 4.6, 3.4, 0.05)
    work.patch(RED, 0, line - side * 1, 2.2, 1.3, 0)
    work.patch(EARTH, 0, line - side * 11, 1.15, 1.15)
    work.spot(0, line - side * 11, 0.1)
    for (const x of [-across, across]) {
      kit.bar('#ddd9cc', v(x, 0, line), v(x, 1.5, line), 0.02, 6)
      kit.box('#c8452f', x + 0.17, 1.22, line, 0.34, 0.26, 0.012)
    }
  }
  work.patch(EARTH, 0, 0, 3.6, 3, 0.25)
  for (let i = 0; i < (light ? 8 : 9); i++) {
    work.patch(EARTH, (next() - 0.5) * across * 1.7, (next() - 0.5) * along * 1.6, 1.5 + next() * 2.6, 1.5 + next() * 3.6, 0.42)
    yield
  }
  work.build(parent)
}

/** Poles set back behind the line, an arm over it, and a white board with its square. */
export function hoopFixtures(hoops: Hoop[], parent: THREE.Object3D) {
  const kit = assembly()
  for (const { x, z, facing } of hoops) {
    const [pole, board] = [z + facing * HOOP.post, z + facing * HOOP.board]
    kit.bar('#54606a', v(x, 0, pole), v(x, 3.35, pole), 0.09, 10)
    kit.bar('#54606a', v(x, 3.3, pole), v(x, 3.5, board - facing * 0.04), 0.06, 8)
    kit.bar('#54606a', v(x, 2.3, pole), v(x, 3.1, board - facing * 0.04), 0.045, 8)
    kit.box('#eeeeea', x, 2.9, board, 1.8, 1.05, 0.05)
    const front = board + facing * 0.027
    for (const side of [-0.3, 0.3]) kit.box('#b8452f', x + side, 3.13, front, 0.045, 0.45, 0.008)
    for (const y of [3.1, 3.56]) kit.box('#b8452f', x, y, front, 0.64, 0.045, 0.008)
    kit.box('#c9502c', x, 3, board + facing * 0.08, 0.16, 0.1, 0.14)
    kit.add('#d5572f', new THREE.TorusGeometry(RIM.radius, 0.016, 6, 20).rotateX(Math.PI / 2).translate(x, RIM.height, z + facing * HOOP.rim))
  }
  kit.build(parent)
}

const POWER = 14
export type Lamp = ReturnType<typeof createLamp>

/**
 * One wide light that hangs over a field after dark, standing in for all of its floodlights, so the grass, the players
 * and the ball are lit together. It stays in the scene by day, dark: a light that comes and goes would rebuild every
 * material on campus. Phones have one between the fields, and the nearest field gets it.
 */
export function createLamp(scene: THREE.Scene) {
  const light = new THREE.PointLight('#fff2d8', 0, 1, 0.6)
  scene.add(light)
  let nearest = Infinity
  return {
    /** Call once a frame, before any field asks for it. */
    begin() {
      nearest = Infinity
      light.intensity = 0
    },
    claim(away: number, { x, z }: Field, height: number, reach: number) {
      if (away > nearest) return
      nearest = away
      light.position.set(x, height, z)
      light.distance = reach
      light.intensity = shared.night.value * POWER
    },
  }
}

/** Floodlights: slim masts with a glow at the top of each, and brighter grass beneath. */
export function* createFloodlights(masts: Point[], height: number, reach: number, field: Field, kit: Kit, lamp: Lamp, light: boolean, parent: THREE.Object3D) {
  const lamps = assembly()
  for (const [x, z] of masts) {
    const size = Math.hypot(x, z)
    const [inX, inZ] = [-x / size, -z / size]
    const yaw = Math.atan2(inX, inZ)
    kit.bar('#8b9298', v(x, 0, z), v(x, height, z), 0.13, light ? 5 : 8)
    kit.box('#8b9298', x, height, z, 2.6, 0.12, 0.12, yaw)
    // Two rows of lamps, each row one housing with one bright face.
    for (const y of [height + 0.12, height + 0.54]) {
      kit.box('#4b5156', x, y, z, 2.35, 0.34, 0.2, yaw)
      kit.box('#d9dad4', x + inX * 0.1, y + 0.04, z + inZ * 0.1, 2.2, 0.26, 0.03, yaw)
      lamps.box('#ffffff', x + inX * 0.13, y + 0.04, z + inZ * 0.13, 2.2, 0.26, 0.03, yaw)
    }
    yield
  }
  const lit = new THREE.Mesh(mergeGeometries(lamps.parts), new THREE.MeshBasicMaterial())
  const halo = new THREE.Points(
    new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(masts.flatMap(([x, z]) => [x, height + 0.4, z]), 3)),
    new THREE.PointsMaterial({ map: glowTexture(), size: 13, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }))
  parent.add(lit, halo)
  return {
    update(seen: boolean, away: number) {
      const night = shared.night.value
      const on = seen && night > 0.04
      lit.visible = halo.visible = on
      if (!on) return
      lit.material.color.setRGB(0.5 + night * 1.6, 0.5 + night * 1.45, 0.48 + night * 1.15)
      halo.material.opacity = night * 0.9
      lamp.claim(away, field, height * 2.2, reach)
    },
  }
}
