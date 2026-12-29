import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { COFFEES, type CoffeeId } from './coffee-spots'
import { find, type Spot } from './directory'
import { clearNear } from './footing'
import { bounds } from './geo'
import { shared } from './materials'
import { isWords, recall, remember } from './memory'
import { GARDEN, GATE, TOWER } from './places'
import type { Stage } from './stage'
import { surfaceUnder } from './surface'
import type { Campus, Point } from './types'

/** The real thing is ten centimetres tall. This is what it takes to notice one across a lawn. */
const SIZE = 2.6
const STOOL = 0.46
const REACH = 2.6
const SMELL = 17
/** Past this many metres a tumbler is a dot or two tall, so it isn't drawn. */
const SEEN = 150
const TOWER_TOP = 27.7
const GIANT = 36

const STEEL = '#b9c0c6'

const tint = (geometry: THREE.BufferGeometry, colour: (x: number, y: number, z: number) => string) => {
  const { count } = geometry.attributes.position
  const colours = new Float32Array(count * 3)
  const c = new THREE.Color()
  let last = ''
  for (let i = 0; i < count; i++) {
    const p = geometry.attributes.position
    const next = colour(p.getX(i), p.getY(i), p.getZ(i))
    // Reading a colour out of its name is slow, and it is nearly always the one before.
    if (next !== last) c.set(last = next)
    c.toArray(colours, i * 3)
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3))
  return geometry
}

const spun = (points: [number, number][], segments: number) =>
  new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), segments)

/** Straight sides flaring to a flat rolled lip, filled nearly to the top. */
const tumbler = (segments: number) => mergeGeometries([
  tint(spun([[0, 0.004], [0.026, 0.004], [0.028, 0], [0.029, 0.004], [0.0365, 0.088], [0.043, 0.092], [0.0432, 0.095], [0.042, 0.0965], [0.0355, 0.0935], [0.034, 0.083]], segments), () => STEEL),
  tint(spun([[0.0345, 0.084], [0.031, 0.0855], [0.024, 0.085], [0, 0.0845]], segments), x => (Math.abs(x) > 0.02 ? '#c99a6b' : '#8f5a35')),
])!

/** The wide dish it stands in and is poured back and forth with. */
const davara = (segments: number) =>
  tint(spun([[0, 0.003], [0.034, 0.003], [0.036, 0], [0.04, 0.003], [0.053, 0.036], [0.064, 0.0395], [0.0645, 0.042], [0.063, 0.043], [0.051, 0.0395], [0.037, 0.006], [0, 0.005]], segments), () => STEEL)

function stool() {
  const parts = [
    new THREE.CylinderGeometry(0.2, 0.19, 0.045, 18).translate(0, STOOL - 0.0225, 0),
    new THREE.TorusGeometry(0.145, 0.011, 5, 18).rotateX(Math.PI / 2).translate(0, 0.17, 0),
  ]
  for (let leg = 0; leg < 4; leg++) {
    parts.push(new THREE.CylinderGeometry(0.014, 0.014, STOOL, 6).rotateX(0.09).translate(0, STOOL / 2, 0.15).rotateY((leg * Math.PI) / 2))
  }
  return tint(mergeGeometries(parts.map(part => part.toNonIndexed()))!, (_x, y) => (y > STOOL - 0.05 ? '#a8763f' : '#5b6165'))
}

const steam = () => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, uniforms: { uTime: shared.time, uNight: shared.night },
  vertexShader: `varying vec2 vUv;varying float vSeed,vFar;void main(){vUv=uv;
    vec3 root=instanceMatrix[3].xyz;float size=length(instanceMatrix[1].xyz);vSeed=fract(root.x*.37+root.z*.71);
    vec4 m=viewMatrix*vec4(root,1.);m.xy+=vec2(position.x*size,(position.y+.5)*size);
    vFar=smoothstep(26.*size,10.*size,-m.z);gl_Position=projectionMatrix*m;}`,
  fragmentShader: `uniform float uTime,uNight;varying vec2 vUv;varying float vSeed,vFar;
    void main(){float t=uTime*.55+vSeed*9.,h=vUv.y,a=0.;
      for(int i=0;i<3;i++){float k=float(i);
        float x=.5+(k-1.)*.1+sin(h*6.-t*2.2+k*2.1+vSeed*7.)*.13*h+sin(h*13.-t*3.1+k)*.03;
        a+=smoothstep(.03+.09*h,0.,abs(vUv.x-x))*(.55+.45*sin(h*8.-t*4.+k*1.7));}
      a*=smoothstep(0.,.12,h)*pow(1.-h,1.4)*.5*vFar;
      if(a<.004)discard;gl_FragColor=vec4(vec3(mix(1.,.72,uNight)),a);}`,
})

