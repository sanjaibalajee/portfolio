import * as THREE from 'three'
import { codesOf, rowOf } from './controls-keys'
import type { Field } from './fields'
import type { Lamp } from './fixtures'
import type { Brush } from './figures'
import type { Stage } from './stage'

/** What the HUD shows while a game is on. */
export type Scoreline = {
  game: 'cricket' | 'football' | 'hoops'
  score: number
  /** Wickets lost, in cricket. */
  wickets: number
  /** Balls or shots still to come. Null when there's no limit. */
  left: number | null
  best: number
  /** Ready to print: "14 for 1", "3 goals". */
  line: string
  /** 0 to 1 while a kick is being held back for more power, otherwise 0. */
  power: number
}

export type Game = {
  readonly current: Scoreline | null
  update: (delta: number) => void
  /** Stop at once and put everything back. */
  leave: () => void
  /** The button went down. Returns true if the game used it. `ago` is how many seconds have passed since the last frame. */
  press: (from: 'space' | 'pointer', ago: number, touch: Touch | null) => boolean
  /** The button came up. `kept` is false when it turned out to be a drag to look around. */
  release: (kept: boolean) => void
}

/** Where a finger landed: -1 to 1 across and up the screen. */
export type Touch = { x: number; y: number }

export type Tools = {
  /** The floodlight this field may ask for. The cricket and football ones are the same lamp on a phone. */
  lamps: { cricket: Lamp; football: Lamp }
  stage: Stage
  /** Hands and anything else drawn in the world itself; each field has a brush of its own. */
  brush: Brush
  input: Input
  gaze: Gaze
  best: (board: 'cricket' | 'football' | 'hoops') => number
  record: (board: 'cricket' | 'football' | 'hoops', value: number) => void
}

/** Picks a line at random without repeating the one before. */
export function lines<K extends string>(all: Record<K, string[]>) {
  const last = new Map<K, number>()
  return (key: K) => {
    const list = all[key]
    let i = Math.floor(Math.random() * list.length)
    if (i === last.get(key)) i = (i + 1) % list.length
    last.set(key, i)
    return list[i]
  }
}

export type Input = ReturnType<typeof createInput>

const STRIKES = codesOf('strike')
const HOLDS = [...rowOf('strike').codes, ...rowOf('act').codes]
/** The walker's own claims on a finger or the mouse, where there is a walker. */
type Claims = { takes?: (x: number, y: number) => boolean; grabs?: boolean }

/** The striking key, clicks and taps for whichever game is on. The action key and button arrive through the prompt instead. */
export function createInput(stage: Stage, press: Game['press'], release: Game['release']) {
  const canvas = stage.renderer.domElement
  const held = new Set<string>()
  const used = new Set<string>()
  let stamp = performance.now()
  let finger: { id: number; x: number; y: number } | null = null
  const ago = () => Math.min(0.1, Math.max(0, (performance.now() - stamp) / 1000))

  const letGo = (kept: boolean) => {
    if (!held.size) release(kept)
  }

  const keydown = (event: KeyboardEvent) => {
    if (!HOLDS.includes(event.code)) return
    if (event.metaKey || event.ctrlKey || event.altKey || !stage.player.enabled) return
    const strikes = event.code in STRIKES
    const typing = event.target instanceof HTMLElement && event.target.closest(strikes ? 'button, a, input, textarea' : 'input, textarea')
    if (typing) return
    const fresh = !held.has(event.code)
    held.add(event.code)
    if (!strikes) return
    // Heard before the walker does, so a shot isn't also a jump.
    if (fresh ? press('space', ago(), null) : used.has(event.code)) {
      used.add(event.code)
      event.preventDefault()
      event.stopImmediatePropagation()
    }
  }
  const keyup = (event: KeyboardEvent) => {
    used.delete(event.code)
    if (held.delete(event.code)) letGo(true)
  }
  const pointerdown = (event: PointerEvent) => {
    const id = `finger ${event.pointerId}`
    if (event.target !== canvas) {
      if (event.target instanceof Element && event.target.closest('button')) held.add(id)
      return
    }
    if (!stage.player.enabled || event.button !== 0) return
    const { takes, grabs } = stage.player as Claims
    const locked = document.pointerLockElement === canvas
    // The first click is only asking for the pointer, and a thumb on the stick is only walking.
    if (event.pointerType === 'mouse' ? grabs && !locked : takes?.call(stage.player, event.clientX, event.clientY)) return
    const { left, top, width, height } = canvas.getBoundingClientRect()
    const touch = locked ? null : { x: ((event.clientX - left) / width) * 2 - 1, y: 1 - ((event.clientY - top) / height) * 2 }
    held.add(id)
    if (!press('pointer', ago(), touch)) held.delete(id)
    else if (touch) finger = { id: event.pointerId, x: event.clientX, y: event.clientY }
  }
  const pointermove = (event: PointerEvent) => {
    if (finger?.id !== event.pointerId || Math.hypot(event.clientX - finger.x, event.clientY - finger.y) < 14) return
    finger = null
    held.delete(`finger ${event.pointerId}`)
    letGo(false)
  }
  const pointerup = (event: PointerEvent) => {
    if (finger?.id === event.pointerId) finger = null
    if (held.delete(`finger ${event.pointerId}`)) letGo(true)
  }
  const blur = () => {
    held.clear()
    used.clear()
    release(false)
  }
  window.addEventListener('keydown', keydown, true)
  window.addEventListener('keyup', keyup, true)
  window.addEventListener('pointerdown', pointerdown, true)
  window.addEventListener('pointermove', pointermove, true)
  window.addEventListener('pointerup', pointerup, true)
  window.addEventListener('pointercancel', pointerup, true)
  window.addEventListener('blur', blur)

  return {
    /** True while a key, button or finger is down. */
    get held() { return held.size > 0 },
    ago,
    /** Call once a frame, so presses can be timed to better than a frame. */
    tick() {
      stamp = performance.now()
    },
    dispose() {
      window.removeEventListener('keydown', keydown, true)
      window.removeEventListener('keyup', keyup, true)
      window.removeEventListener('pointerdown', pointerdown, true)
      window.removeEventListener('pointermove', pointermove, true)
      window.removeEventListener('pointerup', pointerup, true)
      window.removeEventListener('pointercancel', pointerup, true)
      window.removeEventListener('blur', blur)
    },
  }
}

