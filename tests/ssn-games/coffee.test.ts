/** A tumbler on a ledge is offered, and smelt, only once it stands where it will be drawn. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as THREE from 'three'
import { brewCoffee } from '../../lib/ssn-world/coffee'
import { COFFEES } from '../../lib/ssn-world/coffee-spots'
import { bareStage } from '../ssn-traffic/world'

test('no tumbler is offered before it is drawn', () => {
  const ledges = ['tower', 'fountain'].map(id => COFFEES.findIndex(coffee => coffee.id === id))
  for (const i of ledges) {
    const { stage } = bareStage()
    const offered: string[] = []
    Object.assign(stage, { scene: new THREE.Scene(), offer: ({ text }: { text: string }) => offered.push(text) })
    const said: string[] = []
    stage.bus.on('say', ({ text }) => void said.push(text))
    const coffee = brewCoffee(stage, [], () => {})
    const [, , cups] = stage.scene.children as THREE.InstancedMesh[]
    const at = new THREE.Matrix4()
    const isDrawn = () => Array.from({ length: cups.count }, (_, j) => j).some(j => {
      cups.getMatrixAt(j, at)
      return Math.hypot(at.elements[12] - coffee.spots[i].x, at.elements[14] - coffee.spots[i].z) < 0.1
    })
    stage.camera.position.copy(coffee.spots[i])
    stage.player.position.copy(coffee.spots[i])
    stage.player.enabled = true
    let last = false
    for (let frame = 0; frame < 4; frame++) {
      offered.length = 0
      coffee.update()
      last = isDrawn()
      assert.equal(offered.length > 0, last, `frame ${frame}`)
      if (!last) assert.deepEqual(said, [])
    }
    assert.ok(last)
  }
})

test('nor while everything it came with is still hidden', () => {
  const { stage } = bareStage()
  const offered: string[] = []
  const said: string[] = []
  const wings = new THREE.Group()
  wings.visible = false
  Object.assign(stage, { scene: wings, offer: ({ text }: { text: string }) => offered.push(text) })
  stage.bus.on('say', ({ text }) => void said.push(text))
  const coffee = brewCoffee(stage, [], () => {})
  const spot = coffee.spots[COFFEES.findIndex(({ id }) => id === 'tower')]
  stage.camera.position.copy(spot)
  stage.player.enabled = true
  for (let frame = 0; frame < 10; frame++) {
    stage.player.position.copy(spot)
    coffee.update()
  }
  assert.deepEqual([offered, said], [[], []])
  // Its shaders are ready, and it moves into the scene itself.
  new THREE.Scene().add(...wings.children)
  coffee.update()
  assert.deepEqual([offered.length, said.length], [1, 1])
})
