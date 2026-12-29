import type * as THREE from 'three'
import type { Chore } from './bit-by-bit'

type Made = { isReady?: () => boolean; getUniforms: () => unknown; getAttributes: () => unknown }

/**
 * Turns shadows off for good. That takes another shader for nearly everything there is, and whoever needs it has the
 * least time to spare, so those are made beforehand, one thing at a time, while the old ones go on drawing.
 * Nothing is made while `away`: another picture is being drawn then, with other lights, which would need others again.
 */
export function* shadowsOff(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, away: () => boolean): Chore {
  const known = new Set<unknown>(renderer.info.programs)
  const seen = new Set<THREE.Object3D>()
  // Whatever was put in the scene meanwhile needs one too.
  for (let next: THREE.Object3D | undefined; (next = scene.children.find(object => !seen.has(object)));) {
    if (away()) {
      yield 'wait'
      continue
    }
    seen.add(next)
    renderer.shadowMap.enabled = false
    try {
      renderer.compile(next, camera, scene)
    } finally {
      renderer.shadowMap.enabled = true
    }
    // Asked for again as it was, which costs little, so that it goes on being drawn as it was.
    renderer.compile(next, camera, scene)
    yield
  }
  for (const each of [...renderer.info.programs ?? []] as unknown as Made[]) {
    if (known.has(each)) continue
    // Asking a shader anything before the browser has finished it holds the page up until it has.
    while (each.isReady?.() === false) yield 'wait'
    each.getUniforms()
    each.getAttributes()
    yield
  }
  while (away()) yield 'wait'
  renderer.shadowMap.enabled = false
  scene.traverse(object => {
    const { material } = object as THREE.Mesh
    if (material) for (const each of [material].flat()) each.needsUpdate = true
  })
}
