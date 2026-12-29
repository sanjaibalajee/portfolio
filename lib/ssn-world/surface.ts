import * as THREE from 'three'
import type { Stage } from './stage'

const CROWD = 2000

/** The highest point of a mesh right under a spot, between two heights. Only for one that is not moved, turned or stretched. */
function topOf(geometry: THREE.BufferGeometry, side: THREE.Side, x: number, z: number, from: number, to: number) {
  const { position } = geometry.attributes
  const p = position.array
  const size = position.itemSize
  const index = geometry.index?.array
  const end = Math.min(index?.length ?? position.count, geometry.drawRange.start + geometry.drawRange.count)
  let top = -Infinity
  // Written out plainly, with nothing made along the way: it goes through some forty thousand triangles.
  for (let i = geometry.drawRange.start; i + 2 < end; i += 3) {
    const a = (index ? index[i] : i) * size
    const b = (index ? index[i + 1] : i + 1) * size
    const c = (index ? index[i + 2] : i + 2) * size
    const ax = p[a] - x
    const bx = p[b] - x
    const cx = p[c] - x
    if ((ax > 0 && bx > 0 && cx > 0) || (ax < 0 && bx < 0 && cx < 0)) continue
    const az = p[a + 2] - z
    const bz = p[b + 2] - z
    const cz = p[c + 2] - z
    if ((az > 0 && bz > 0 && cz > 0) || (az < 0 && bz < 0 && cz < 0)) continue
    // How much of each corner there is in the point underneath. All of one sign means it is inside; positive, that it faces up.
    const u = bz * cx - bx * cz
    const v = cz * ax - cx * az
    const w = az * bx - ax * bz
    const area = u + v + w
    if (!area || (side === THREE.FrontSide && area < 0) || (side === THREE.BackSide && area > 0)) continue
    if (u / area < 0 || v / area < 0 || w / area < 0) continue
    const y = (u * p[a + 1] + v * p[b + 1] + w * p[c + 1]) / area
    if (y <= from && y >= to && y > top) top = y
  }
  return top
}

/** Whether a mesh could reach a spot at all, going by the ball three keeps round it. */
function near({ boundingSphere: ball }: THREE.BufferGeometry, x: number, z: number) {
  return !ball || Math.hypot(ball.center.x - x, ball.center.z - z) <= ball.radius
}

const STILL = new THREE.Matrix4()
const ray = new THREE.Raycaster()
const DOWN = new THREE.Vector3(0, -1, 0)

/**
 * The height of whatever solid thing is under a point, looking down from `from` to `to`. Null when there is nothing.
 * Nearly all of campus is a few big meshes that never move, and those are read directly: a raycaster takes a hundred times as long.
 */
export function surfaceUnder({ scene }: Stage, x: number, z: number, from: number, to: number) {
  const others: THREE.Object3D[] = []
  let top = -Infinity
  scene.updateMatrixWorld()
  scene.traverse(object => {
    if (!(object instanceof THREE.Mesh) || (object instanceof THREE.InstancedMesh && object.count > CROWD)) return
    const material = [object.material].flat()[0] as THREE.Material
    if (!object.visible || material.transparent || material.alphaTest || material instanceof THREE.ShaderMaterial) return
    const plain = object.type === 'Mesh' && !(object instanceof THREE.InstancedMesh || object instanceof THREE.BatchedMesh) && !Array.isArray(object.material)
    const { position, normal } = object.geometry.attributes
    if (plain && position instanceof THREE.BufferAttribute && !position.normalized && normal && object.matrixWorld.equals(STILL)) {
      if (near(object.geometry, x, z)) top = Math.max(top, topOf(object.geometry, material.side, x, z, from, to))
    } else others.push(object)
  })
  ray.set(new THREE.Vector3(x, from, z), DOWN)
  ray.near = 0
  ray.far = from - to
  const hit = ray.intersectObjects(others, false)[0]
  if (hit) top = Math.max(top, hit.point.y)
  return top === -Infinity ? null : top
}
