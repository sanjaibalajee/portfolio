/** Turning shadows off on a device that can't keep up: the new shaders are there before anything is drawn with them. */
import assert from 'node:assert/strict'
import { before, test } from 'node:test'
import * as THREE from 'three'
import { canvas, fakeCard, openPage } from './fake-card'

before(openPage)

function scenery() {
  const { card, context } = fakeCard()
  const renderer = new THREE.WebGLRenderer({ canvas: canvas(context), context: context as WebGL2RenderingContext })
  renderer.shadowMap.enabled = true
  const scene = new THREE.Scene()
  const sun = new THREE.DirectionalLight()
  sun.castShadow = true
  scene.add(sun, new THREE.HemisphereLight())
  const thing = (material: THREE.Material) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(), material)
    mesh.receiveShadow = true
    mesh.frustumCulled = false
    return mesh
  }
  scene.add(thing(new THREE.MeshLambertMaterial()), thing(new THREE.MeshStandardMaterial()), thing(new THREE.MeshPhongMaterial({ transparent: true, side: THREE.DoubleSide })))
  const camera = new THREE.PerspectiveCamera()
  const draw = () => {
    const had = card.programs
    renderer.render(scene, camera)
    return card.programs - had
  }
  draw()
  return { card, renderer, scene, camera, thing, draw }
}

test('no shader is made while drawing, neither before the change nor after it', async () => {
  const { shadowsOff } = await import('../../lib/ssn-world/shadows-off')
  const { card, renderer, scene, camera, thing, draw } = scenery()
  assert.equal(draw(), 0)
  let indoors = false
  card.ready = false
  const work = shadowsOff(renderer, scene, camera, () => indoors)
  const had = card.programs
  let waited = 0
  let late: THREE.Mesh | null = null
  for (let step = work.next(), i = 0; !step.done; step = work.next(), i++) {
    assert.ok(renderer.shadowMap.enabled, 'shadows stay until everything is ready')
    assert.equal(draw(), 0)
    if (i === 1) {
      indoors = true
      const now = card.programs
      assert.equal(work.next().value, 'wait')
      assert.equal(card.programs, now, 'nothing is made for the lamps of a room')
      indoors = false
      // Something that turns up half way.
      scene.add(late = thing(new THREE.MeshToonMaterial()))
      renderer.compile(late, camera, scene)
    }
    if (step.value === 'wait' && ++waited > 3) card.ready = true
  }
  assert.ok(waited > 3, 'it waits for the shaders to be ready')
  assert.ok(card.programs > had)
  assert.equal(renderer.shadowMap.enabled, false)
  assert.equal(draw(), 0)
})

test('the fake card does notice when everything is made again in one picture', () => {
  const { renderer, scene, draw } = scenery()
  renderer.shadowMap.enabled = false
  scene.traverse(object => {
    if (object instanceof THREE.Mesh) object.material.needsUpdate = true
  })
  assert.ok(draw() >= 3)
})
