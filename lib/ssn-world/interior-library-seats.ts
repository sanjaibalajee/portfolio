import * as THREE from 'three'

/** Something that stands in many places: its full model, and a plainer one for beyond `far` metres, where nobody can tell. */
export type Spread = { full: THREE.BufferGeometry; plain?: THREE.BufferGeometry; far?: number; at: THREE.Matrix4[] }

/** A room is only as wide as it is, so anything this near is drawn wherever you look. */
const BESIDE = 2.2

/**
 * Chairs and tables, a hundred of them: those behind you are left out and those across the room are drawn plainer.
 * Call `update` with the camera once a frame; it only touches the graphics card when something has changed.
 */
export function createSpread({ full, plain, far = 9, at }: Spread, material: THREE.Material) {
  const meshes = (plain ? [full, plain] : [full]).map(geometry => {
    const mesh = new THREE.InstancedMesh(geometry, material, at.length)
    mesh.frustumCulled = false
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    at.forEach((matrix, i) => mesh.setMatrixAt(i, matrix))
    return mesh
  })
  if (plain) meshes[1].count = 0
  const places = at.map(({ elements }) => ({ x: elements[12], z: elements[14] }))
  /** Which model each one is drawn with now: 0 none, 1 full, 2 plain. */
  const shown = new Uint8Array(at.length).fill(1)
  const gaze = new THREE.Vector3()

  const update = (camera: THREE.PerspectiveCamera) => {
    camera.getWorldDirection(gaze)
    const flat = Math.hypot(gaze.x, gaze.z)
    // Half the width of the picture, as a slope, and a little over. Looking steeply down, everything is in it.
    const wide = Math.tan((camera.fov * Math.PI) / 360) * camera.aspect * 1.15
    const steep = flat < 0.75
    let changed = false
    for (let i = 0; i < places.length; i++) {
      const dx = places[i].x - camera.position.x
      const dz = places[i].z - camera.position.z
      const away = Math.hypot(dx, dz)
      const ahead = (dx * gaze.x + dz * gaze.z) / flat
      const aside = Math.abs(dx * gaze.z - dz * gaze.x) / flat
      const seen = steep || away < BESIDE || (ahead > 0 && aside < ahead * wide + BESIDE)
      // Half a metre of leeway, so that nothing flickers between the two.
      const near = away < (shown[i] === 2 ? far - 0.5 : far)
      const next = seen ? (near || !plain ? 1 : 2) : 0
      if (next === shown[i]) continue
      shown[i] = next
      changed = true
    }
    if (!changed) return
    meshes.forEach((mesh, model) => {
      let used = 0
      for (let i = 0; i < places.length; i++) if (shown[i] === model + 1) mesh.setMatrixAt(used++, at[i])
      mesh.count = used
      mesh.visible = used > 0
      mesh.instanceMatrix.needsUpdate = true
    })
  }
  return { meshes, update }
}
