import * as THREE from 'three'
import { indoors } from './interior-room'
import { shared } from './materials'
import type { Stage } from './stage'
import type { Point } from './types'
import type { Wayfinder } from './wayfinding'

/** Somewhere you are walking by yourself. */
export type Journey = {
  label: string
  goal: Point
  /** What to face on getting there. */
  look?: Point
  /** Metres of path still to go. */
  metres: number
}

/** Which way to go from here, in the world, and how fast: 0.94 walks and 1 runs. */
export type Wish = { x: number; z: number; push: number }

const POINTS = 26
const LOOK_AGAIN = 0.22
const DOTS = 22
const APART = 2.1
/** Closer than this and you are there. */
const THERE = 1.25
/** Further than this and it is worth running. */
const RUN_FROM = 13
/** Seconds without getting any closer before trying round the side, and how many times to try. */
const [PATIENCE, TRIES] = [1.6, 4]

type Traveller = { position: { x: number; z: number }; speed: number }

/** Follows the paths to a goal, one short stretch at a time. No drawing and no page, so it can be tested. */
export function createRoute(ways: Pick<Wayfinder, 'aim' | 'distance' | 'trace'>, blocked: (x: number, z: number) => boolean) {
  const line = new Float32Array(POINTS * 2)
  const wish: Wish = { x: 0, z: 0, push: 0 }
  let points = 0
  let journey: Journey | null = null
  let since = 0
  let aimX = 0
  let aimZ = 0
  let nearest = Infinity
  let waited = 0
  let tries = 0
  let aside = 0

  const open = (x: number, z: number, tx: number, tz: number) => {
    const steps = Math.ceil(Math.hypot(tx - x, tz - z) / 0.7)
    for (let i = 1; i <= steps; i++) if (blocked(x + ((tx - x) * i) / steps, z + ((tz - z) * i) / steps)) return false
    return true
  }

  /** Aims for the furthest bit of path that can be reached in a straight line, which rounds the corners off. */
  const lookAhead = (x: number, z: number, speed: number) => {
    if (!journey) return
    points = ways.trace(x, z, line)
    journey.metres = Math.max(ways.distance(x, z), 0)
    const [gx, gz] = journey.goal
    if (journey.metres < 9 && open(x, z, gx, gz)) {
      aimX = gx
      aimZ = gz
      return
    }
    const reach = 3.4 + speed * 0.5
    let last = -1
    for (let i = 1; i < points; i++) {
      const away = Math.hypot(line[i * 2] - x, line[i * 2 + 1] - z)
      if (last >= 0 && (away > reach || !open(x, z, line[i * 2], line[i * 2 + 1]))) break
      last = i
    }
    if (last < 0) {
      aimX = gx
      aimZ = gz
    } else {
      aimX = line[last * 2]
      aimZ = line[last * 2 + 1]
    }
  }

  return {
    line,
    get points() { return points },
    get journey() { return journey },
    /** Sets off. False when there is no way there on foot. */
    begin(goal: Point, label: string, x: number, z: number, look?: Point) {
      ways.aim(goal)
      const metres = ways.distance(x, z)
      if (!Number.isFinite(metres)) return false
      journey = { goal, label, look, metres }
      since = Infinity
      nearest = Infinity
      waited = tries = aside = 0
      return true
    },
    end() {
      journey = null
      points = 0
    },
    /** `there` and `stuck` end the journey; otherwise the way to go. */
    steer(delta: number, { position: { x, z }, speed }: Traveller): Wish | 'there' | 'stuck' {
      if (!journey) return 'there'
      since += delta
      if (since > LOOK_AGAIN) {
        since = 0
        lookAhead(x, z, speed)
      }
      const [gx, gz] = journey.goal
      const straight = Math.hypot(gx - x, gz - z)
      if (straight < THERE || (journey.metres < 1 && straight < 7)) return 'there'
      const left = Math.max(journey.metres, straight)
      if (left < nearest - 0.4) {
        nearest = left
        waited = 0
      } else waited += delta
      if (waited > PATIENCE) {
        waited = 0
        if (++tries > TRIES) return 'stuck'
        aside = 0.7
        nearest = Infinity
      }
      let dx = aimX - x
      let dz = aimZ - z
      const far = Math.hypot(dx, dz) || 1
      dx /= far
      dz /= far
      if (aside > 0) {
        // Something is in the way that the paths know nothing about: step round it, one side and then the other.
        aside -= delta
        const side = tries % 2 ? 1 : -1
        const [sx, sz] = [-dz * side, dx * side]
        dx = dx * 0.35 + sx
        dz = dz * 0.35 + sz
        const size = Math.hypot(dx, dz)
        dx /= size
        dz /= size
      }
      wish.x = dx
      wish.z = dz
      wish.push = left > RUN_FROM && aside <= 0 ? 1 : 0.94
      return wish
    },
  }
}

