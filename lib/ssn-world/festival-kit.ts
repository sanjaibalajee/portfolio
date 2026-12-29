import * as THREE from 'three'
import type { Avatar } from '../ssn-live/avatar'
import type { Social } from '../ssn-live/social'
import type { Bursts } from './festival-bursts'
import type { Happening } from './festival-calendar'
import type { Shared } from './festival-share'
import type { Actor, Troupe } from './festival-troupe'
import type { Stage } from './stage'

/** What every show is given. */
export type Kit = {
  stage: Stage
  troupe: Troupe
  bursts: Bursts
  shared: Shared
  /** Null while nobody else is reachable. Everything works without it. */
  social: () => Social | null
  /** 1 while there is electricity. */
  power: number
  /** Shows the visitor in other colours for a while, to themselves and to everyone else. Null puts them back as they were. */
  wear: (change: ((avatar: Avatar) => Avatar) | null) => void
  /** Low, mid, high: how many of something each tier can afford. */
  of: <T>(low: T, mid: T, high: T) => T
}

/** One thing going on, built shortly before it starts and cleared away after it. */
export type Show = {
  /** `at` is seconds since the event began, below nought while people are still arriving. */
  update: (delta: number, at: number) => void
  dispose: () => void
}
export type Maker = (kit: Kit, event: Happening) => Show

/** Picks by how much the visitor's machine can do. */
export const byTier = ({ tier }: Stage) => <T>(low: T, mid: T, high: T) => (tier === 'low' ? low : tier === 'mid' ? mid : high)

/** Puts things in the scene and remembers to clear them all away. */
export function createBin(stage: Stage) {
  const objects: THREE.Object3D[] = []
  const stops: (() => void)[] = []
  return {
    add<T extends THREE.Object3D>(object: T, name: string): T {
      object.name = `festival-${name}`
      stage.scene.add(object)
      objects.push(object)
      return object
    },
    also: (stop: () => void) => void stops.push(stop),
    /** Nothing in here moves again, so nobody need work out where it is every frame. */
    fix() {
      for (const object of objects) {
        object.updateMatrix()
        object.matrixAutoUpdate = false
      }
    },
    /** `kept` are materials that belong to somebody else. */
    empty(...kept: THREE.Material[]) {
      stops.forEach(stop => stop())
      for (const object of objects) {
        object.removeFromParent()
        object.traverse(part => {
          if (!(part instanceof THREE.Mesh || part instanceof THREE.Points || part instanceof THREE.Line)) return
          part.geometry.dispose()
          if (part instanceof THREE.InstancedMesh) part.dispose()
          for (const material of [part.material].flat() as THREE.Material[]) {
            if (kept.includes(material)) continue
            ;(material as THREE.MeshBasicMaterial).map?.dispose()
            material.dispose()
          }
        })
      }
      objects.length = stops.length = 0
    },
  }
}

/** Something drawn once with a 2d brush and then used as a picture. `sharp` below 1 draws the same thing on a smaller canvas. */
export function painted(wide: number, tall: number, draw: (brush: CanvasRenderingContext2D) => void, sharp = 1) {
  const canvas = document.createElement('canvas')
  canvas.width = wide * sharp
  canvas.height = tall * sharp
  const brush = canvas.getContext('2d')
  if (brush) {
    brush.scale(sharp, sharp)
    draw(brush)
  }
  const picture = new THREE.CanvasTexture(canvas)
  picture.colorSpace = THREE.SRGBColorSpace
  picture.anisotropy = 4
  return picture
}

export const awayFrom = ({ player }: Stage, x: number, z: number) => Math.hypot(player.position.x - x, player.position.z - z)
/** From the camera, for things that are only worth doing when somebody can see them. */
export const seenFrom = ({ camera }: Stage, x: number, z: number) => Math.hypot(camera.position.x - x, camera.position.z - z)
export const smooth = THREE.MathUtils.smoothstep
/** Part of the way from one heading to another, the short way round. */
export const turnTo = (from: number, to: number, by: number) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * by
/** A number from 0 to 1 that depends only on `n`. */
export const chance = (n: number) => {
  const s = Math.sin(n * 127.1 + 11.7) * 43758.5453
  return s - Math.floor(s)
}

/** Gives a crowd things to do in turn, everybody changing at a different moment. `apart` and `each` are seconds. */
export function taking(actors: Actor[], acts: readonly number[], at: number, apart: number, each: number) {
  for (let i = 0; i < actors.length; i++) {
    const turn = i + Math.floor((at + i * apart) / each)
    actors[i].act = acts[((turn % acts.length) + acts.length) % acts.length]
  }
}
