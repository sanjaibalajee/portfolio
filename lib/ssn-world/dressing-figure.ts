import * as THREE from 'three'
import type { Avatar } from '../ssn-live/avatar'
import { createFigure as createReal } from './figure'

/** What the wardrobe and the mirror ask of a figure. `createFigure` below gives them the people system's own, behind this small interface. */
export type Mood = 'idle' | 'walk' | 'spin' | 'pose' | 'dance' | 'hop' | 'wave' | 'swing' | 'strum'

export type Figure = {
  /** Feet at its origin, facing +z, in metres. */
  object: THREE.Object3D
  set: (avatar: Avatar) => void
  /** Call every frame. `since` is seconds since the mood began, `pace` how fast it walks (0 to 1). */
  move: (mood: Mood, since: number, time: number, pace?: number) => void
  dispose: () => void
}

type Triple = [number, number, number]

const tone = new THREE.Color()

/**
 * Collects simple solids, each with a colour, and bakes them into one geometry.
 * With `flat` light in mind, faces are shaded a little by which way they point, so a box still reads as a box.
 */
export class Clay {
  private position: number[] = []
  private normal: number[] = []
  private colour: number[] = []
  private turn = new THREE.Euler()
  private matrix = new THREE.Matrix4()

  constructor(readonly fine: boolean, private flat = false) {}

  add(source: THREE.BufferGeometry, colour: string) {
    const geometry = source.index ? source.toNonIndexed() : source
    const [spots, normals] = [geometry.getAttribute('position'), geometry.getAttribute('normal')]
    tone.set(colour)
    for (let i = 0; i < spots.count; i++) {
      this.position.push(spots.getX(i), spots.getY(i), spots.getZ(i))
      this.normal.push(normals.getX(i), normals.getY(i), normals.getZ(i))
      const ny = normals.getY(i)
      const k = this.flat ? 0.86 + 0.14 * ny - 0.07 * Math.abs(normals.getX(i)) : 1
      this.colour.push(tone.r * k, tone.g * k, tone.b * k)
    }
    source.dispose()
    if (geometry !== source) geometry.dispose()
  }

  private place(geometry: THREE.BufferGeometry, at: Triple, size: Triple, turn?: Triple) {
    geometry.scale(...size)
    if (turn) geometry.applyMatrix4(this.matrix.makeRotationFromEuler(this.turn.set(turn[0], turn[1], turn[2], 'YXZ')))
    return geometry.translate(...at)
  }

  box(colour: string, at: Triple, size: Triple, turn?: Triple) {
    this.add(this.place(new THREE.BoxGeometry(1, 1, 1), at, size, turn), colour)
  }

  ball(colour: string, at: Triple, size: Triple | number, turn?: Triple) {
    const [across, down] = this.fine ? [12, 9] : [7, 5]
    this.add(this.place(new THREE.SphereGeometry(1, across, down), at, typeof size === 'number' ? [size, size, size] : size, turn), colour)
  }

  /** Upright and tapered: `low` and `high` are the radii at `y0` and `y1`, `deep` flattens it front to back. */
  tube(colour: string, x: number, z: number, y0: number, y1: number, low: number, high: number, deep = 1) {
    this.add(new THREE.CylinderGeometry(high, low, y1 - y0, this.fine ? 12 : 7).scale(1, 1, deep).translate(x, (y0 + y1) / 2, z), colour)
  }

  /** Stands on `at` and points up unless turned. */
  cone(colour: string, at: Triple, radius: number, height: number, sides = 8, turn?: Triple, deep = 1) {
    const geometry = new THREE.ConeGeometry(radius, height, sides).translate(0, height / 2, 0).scale(1, 1, deep)
    this.add(this.place(geometry, at, [1, 1, 1], turn), colour)
  }

  ring(colour: string, at: Triple, radius: number, thick: number, turn?: Triple, arc = Math.PI * 2) {
    this.add(this.place(new THREE.TorusGeometry(radius, thick, 5, this.fine ? 14 : 8, arc), at, [1, 1, 1], turn), colour)
  }

  /** A thin rod between two points. */
  rod(colour: string, from: Triple, to: Triple, radius: number) {
    const [a, b] = [new THREE.Vector3(...from), new THREE.Vector3(...to)]
    const geometry = new THREE.CylinderGeometry(radius, radius, a.distanceTo(b), 5)
    geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()))
    this.add(geometry.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2), colour)
  }

  mesh(material: THREE.Material) {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3))
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3))
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colour, 3))
    geometry.computeBoundingSphere()
    return new THREE.Mesh(geometry, material)
  }
}

const ease = (t: number) => t * t * (3 - 2 * t)

const ACTS: Partial<Record<Mood, string>> = { pose: 'hips', dance: 'dance', hop: 'jump', wave: 'wave', swing: 'cheer', strum: 'strum' }

/** The people system's own figure, so the mirror and the wardrobe show exactly what everybody else will see. */
export function createFigure(first: Avatar): Figure {
  const figure = createReal(first)
  const object = new THREE.Group()
  object.add(figure.object)
  let last = -1
  let was: Mood | null = null
  return {
    object,
    set: avatar => figure.set(avatar),
    move(mood, since, time, pace = 0) {
      if (mood !== was) figure.play(ACTS[mood] ?? null)
      was = mood
      figure.walk(mood === 'walk' ? pace * 4.6 : 0)
      const t = Math.min(1, since / 0.9)
      figure.object.rotation.y = mood === 'spin' ? ease(t) * Math.PI * 2 : mood === 'swing' ? Math.sin(Math.min(1, since / 0.55) * Math.PI) * 0.8 : 0
      figure.object.position.y = mood === 'spin' ? Math.sin(t * Math.PI) * 0.06 : 0
      figure.update(last < 0 ? 0 : time - last)
      last = time
    },
    dispose: () => figure.dispose(),
  }
}