/** Where each one is left, worked out from the map. The two on a ledge give its usual height too. */
function hidingPlaces(campus: Campus, spots: readonly Spot[]): Record<CoffeeId, readonly [x: number, z: number, ledge?: number]> {
  const beside = (spot: Spot | undefined, otherwise: Point): Point =>
    spot ? [spot.door[0] - spot.face[1] * 8 + spot.face[0], spot.door[1] + spot.face[0] * 8 + spot.face[1]] : otherwise
  /** As far past the middle as the door is before it. */
  const behind = (spot: Spot | undefined, otherwise: Point): Point =>
    spot ? [spot.middle[0] * 2 - spot.door[0], spot.middle[1] * 2 - spot.door[1]] : otherwise
  const area = (kind: string) => {
    const found = campus.areas.filter(each => each.kind === kind).at(-1)
    return found && bounds(found.ring)
  }
  const [pitch, oval, court] = [area('soccer'), area('cricket'), area('tennis')]
  return {
    cse: beside(find(spots, 'cse'), [58, 155]),
    tower: [TOWER[0] - 6.2, TOWER[1], 2.42],
    fountain: [GARDEN[0] - 2.97, GARDEN[1] - 2.97, 0.8],
    gate: [GATE[0] - 1.2, GATE[1] - 4.6],
    stage: [124, 131],
    goal: pitch ? [(pitch.x0 + pitch.x1) / 2, pitch.z1 - 1] : [-614, 49],
    cricket: oval ? [oval.x0 - 2, (oval.z0 + oval.z1) / 2] : [-804, 14],
    lake: [-532, 206],
    mess: behind(spots.find(({ label }) => /hostel mess|\bmess/.test(label)), [366, 293]),
    hall: behind(find(spots, 'hall'), [318, -50]),
    tennis: court ? [court.x1 + 4, (court.z0 + court.z1) / 2] : [-363.7, -38],
    buses: [711, -28],
  }
}