export type Gaze = ReturnType<typeof createGaze>
const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle))

/** Gently helps the player look the right way, and lets go the moment they look for themselves. */
export function createGaze({ player, camera, still }: Stage) {
  let yaw = player.yaw
  let pitch = player.pitch
  let quiet = 1
  let zoomed = 1
  let shown = 0
  let fov = 0
  return {
    /** Turns towards a view. `rate` is roughly how many times a second the gap closes. */
    towards(toYaw: number, toPitch: number, rate: number, delta: number, insist = false) {
      if (still || (!insist && quiet < 0.4)) return
      const k = 1 - Math.exp(-delta * rate)
      player.yaw += wrap(toYaw - player.yaw) * k
      player.pitch += (toPitch - player.pitch) * k
      yaw = player.yaw
      pitch = player.pitch
    },
    /** Narrows the view a little; 1 puts it back. Call every frame. */
    zoom(to: number, delta: number) {
      if (still) return
      // Someone else set it (the window changed shape), so that is the new normal.
      if (Math.abs(camera.fov - shown) > 0.01) fov = camera.fov
      zoomed += (to - zoomed) * (1 - Math.exp(-delta * 3))
      if (Math.abs(zoomed - to) < 0.002) zoomed = to
      shown = fov * zoomed
      if (Math.abs(camera.fov - shown) < 1e-4) return
      camera.fov = shown
      camera.updateProjectionMatrix()
    },
    /** Gives the camera back as it was found. */
    reset() {
      if (zoomed === 1 || !fov) return
      zoomed = 1
      camera.fov = shown = fov
      camera.updateProjectionMatrix()
    },
    update(delta: number) {
      quiet = Math.abs(wrap(player.yaw - yaw)) + Math.abs(player.pitch - pitch) > 1e-4 ? 0 : quiet + delta
      yaw = player.yaw
      pitch = player.pitch
    },
  }
}

/** Puts a field's own things in the world, turned the way the field is. */
export function pitchGroup(stage: Stage, { x, z, yaw }: Field) {
  const group = new THREE.Group()
  group.position.set(x, 0, z)
  group.rotation.y = yaw
  group.updateMatrixWorld()
  stage.scene.add(group)
  return group
}

/** True while the camera is really the player's eyes, not a screenshot or a flight. */
export const throughEyes = ({ camera, player }: Stage) =>
  player.enabled && player.view === 'first' && Math.hypot(camera.position.x - player.position.x, camera.position.z - player.position.z) < 0.5

/** Turns something written for the player's view (x right, y up, z behind) into a place in the world. */
export function fromEyes(out: THREE.Vector3, camera: THREE.Camera, x: number, y: number, z: number) {
  return out.set(x, y, z).applyQuaternion(camera.quaternion).add(camera.position)
}
