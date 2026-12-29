import * as THREE from 'three'
import type { Avatar } from '@/lib/ssn-live/avatar'
import { createFigure, type Mood } from '@/lib/ssn-world/dressing-figure'

export type Preview = {
  set: (avatar: Avatar) => void
  /** A short show: a spin, a pose, a dance. */
  react: (mood: Mood, seconds: number) => void
  /** Turn the figure by hand, in radians. */
  turn: (by: number) => void
  dispose: () => void
}

/**
 * The figure in the outfit panel, on a small canvas of its own. It draws only while something is moving,
 * at half the usual rate on the light setting, and gives its graphics context back the moment the panel shuts.
 * Null when the browser has no context to spare: the panel shows a flat drawing instead.
 */
export function createPreview(canvas: HTMLCanvasElement, avatar: Avatar, light: boolean, still: boolean): Preview | null {
  let renderer: THREE.WebGLRenderer
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: !light, alpha: true, powerPreference: 'low-power' })
  } catch {
    return null
  }
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(28, 1, 0.5, 20)
  scene.add(new THREE.HemisphereLight('#fff6e6', '#55504a', 2.3))
  const sun = new THREE.DirectionalLight('#fff1d6', 1.5)
  sun.position.set(1.5, 3, 2.5)
  scene.add(sun)
  const figure = createFigure(avatar)
  const floor = new THREE.Mesh(new THREE.CircleGeometry(0.62, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.09 }))
  scene.add(figure.object, floor)

  const act = { mood: 'idle' as Mood, since: 0, until: 0 }
  let yaw = 0.35
  let drift = 0
  let frame = 0
  let last = 0
  let time = 0
  let gone = false
  let seen = true
  /** Seconds of drawing still owed after the last thing moved. */
  let awake = 1.5

  const size = () => {
    const [width, height] = [canvas.clientWidth || 1, canvas.clientHeight || 1]
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, light ? 1 : 2))
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    // Room for a party hat and a balloon, whatever shape the box is.
    const far = Math.max(4.9, 3.4 / camera.aspect)
    camera.position.set(0, 1.3, far)
    camera.lookAt(0, 1.05, 0)
    camera.updateProjectionMatrix()
    awake = Math.max(awake, 0.2)
  }
  const watcher = new ResizeObserver(size)
  watcher.observe(canvas)
  const eyes = new IntersectionObserver(([entry]) => {
    seen = entry.isIntersecting
  })
  eyes.observe(canvas)
  size()

  const loop = (now: number) => {
    if (gone) return
    frame = requestAnimationFrame(loop)
    const delta = Math.min(0.1, (now - last) / 1000)
    const busy = act.mood !== 'idle' || Math.abs(drift) > 0.02
    // Breathing needs half the pictures a dance does.
    if (!seen || document.hidden || ((light || !busy) && delta < 0.03)) return
    last = now
    // And a visitor who asked for stillness can do without the breathing.
    if (!busy && still && awake <= 0) return
    awake -= delta
    time += delta
    if (act.mood !== 'idle' && time > act.until) act.mood = 'idle'
    yaw += drift * delta
    drift *= Math.exp(-delta * 3.2)
    figure.object.rotation.y = yaw
    figure.move(act.mood, time - act.since, time)
    renderer.render(scene, camera)
  }
  frame = requestAnimationFrame(loop)

  return {
    set(next) {
      figure.set(next)
      awake = 1
    },
    react(mood, seconds) {
      Object.assign(act, { mood: still && mood !== 'pose' ? 'pose' : mood, since: time, until: time + seconds })
      awake = seconds + 0.5
    },
    turn(by) {
      yaw += by
      drift = THREE.MathUtils.clamp(by * 30, -6, 6)
      awake = 1.5
    },
    dispose() {
      gone = true
      cancelAnimationFrame(frame)
      watcher.disconnect()
      eyes.disconnect()
      figure.dispose()
      floor.geometry.dispose()
      floor.material.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}