export function brewCoffee(stage: Stage, map: readonly Spot[], onFind: (id: string, found: number) => void) {
  const known = new Set<string>(COFFEES.map(({ id }) => id))
  const found = new Set<string>(recall('coffee', [], isWords).filter(id => known.has(id)))
  const total = COFFEES.length
  const segments = stage.tier === 'low' ? 16 : 28
  // Steel without a highlight is just grey plastic, so this one isn't Lambert.
  const steel = new THREE.MeshPhongMaterial({ vertexColors: true, specular: '#f4f7fa', shininess: 70, side: THREE.DoubleSide })
  const cups = new THREE.InstancedMesh(tumbler(segments), steel, total)
  const dishes = new THREE.InstancedMesh(davara(segments), steel, total)
  const seats = new THREE.InstancedMesh(stool(), new THREE.MeshLambertMaterial({ vertexColors: true }), total)
  const wisps = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.7, 1), steam(), total + 1)
  for (const mesh of [cups, dishes, seats, wisps]) mesh.frustumCulled = false
  stage.scene.add(seats, dishes, cups, wisps)

  const matrix = new THREE.Matrix4()
  const turn = new THREE.Quaternion()
  const flip = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI)
  const size = new THREE.Vector3()
  const at = new THREE.Vector3()
  const up = new THREE.Vector3(0, 1, 0)

  const places = hidingPlaces(stage.campus, map)
  const onStool = COFFEES.map(({ id }) => places[id][2] === undefined)
  const spots = COFFEES.map(({ id }) => {
    const [x, z, ledge] = places[id]
    if (ledge !== undefined) return new THREE.Vector3(x, ledge, z)
    const [px, pz] = clearNear(stage, x, z)
    return new THREE.Vector3(px, stage.ground.heightAt(px, pz) + STOOL, pz)
  })

  /** The ones on ledges, whose height has still to be looked up. That takes a moment each, so it is one a frame, and they are not drawn before. */
  const unsettled = COFFEES.map((_, i) => i).filter(i => !onStool[i])
  const settle = () => {
    const i = unsettled.pop()
    if (i === undefined) return
    const { x, z } = spots[i]
    const floor = stage.ground.heightAt(x, z)
    spots[i].y = surfaceUnder(stage, x, z, floor + 1.6, floor + 0.25) ?? spots[i].y
    near = -1
  }

  /** A finished tumbler goes upside down in its dish, as is right. It takes the next place among those drawn. */
  const place = (i: number, slot: number) => {
    const { x, y, z } = spots[i]
    const empty = found.has(COFFEES[i].id)
    turn.setFromAxisAngle(up, i * 1.7)
    size.setScalar(SIZE)
    dishes.setMatrixAt(slot, matrix.compose(at.set(x, y, z), turn, size))
    cups.setMatrixAt(slot, matrix.compose(at.set(x, y + (empty ? 0.102 : 0.006) * SIZE, z), empty ? flip : turn, size))
    size.setScalar(onStool[i] ? 1 : 0)
    seats.setMatrixAt(slot, matrix.compose(at.set(x, y - STOOL, z), turn.identity(), size))
  }
  /** Steam keeps one place per tumbler, and has no size while its tumbler is empty or not drawn. */
  const wisp = (i: number, seen: boolean) => {
    const { x, y, z } = spots[i]
    size.setScalar(seen && !found.has(COFFEES[i].id) ? 1 : 0)
    wisps.setMatrixAt(i, matrix.compose(at.set(x, y + 0.085 * SIZE, z), turn.identity(), size))
  }

  let near = -1
  /** Only the tumblers near enough to make out are drawn: all twelve, from everywhere, were a tenth of what a phone may draw. */
  const sift = () => {
    const { x, z } = stage.camera.position
    let mask = 0
    for (let i = 0; i < total; i++) {
      const dx = spots[i].x - x
      const dz = spots[i].z - z
      if (dx * dx + dz * dz < SEEN * SEEN && !unsettled.includes(i)) mask |= 1 << i
    }
    if (mask === near) return
    near = mask
    let slot = 0
    for (let i = 0; i < total; i++) {
      const seen = (mask & (1 << i)) !== 0
      if (seen) place(i, slot++)
      wisp(i, seen)
    }
    for (const mesh of [cups, dishes, seats]) {
      mesh.count = slot
      mesh.visible = slot > 0
      mesh.instanceMatrix.needsUpdate = true
    }
    wisps.instanceMatrix.needsUpdate = true
  }

  let giant: THREE.Mesh | null = null
  /** The prize: from now on the clock tower has a tumbler on it. */
  const crown = () => {
    if (giant) return
    const top = surfaceUnder(stage, TOWER[0], TOWER[1], 60, 8) ?? TOWER_TOP
    giant = new THREE.Mesh(mergeGeometries([tumbler(40).translate(0, 0.006, 0), davara(40)])!,
      new THREE.MeshPhongMaterial({ vertexColors: true, color: '#ffd27a', specular: '#fff3d0', shininess: 60, side: THREE.DoubleSide }))
    giant.scale.setScalar(GIANT)
    giant.position.set(TOWER[0], top, TOWER[1])
    giant.castShadow = true
    stage.scene.add(giant)
    size.setScalar(6)
    wisps.setMatrixAt(total, matrix.compose(at.set(TOWER[0], top + 0.085 * GIANT, TOWER[1]), turn.identity(), size))
    wisps.instanceMatrix.needsUpdate = true
  }

  size.setScalar(0)
  wisps.setMatrixAt(total, matrix.compose(at, turn, size))
  sift()
  if (found.size === total) crown()

  const drink = (i: number) => {
    const { id } = COFFEES[i]
    if (found.has(id)) return
    found.add(id)
    remember('coffee', [...found])
    near = -1
    sift()
    if (found.size === total) crown()
    onFind(id, found.size)
  }
  const offers = COFFEES.map((_, i) => ({ text: 'drink the filter coffee', distance: 0, run: () => drink(i) }))
  let smelt = -1

  return {
    total, found, spots,
    update() {
      settle()
      sift()
      // All of it is kept out of sight until its shaders are ready.
      if (!stage.player.enabled || found.size === total || cups.parent?.visible === false) return
      const { x, y, z } = stage.player.position
      for (let i = 0; i < total; i++) {
        const spot = spots[i]
        const away = Math.hypot(spot.x - x, spot.z - z)
        if (away > SMELL || found.has(COFFEES[i].id) || unsettled.includes(i)) continue
        if (smelt !== i) {
          smelt = i
          stage.bus.emit('say', { text: 'you can smell filter coffee', tone: 'plain' })
        }
        if (away < REACH && Math.abs(spot.y - y) < 2.4) {
          offers[i].distance = away
          stage.offer(offers[i])
        }
      }
    },
  }
}
export type Coffee = ReturnType<typeof brewCoffee>
