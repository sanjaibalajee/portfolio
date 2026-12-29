import * as THREE from 'three'
import { DOOR } from './common-room-plan'
import { createLevels, GLOW, litMaterial, Model } from './common-room-model'
import type { Stage, Tag } from './stage'

/** The outside of the common room: a painted sign, a mat, a heap of slippers and two windows that are lit at night. One draw. */
export function dressDoor(stage: Stage) {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 32
  const c = canvas.getContext('2d')
  if (c) {
    c.fillStyle = '#1d4f55'
    c.fillRect(0, 0, 256, 32)
    c.strokeStyle = c.fillStyle = '#f6e7bf'
    c.strokeRect(2.5, 2.5, 251, 27)
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.font = '600 19px ui-sans-serif,system-ui,sans-serif'
    c.fillText('common room', 86, 17)
    c.font = '600 12px ui-sans-serif,system-ui,sans-serif'
    c.fillStyle = '#e9b949'
    c.fillText('open. mostly', 202, 17)
    c.fillStyle = '#ffffff'
    c.fillRect(0, 0, 2, 2)
  }
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace

  const [x, z] = DOOR
  const wall = z - 0.04
  const model = new Model()
  const plain = { region: [0.002, 0.98, 0.003, 0.99] as const }
  // Facing north, so everything printed is turned about.
  model.sheet('#ffffff', 2.3, 0.29, [x, 2.5, wall - 0.05], { turn: [0, Math.PI, 0], region: [0, 0, 1, 1], glow: GLOW.bulbs })
  model.box('#4b3222', 2.38, 0.36, 0.04, [x, 2.5, wall - 0.02], plain)
  model.box('#6b4429', 1.16, 2.12, 0.05, [x, 1.06, wall], plain)
  model.box('#cda15f', 0.96, 1.98, 0.02, [x, 1.02, wall - 0.03], { ...plain, glow: GLOW.bulbs })
  for (const [middle, wide] of [[x - 3, 1.5], [x + 3.4, 1.5]] as const) {
    model.box('#efe6d2', wide + 0.16, 1.26, 0.05, [middle, 1.6, wall], plain)
    model.box('#c99a58', wide, 1.1, 0.02, [middle, 1.6, wall - 0.03], { ...plain, glow: GLOW.bulbs })
    for (let i = 1; i < 6; i++) model.box('#3a4043', 0.018, 1.1, 0.02, [middle + (i / 6 - 0.5) * wide, 1.6, wall - 0.05], plain)
    model.box('#3a4043', wide, 0.018, 0.02, [middle, 1.6, wall - 0.05], plain)
  }
  model.box('#7a2f3a', 1, 0.02, 0.56, [x, 0.03, z - 0.5], plain)
  for (const side of [-1, 1]) model.box('#d6a550', 0.05, 0.022, 0.56, [x + side * 0.42, 0.031, z - 0.5], plain)
  const slippers = ['#2f7f86', '#c8553d', '#e3b94f', '#33507e', '#d9d6cd']
  slippers.forEach((tint, i) => {
    for (const foot of [0, 1]) model.pillow(tint, 0.09, 0.035, 0.25, [x + 0.85 + (i % 3) * 0.27 + foot * 0.11, 0.035, z - 0.3 - Math.floor(i / 3) * 0.32 - foot * 0.05 * (i % 2)], { ...plain, turn: [0, Math.sin(i * 5 + foot) * 0.5, 0] }, 0.45, 2)
  })
  for (let i = 0; i < 9; i++) model.put(new THREE.OctahedronGeometry(0.045), i % 2 ? '#ffd98f' : '#ffb27a', [x - 1.9 + i * 0.475, 2.92 - Math.abs(Math.sin(i * 0.8)) * 0.14, wall - 0.1], { ...plain, glow: GLOW.bulbs })

  const levels = createLevels()
  const geometry = model.geometry((_x, _y, _z, _nx, ny, nz, into, at) => {
    into[at] = 0.62 + 0.3 * Math.max(0, ny) - 0.12 * nz
    into[at + 1] = into[at + 3] = 0
    into[at + 2] = 0.16
  })
  const material = litMaterial(levels, map)
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = 'common-room-door'
  stage.scene.add(mesh)
  const tag: Tag = { text: 'common room', at: new THREE.Vector3(x, 3.6, z), kind: 'place', reach: 70 }

  return {
    update() {
      const { air, renderer, camera, player } = stage
      const away = Math.hypot(camera.position.x - x, camera.position.z - z)
      mesh.visible = away < 150
      if (away > 150) return
      levels.uGain.value = 1 / Math.max(0.3, renderer.toneMappingExposure || 1)
      levels.uLevels.value.set(0.1 + 1.05 * (1 - air.night) * (1 - 0.3 * air.cloud), 0, 0.12 + 0.4 * air.night, 0)
      levels.uBase.value.setScalar(0.04)
      if (player.enabled && player.position.z < z) stage.tags.push(tag)
    },
    dispose() {
      mesh.removeFromParent()
      geometry.dispose()
      material.dispose()
      map.dispose()
    },
  }
}
