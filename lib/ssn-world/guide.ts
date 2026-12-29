import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { shared } from './materials'
import { PLACES, TOWER } from './places'
import { clearNear } from './footing'
import type { Stage } from './stage'
import type { Point } from './types'
import type { Wayfinder } from './wayfinding'

const SPACING = 3.4
const FIRST = 3.2
const REFRESH = 0.25

/** A ring and a pale column of light at the goal, and arrows on the ground leading to it. */
export function createGuide(stage: Stage, ways: Wayfinder) {
  const arrows = stage.tier === 'low' ? 11 : 18
  // `uv.y` below zero marks the ring on the ground; above it, the column.
  const ring = new THREE.RingGeometry(1.5, 2.6, 48, 1).rotateX(-Math.PI / 2)
  const flat = ring.attributes.uv
  for (let i = 0; i < flat.count; i++) flat.setXY(i, 0, i < flat.count / 2 ? -1 : -0.01)
  const column = new THREE.CylinderGeometry(1.5, 1.5, 30, 28, 1, true).translate(0, 15, 0)
  const beacon = new THREE.Mesh(mergeGeometries([ring, column])!, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uTime: shared.time, uNight: shared.night },
    vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `uniform float uTime,uNight;varying vec2 vUv;void main(){
      float pulse=.75+.25*sin(uTime*2.4);
      float a=vUv.y<0.?mix(.85,.15,-vUv.y)*pulse:pow(1.-vUv.y,2.6)*mix(.34,.24,uNight)*(.85+.15*pulse);
      gl_FragColor=vec4(1.,.81,.29,a);}`,
  }))
  beacon.renderOrder = 5
  beacon.visible = false

  const chevron = new THREE.ShapeGeometry(new THREE.Shape([[0, 0.62], [0.62, -0.1], [0.62, -0.52], [0, 0.2], [-0.62, -0.52], [-0.62, -0.1]].map(([x, y]) => new THREE.Vector2(x, y)))).rotateX(-Math.PI / 2)
  const trail = new THREE.InstancedMesh(chevron, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: 'varying float vFade;void main(){vFade=length(instanceMatrix[1].xyz);vec4 p=instanceMatrix*vec4(position.x,0.,position.z,1.);gl_Position=projectionMatrix*modelViewMatrix*p;}',
    fragmentShader: 'varying float vFade;void main(){gl_FragColor=vec4(1.,.81,.29,vFade);}',
  }), arrows)
  trail.frustumCulled = false
  trail.renderOrder = 4
  trail.visible = false
  stage.scene.add(beacon, trail)

  const line = new Float32Array(Math.ceil((arrows * SPACING + 12) / 2.5) * 2)
  let points = 0
  let since = Infinity
  let goal: Point | null = null
  const matrix = new THREE.Matrix4()
  const turn = new THREE.Quaternion()
  const up = new THREE.Vector3(0, 1, 0)
  const at = new THREE.Vector3()
  const size = new THREE.Vector3()

  /** The height of an arrow's scale is its strength; the shape itself is flat, so nothing else changes. */
  const lay = () => {
    const { x, z } = stage.player.position
    // Skip what is already underfoot, then drop an arrow every few metres along what is left.
    let nearest = 0
    let closest = Infinity
    for (let i = 0; i < Math.min(points, 8); i++) {
      const away = Math.hypot(line[i * 2] - x, line[i * 2 + 1] - z)
      if (away < closest) [closest, nearest] = [away, i]
    }
    let next = FIRST + (stage.still ? 0 : ((stage.time * 1.6) % 1) * SPACING)
    let walked = 0
    let placed = 0
    for (let i = nearest + 1; i < points && placed < arrows; i++) {
      const [ax, az, bx, bz] = [line[i * 2 - 2], line[i * 2 - 1], line[i * 2], line[i * 2 + 1]]
      const length = Math.hypot(bx - ax, bz - az)
      if (!length) continue
      while (next <= walked + length && placed < arrows) {
        const t = (next - walked) / length
        const [px, pz] = [ax + (bx - ax) * t, az + (bz - az) * t]
        const far = next / (arrows * SPACING)
        const strength = 0.95 * Math.min(1, (next - FIRST) / 2.5 + 0.15) * Math.max(0, 1 - far) ** 0.6
        turn.setFromAxisAngle(up, Math.atan2(-(bx - ax), -(bz - az)))
        trail.setMatrixAt(placed++, matrix.compose(at.set(px, stage.ground.heightAt(px, pz) + 0.14, pz), turn, size.set(1, Math.max(0.001, strength), 1)))
        next += SPACING
      }
      walked += length
    }
    trail.count = placed
    trail.instanceMatrix.needsUpdate = true
  }

  return {
    aim(to: Point | null) {
      goal = to
      since = Infinity
      beacon.visible = trail.visible = !!to
      if (to) beacon.position.set(to[0], stage.ground.heightAt(to[0], to[1]) + 0.16, to[1])
    },
    show(visible: boolean) {
      beacon.visible = trail.visible = visible && !!goal
    },
    update(delta: number) {
      if (!goal) return
      since += delta
      if (since > REFRESH) {
        since = 0
        points = ways.trace(stage.player.position.x, stage.player.position.z, line)
      }
      lay()
    },
  }
}

