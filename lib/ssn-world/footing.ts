import * as THREE from 'three'
import type { Stage } from './stage'
import type { Point } from './types'

const ELBOWS = Array.from({ length: 8 }, (_, i) => [Math.cos((i * Math.PI) / 4), Math.sin((i * Math.PI) / 4)])

/** The closest open ground to a spot, since trees and walls shift with the map and the quality setting. Slits between walls don't count. */
export function clearNear(stage: Stage, x: number, z: number): Point {
  const { blocked } = stage.ground
  for (const room of [1.2, 0]) for (let ring = 0; ring < 44; ring++) for (let i = 0; i < 12; i++) {
    const at: Point = [x + Math.cos((i * Math.PI) / 6) * ring * 0.5, z + Math.sin((i * Math.PI) / 6) * ring * 0.5]
    if (!blocked(...at) && ELBOWS.every(([dx, dz]) => !blocked(at[0] + dx * room, at[1] + dz * room))) return at
  }
  return [x, z]
}

const CROWD = 2000

/** The height of whatever solid thing is under a point, looking down from `from` to `to`. Null when there is nothing. */
export function surfaceUnder(stage: Stage, x: number, z: number, from: number, to: number) {
  const solid: THREE.Object3D[] = []
  stage.scene.updateMatrixWorld()
  stage.scene.traverse(object => {
    if (!(object instanceof THREE.Mesh) || (object instanceof THREE.InstancedMesh && object.count > CROWD)) return
    const material = [object.material].flat()[0] as THREE.Material
    if (object.visible && !material.transparent && !material.alphaTest && !(material instanceof THREE.ShaderMaterial)) solid.push(object)
  })
  const ray = new THREE.Raycaster(new THREE.Vector3(x, from, z), new THREE.Vector3(0, -1, 0), 0, from - to)
  return ray.intersectObjects(solid, false)[0]?.point.y ?? null
}