/** Pale dots along the way and a ring at the end of it. The gold ones belong to the semester. */
function drawTrail(stage: Stage) {
  const paint = (geometry: THREE.BufferGeometry, count: number) => {
    const mesh = new THREE.InstancedMesh(geometry, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uTime: shared.time },
      vertexShader: 'varying float vFade;varying vec2 vAt;void main(){vFade=length(instanceMatrix[1].xyz);vAt=position.xz;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position.x,0.,position.z,1.);}',
      fragmentShader: 'uniform float uTime;varying float vFade;varying vec2 vAt;void main(){float d=length(vAt);float ring=smoothstep(1.,.93,d)*(.35+.65*smoothstep(.62,.7,d)+.2*sin(uTime*3.-d*5.));gl_FragColor=vec4(.9,.97,1.,vFade*ring);}',
    }), count)
    mesh.frustumCulled = false
    mesh.renderOrder = 5
    mesh.visible = false
    mesh.userData.maker = 'controls'
    stage.scene.add(mesh)
    return mesh
  }
  const disc = new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2)
  const dots = paint(disc, DOTS)
  const mark = paint(disc.clone(), 1)
  const matrix = new THREE.Matrix4()
  const turn = new THREE.Quaternion()
  const at = new THREE.Vector3()
  const size = new THREE.Vector3()
  const put = (mesh: THREE.InstancedMesh, i: number, x: number, z: number, wide: number, strength: number) =>
    mesh.setMatrixAt(i, matrix.compose(at.set(x, stage.ground.heightAt(x, z) + 0.13, z), turn, size.set(wide, Math.max(0.001, strength), wide)))

  return {
    show(line: Float32Array, points: number, [gx, gz]: Point) {
      const { x, z } = stage.player.position
      let first = 0
      let closest = Infinity
      for (let i = 0; i < Math.min(points, 6); i++) {
        const away = Math.hypot(line[i * 2] - x, line[i * 2 + 1] - z)
        if (away < closest) {
          closest = away
          first = i
        }
      }
      let placed = 0
      let walked = 0
      let next = 1.6
      for (let i = first + 1; i < points && placed < DOTS; i++) {
        const [ax, az, bx, bz] = [line[i * 2 - 2], line[i * 2 - 1], line[i * 2], line[i * 2 + 1]]
        const length = Math.hypot(bx - ax, bz - az)
        for (; length && next <= walked + length && placed < DOTS; next += APART) {
          const t = (next - walked) / length
          put(dots, placed++, ax + (bx - ax) * t, az + (bz - az) * t, 0.17, 0.95 * (1 - (placed / DOTS) ** 2))
        }
        walked += length
      }
      dots.count = placed
      dots.instanceMatrix.needsUpdate = true
      put(mark, 0, gx, gz, 1.15, 1)
      mark.instanceMatrix.needsUpdate = true
      dots.visible = placed > 0
      mark.visible = true
    },
    hide() {
      dots.visible = mark.visible = false
    },
  }
}

const near = new THREE.Vector3()
const ray = new THREE.Vector3()

/** The spot of open ground under a point on the screen (each -1 to 1), or null for the sky, a wall or somewhere too far off. */
export function groundAt(stage: Stage, topOf: (x: number, z: number) => number, sx: number, sy: number): Point | null {
  const { camera, ground } = stage
  near.setFromMatrixPosition(camera.matrixWorld)
  ray.set(sx, sy, 0.5).unproject(camera).sub(near).normalize()
  if (ray.y > -0.01) return null
  for (let t = 0.8; t < 150; t += Math.max(0.25, t * 0.012)) {
    const [x, y, z] = [near.x + ray.x * t, near.y + ray.y * t, near.z + ray.z * t]
    if (y <= ground.heightAt(x, z)) return [x, z]
    // The front of a building is as far as anyone can walk.
    if (y < topOf(x, z)) return [x - ray.x * 1.5, z - ray.z * 1.5]
  }
  return null
}

/** Walking somewhere by itself: the route, the dots on the ground and what is said at either end. */
export function createJourneys(stage: Stage, finder: Wayfinder) {
  const route = createRoute(finder.fork(), stage.ground.blocked)
  const trail = drawTrail(stage)
  let since = Infinity
  const end = () => {
    route.end()
    trail.hide()
  }
  return {
    get current() { return route.journey },
    /** The path ahead, for the maps. */
    route,
    begin(goal: Point, label: string, look?: Point) {
      if (indoors.room) {
        stage.bus.emit('say', { text: 'that is outside. go out first' })
        return false
      }
      const { x, z } = stage.player.position
      if (!route.begin(goal, label, x, z, look)) {
        stage.bus.emit('say', { text: 'no way there on foot from here' })
        return false
      }
      since = Infinity
      return true
    },
    end,
    steer(delta: number, traveller: Traveller): Wish | null {
      const { journey } = route
      if (!journey) return null
      if (indoors.room) {
        end()
        return null
      }
      const next = route.steer(delta, traveller)
      if (next === 'there' || next === 'stuck') {
        end()
        stage.bus.emit('say', next === 'there' ? { text: `${journey.label}. you walked it`, tone: 'good' } : { text: 'something is in the way. over to you' })
        return null
      }
      since += delta
      if (since > 0.1) {
        since = 0
        trail.show(route.line, route.points, journey.goal)
      }
      return next
    },
  }
}
export type Journeys = ReturnType<typeof createJourneys>