const PETALS = 90
const FALL = 6

/** A short shower of marigold, for good attendance. */
export function createPetals(stage: Stage) {
  const seeds = new Float32Array(PETALS * 4).map(() => Math.random())
  const petal = new THREE.PlaneGeometry(0.075, 0.05)
  petal.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 4))
  const age = { value: FALL }
  const mesh = new THREE.InstancedMesh(petal, new THREE.ShaderMaterial({
    side: THREE.DoubleSide, transparent: true, uniforms: { uAge: age, uNight: shared.night },
    vertexShader: `attribute vec4 seed;uniform float uAge;varying float vTone,vFade;void main(){
      float t=uAge-seed.w*1.6,s=t*(2.+seed.x*3.)+seed.y*6.;vTone=seed.z;vFade=smoothstep(0.,.3,t)*smoothstep(${FALL}.,${FALL - 1.2},uAge);
      vec3 p=position;p.xy=mat2(cos(s),sin(s),-sin(s),cos(s))*p.xy;p.yz=mat2(cos(s*.7),sin(s*.7),-sin(s*.7),cos(s*.7))*p.yz;
      float a=seed.x*6.2832,r=.7+seed.y*3.6;
      p+=vec3(cos(a)*r+sin(s*.6)*.18,3.4+seed.z-t*(.75+seed.x*.3),sin(a)*r+cos(s*.5)*.18);
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
    fragmentShader: `uniform float uNight;varying float vTone,vFade;void main(){if(vFade<.01)discard;
      gl_FragColor=vec4(mix(vec3(.96,.45,.05),vec3(1.,.77,.12),vTone)*mix(1.,.6,uNight),vFade);}`,
  }), PETALS)
  const unmoved = new THREE.Matrix4()
  for (let i = 0; i < PETALS; i++) mesh.setMatrixAt(i, unmoved)
  mesh.frustumCulled = false
  mesh.visible = false
  stage.scene.add(mesh)
  return {
    throw() {
      if (stage.still) return
      age.value = 0
      mesh.position.copy(stage.player.position)
      mesh.visible = true
    },
    update(delta: number) {
      if (!mesh.visible) return
      age.value += delta
      mesh.visible = age.value < FALL
    },
  }
}

/** The time table on two posts, to the left of where the tower's visitors land. */
export function noticeBoard(stage: Stage) {
  const facing = PLACES.find(({ id }) => id === 'tower')?.at ?? [TOWER[0] + 37.5, TOWER[1] + 6.3]
  const BOARD = clearNear(stage, facing[0] - 7.9, facing[1] + 6.1)
  const y = stage.ground.heightAt(...BOARD)
  const box = (colour: string, w: number, h: number, d: number, x: number, up: number, z: number) => {
    const geometry = new THREE.BoxGeometry(w, h, d).translate(x, up, z)
    const c = new THREE.Color(colour)
    const { count } = geometry.attributes.position
    geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 3).map((_, i) => c.toArray()[i % 3]), 3))
    return geometry
  }
  const frame = new THREE.Mesh(mergeGeometries([
    box('#6e767a', 0.07, 2.25, 0.07, -0.86, 1.12, 0), box('#6e767a', 0.07, 2.25, 0.07, 0.86, 1.12, 0),
    box('#6b4a2c', 1.66, 1.16, 0.07, 0, 1.55, 0), box('#3f5f4a', 1.5, 1, 0.02, 0, 1.55, 0.035),
    box('#8b3a2f', 2, 0.06, 0.42, 0, 2.27, 0.06),
  ])!, new THREE.MeshLambertMaterial({ vertexColors: true }))
  frame.castShadow = true
  const canvas = document.createElement('canvas')
  canvas.width = 640
  canvas.height = 420
  const sheet = new THREE.CanvasTexture(canvas)
  sheet.colorSpace = THREE.SRGBColorSpace
  sheet.anisotropy = 4
  const paper = new THREE.Mesh(new THREE.PlaneGeometry(1.36, 0.8925), new THREE.MeshLambertMaterial({ map: sheet }))
  paper.position.set(0, 1.55, 0.052)
  const group = new THREE.Group()
  group.add(frame, paper)
  group.position.set(BOARD[0], y, BOARD[1])
  group.rotation.y = Math.atan2(facing[0] - BOARD[0], facing[1] - BOARD[1])
  stage.scene.add(group)

  const pin = (title: string, lines: string[], note: string) => {
    const c = canvas.getContext('2d')
    if (!c) return
    c.fillStyle = '#f3efe2'
    c.fillRect(0, 0, 640, 420)
    c.fillStyle = '#23211d'
    c.font = '700 40px ui-monospace, monospace'
    c.fillText(title, 34, 62)
    c.fillRect(34, 82, 572, 3)
    c.font = '27px ui-monospace, monospace'
    lines.forEach((line, i) => c.fillText(line, 34, 128 + i * 43, 572))
    c.fillStyle = '#a5321f'
    c.font = '700 25px ui-monospace, monospace'
    c.fillText(note, 34, 386, 572)
    c.fillStyle = '#b3261e'
    for (const x of [14, 626]) {
      c.beginPath()
      c.arc(x, 14, 7, 0, 7)
      c.fill()
    }
    sheet.needsUpdate = true
  }
  return { at: BOARD, pin }
}
