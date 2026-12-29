import type * as THREE from 'three'
import type { Vec } from './ball'
import { cheer, createBrush, createFrame, createPose, drawFigure, SKINS, sit, stand, TINTS, upright, type Outfit } from './figures'
import { random } from './geo'
import type { Point } from './types'

const SHIRTS = [TINTS.sky, TINTS.maroon, TINTS.cream, TINTS.teal, TINTS.olive, TINTS.pink, TINTS.gold, TINTS.navy, TINTS.rust]
const LEGS = [TINTS.denim, TINTS.black, TINTS.navy, TINTS.cream]

/** Friends who came to watch, or came for the shade. Measured from the middle of the field they are watching. */
export function createWatchers(spots: Point[], parent: THREE.Object3D, light: boolean, still: boolean) {
  const next = random(41)
  const people = spots.map(([x, z], i) => ({
    x, z, sits: next() < 0.72, beat: next() * 6.3, keen: 0.5 + next() * 0.5,
    outfit: { shirt: SHIRTS[(i * 4) % SHIRTS.length], legs: LEGS[i % LEGS.length], hat: null, skin: SKINS[(i * 3) % SKINS.length], long: i % 3 === 1 } satisfies Outfit,
  }))
  const brush = createBrush(parent, true, people.length * 28, 1, false)
  const pose = createPose()
  const frame = createFrame()
  let joy = 0
  let gloom = 0
  let wait = 0
  let time = 0
  let shown = false
  const reach = light ? 45 : 130

  return {
    cheer() {
      joy = 2.6
    },
    groan() {
      gloom = 1.8
    },
    /** Redrawn a dozen times a second at most: nobody notices, and they are far away. */
    update(delta: number, eye: THREE.Vector3, watching: Vec) {
      let near = false
      for (const { x, z } of people) near ||= Math.hypot(x - eye.x, z - eye.z) < reach
      if (!near) {
        if (shown) brush.clear()
        if (shown) brush.flush()
        shown = false
        return
      }
      time += delta
      joy = Math.max(0, joy - delta)
      gloom = Math.max(0, gloom - delta)
      wait -= delta
      if (wait > 0 && shown) return
      wait = joy > 0 ? 0.04 : 0.09
      shown = true
      brush.clear()
      for (const { x, z, sits, beat, keen, outfit } of people) {
        const sway = still ? 0 : Math.sin(time * 0.7 + beat)
        const happy = Math.min(1, joy) * keen
        const beats = still ? 0.5 : 0.5 + 0.5 * Math.sin(time * 17 + beat)
        if (sits) sit(pose, happy > 0.05 ? happy * (0.55 + 0.45 * beats) : 0, sway)
        else {
          stand(pose, sway)
          if (happy > 0.05) cheer(pose, happy, beats)
        }
        // Heads in hands, more or less.
        pose.nod += Math.min(1, gloom) * 0.9 * keen
        upright(frame, x, 0, z, Math.atan2(x - watching.x, z - watching.z) + (beat - 3) * 0.05)
        brush.plain = light || Math.hypot(x - eye.x, z - eye.z) > 30
        drawFigure(brush, frame, pose, outfit)
        if (!light) brush.shadow(x, z, sits ? 0.5 : 0.35)
      }
      brush.flush()
    },
  }
}
