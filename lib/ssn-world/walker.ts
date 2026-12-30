import * as THREE from 'three'
import { Fingers } from './controls-fingers'
import { createJourneys, groundAt, type Journeys } from './controls-journey'
import { codesOf } from './controls-keys'
import { buzz, handling, setHandling } from './controls-settings'
import { shared } from './materials'
import { stepOf } from './people-acts'
import { type Bus, type Happenings, type Player, type RideKind, type Stage, type View } from './stage'
import type { Point } from './types'
import { Solids, type Push } from './walk-ground'
import type { Wayfinder } from './wayfinding'

const EYE = 1.68
const SEATED_EYE = 1.2
const FOOT = 0.38
const HELD = codesOf('forward', 'back', 'left', 'right', 'run', 'jump', 'turn-left', 'turn-right', 'look-up', 'look-down', 'nearer', 'further')
type HeldId = (typeof HELD)[string]
/** On wheels the arrows steer. On foot they turn you round, as there is Q and R for looking about while you ride. */
const WHEELS: Readonly<Record<string, HeldId>> = { ...HELD, ArrowLeft: 'left', ArrowRight: 'right' }
/** Any of these means that you have taken over from whatever was walking you. */
const STEERS: readonly HeldId[] = ['forward', 'back', 'left', 'right']

/** Top speed, and how quickly you reach it and stop again. */
const GAIT = {
  walk: { speed: 4.6, start: 9, stop: 13 },
  run: { speed: 10.5, start: 6.5, stop: 10 },
}

/** Above this you are running. */
const RUNNING = 6
/** The tallest step you can walk up, and the furthest you can step down without dropping. */
const [CLIMB, STOOP] = [0.62, 0.42]
const GRAVITY = 12.5
/** How quickly you stop once nothing is pushing you. */
const HALT = 18

/** Radians for a pixel of finger, or of mouse. */
const SWIPE = { finger: 0.0052, mouse: 0.0035, grabbed: 0.0021 }
/** Radians a second for the turning keys, across and up. */
const TURN = { across: 2.1, up: 1.1 }
/** From behind: how long after you last looked round the camera comes back, and how quickly. */
const SETTLE = { after: 1.1, rate: 0.95 }

/** What you can take hold of yourself. The page only knows of some of them, so the rest pass for the nearest thing. */
export type Mount = RideKind

/**
 * How each ride handles. `turn` is the furthest the wheel goes, `grip` how hard it can corner,
 * `nose` and `tail` how far it sticks out, `eye` and `back` where your head is, `reach` and `selfie` how much
 * further off the camera sits than when you are on foot.
 */
const RIDES = {
  cycle: { cruise: 8.5, top: 13, reverse: 1.6, pull: 4.2, brake: 7.5, drag: 0.22, air: 0.011, base: 1.08, turn: 0.75, grip: 7, quick: 7, width: 0.36, nose: 0.75, tail: 0.6, eye: 1.5, back: 0.45, reach: 1.1, selfie: 1.35, bell: 'cycle' },
  scooter: { cruise: 11, top: 14.5, reverse: 1.2, pull: 4.6, brake: 8, drag: 0.5, air: 0.007, base: 1.2, turn: 0.7, grip: 6.6, quick: 9, width: 0.38, nose: 0.72, tail: 0.7, eye: 1.52, back: 0.4, reach: 1.2, selfie: 1.3, bell: 'auto' },
  buggy: { cruise: 10, top: 14.5, reverse: 3.2, pull: 2.6, brake: 6, drag: 0.7, air: 0.006, base: 2.48, turn: 0.62, grip: 5.2, quick: 3.4, width: 0.72, nose: 0.95, tail: 1.75, eye: 1.56, back: 0.32, reach: 1.6, selfie: 1.05, bell: 'car' },
} as const
type Ride = (typeof RIDES)[Mount]
/**
 * What a scooter does on top, so that a key, which is either down or not, still turns it like a hand would.
 * `into` and `out` are how quickly the hands go to where they are wanted and come back, `led` the same for whatever
 * steers little by little already: the road in a race, where you look, and being taken somewhere,
 * `spin` the most it comes round in a second at any speed, `sway` how much of the slow wobble is left,
 * and `follow` how quickly the camera behind comes round after it, never more than `trail` behind.
 */
const SMOOTH = { into: 7, out: 8.5, led: 14, spin: 1.6, sway: 0.35, follow: 8, trail: 0.3 }
/** Sitting in the bus: nothing to drive, but a good deal to stand back from. */
const ABOARD = { eye: 1.2, back: 0, reach: 2.7, selfie: 0.95 }

/** On a bench of somebody else's buggy. */
const BESIDE = { eye: 1.5, back: 0, reach: 1.6, selfie: 1.05 }

/** How near and far the wheel or a pinch can take the camera in each view, and where it starts. */
const ZOOM = {
  first: { from: 0, start: 0, to: 0 },
  third: { from: 1.9, start: 3.8, to: 9 },
  selfie: { from: 0.7, start: 1, to: 2.6 },
  above: { from: 14, start: 40, to: 90 },
} satisfies Record<View, { from: number; start: number; to: number }>
/** Seconds to move between views. */
const CUT = 0.34
const PLAIN = { still: 62, tall: 74 }

type World = {
  blocked: (x: number, z: number, width?: number) => boolean
  heightAt: (x: number, z: number) => number
}

/** Something that moves, as a box. `mine` is the one you are on or in. */
export type Obstacle = { x: number; z: number; yaw: number; halfLength: number; halfWidth: number; height?: number; mine?: boolean }

/** What the walker needs to know about its surroundings beyond where it can't go. */
export type Surroundings = {
  /** How far back the camera can go from a point along a direction before something is in the way. */
  room: (from: THREE.Vector3, dx: number, dy: number, dz: number, wanted: number) => number
  /** The same for things it could pass but shouldn't stop inside: trunks, posts, hedges at head height. */
  gap: (from: THREE.Vector3, dx: number, dy: number, dz: number, wanted: number) => number
  /** Is this point inside something solid? */
  within?: (x: number, y: number, z: number) => boolean
  surface: (x: number, z: number) => Happenings['step']['surface']
}

/** Buttons on a gamepad worth listening to, by the standard numbering. */
const PAD_BUTTONS = 16
const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle))
const near = (value: number, target: number, rate: number, delta: number) => value + (target - value) * (1 - Math.exp(-delta * rate))
/** Angles to try when the way ahead is blocked, so posts and corners are brushed past rather than stopped at. */
const GLANCES = [0, 0.22, -0.22, 0.5, -0.5, 0.85, -0.85, 1.2, -1.2]
const clamp = THREE.MathUtils.clamp

/** You: on foot, on a cycle or in a buggy, seen through your own eyes or from behind. */
export class Walker implements Player {
  readonly position = new THREE.Vector3()
  /** Where you face on foot, or where the vehicle points when riding. */
  yaw = 0
  pitch = 0
  enabled = false
  speed = 0
  lift = 0
  riding: RideKind | null = null
  view: View = 'first'
  emote = -1
  emoteAt = 0
  pace = 1
  /** How fast a ride goes flat out while a race has a say in it, or 0 for as fast as it likes. Nobody has to hold the run key down for a whole race. */
  racing = 0
  /** In a race, which way the road goes and how fast it can be taken from here. The rider's own push goes in with it. */
  guide: ((from: { x: number; z: number; yaw: number; speed: number }, push: number) => { steer: number; most: number } | null) | null = null
  seated = false
  /** The push being given, whoever gives it: x is sideways, y is forwards, each -1 to 1. A length of 1 runs. */
  readonly stick = { x: 0, y: 0 }
  /** Whose finger is whose on the picture. */
  readonly fingers: Fingers
  /** Something is being aimed, so your body faces wherever you look, from behind as well. */
  aiming = false
  /** Any push at all is a run: for being chased. */
  hurry = false
  /** For drawing the vehicle: how far it tips, where its front wheel points, and metres covered. */
  lean = 0
  steer = 0
  travelled = 0
  braking = false
  /** What you are riding, exactly. `riding` is the nearest thing to it that everybody else knows about. */
  mount: Mount | null = null
  /** How much higher you sit than the seat the figure was drawn for. */
  perch = 0
  /** Being driven: the seat moves and you go with it. */
  carried = false
  private cradle: typeof ABOARD = ABOARD
  /** Moving things nearby. Filled in by the traffic. */
  readonly obstacles: Obstacle[] = []
  surroundings: Surroundings | null = null
  /** A gamepad button went down or up, by its number, on a pad that calls itself this. Without anyone listening the first one jumps. */
  onPad: ((button: number, name: string, down: boolean) => void) | null = null
  /** The stick moved or the run was locked, for whoever draws it. */
  onStick: (() => void) | null = null
  /** The ground was tapped twice, at this spot on the screen (each -1 to 1). */
  onTwice: ((x: number, y: number) => void) | null = null
  /** The browser took Esc for itself, to give the captured mouse back. */
  onEscape: (() => void) | null = null
  /** What to turn to, having just walked somewhere. */
  private facing: Point | null = null

  /** What is solid, remembered on a fine grid. */
  readonly solids: Solids
  private held = new Set<string>()
  private push: Push = { x: 0, z: 0, nx: 0, nz: 0 }
  /** How far the last landing has pushed your knees, and how fast that is changing. */
  private dip = 0
  private dipping = 0
  /** Pressed jump just before landing: remembered for a moment. */
  private eager = 0
  /** The visitor would rather nothing swayed. */
  private calm = false
  private wobble = 0
  private velocity = new THREE.Vector2()
  /** What is left of a shove. */
  private knocked = new THREE.Vector2()
  private rise = 0
  /** Steps taken so far, with fractions: a foot comes down at every whole one, the left on the even. */
  stride = 0
  /** Pushing along a wall rather than getting anywhere. */
  private scraping = false
  private drive = 0
  private turning = 0
  /** Where the hands are on a scooter's handlebars, -1 to 1, on their way to where the keys or the thumb want them. */
  private hands = 0
  /** How far the camera behind a scooter has still to come round. */
  private trail = 0
  /** Looking aside while riding, from behind or being walked, and how long since you last did. */
  private glance = 0
  private rested = 0
  /** Leftovers from being moved suddenly, eased away so the view never jumps. */
  private slip = new THREE.Vector3()
  private swing = 0
  private zoom = { first: 0, third: ZOOM.third.start, selfie: ZOOM.selfie.start, above: ZOOM.above.start }
  /** The zoom on screen, following the one asked for. */
  private far = 0
  /** How far the camera is from your head, and whether something is keeping it closer than it wants to be. */
  private arm = 0
  private squeezed = false
  /** Moving from one view to the next: which is showing, how far along it is, and where it set out from. */
  private showing: View | null = null
  private cut = 1
  private high = false
  private offset = new THREE.Vector3()
  private outset = new THREE.Vector3()
  private aim = new THREE.Quaternion()
  private outsetAim = new THREE.Quaternion()
  private want = new THREE.Vector3()
  private euler = new THREE.Euler(0, 0, 0, 'YXZ')
  private eye = EYE
  private widen = 0
  private lens: { camera: THREE.PerspectiveCamera; set: number; plain: number } | null = null
  /** Swiping still to be shown: spread over a frame or two, so an uneven screen looks even. */
  private swipe = { x: 0, y: 0 }
  /** The turning keys, easing in and out. */
  private spin = { x: 0, y: 0 }
  private mouse: { x: number; y: number } | null = null
  private journeys: Journeys | null = null
  /** You got there on wheels, and they are still rolling. */
  private pullUp = false
  private blockedFor = 0
  /** Length of the last step, for easing the camera. */
  private beat = 1 / 60
  private pad = { x: 0, y: 0, run: false, buttons: 0 }
  private from = new THREE.Vector3()
  private cleanups: (() => void)[] = []

  constructor(private element: HTMLElement, private world: World, private bus: Bus) {
    this.solids = new Solids(world)
    const on = <K extends keyof WindowEventMap>(target: EventTarget, type: K, handler: (event: WindowEventMap[K]) => void, options?: AddEventListenerOptions) => {
      target.addEventListener(type, handler as EventListener, options)
      this.cleanups.push(() => target.removeEventListener(type, handler as EventListener, options))
    }
    const upright = () => innerHeight > innerWidth
    let tall = typeof innerHeight === 'number' && upright()
    this.fingers = new Fingers({
      look: (dx, dy) => {
        const rate = SWIPE.finger * handling().look
        this.swipe.x += dx * rate
        this.swipe.y += dy * rate * (handling().invert ? -1 : 1)
      },
      pinch: by => this.reach(by),
      stick: () => {
        const { stick, onwards, holding } = this.fingers
        this.stick.x = onwards ? 0 : stick.x
        this.stick.y = onwards ? 1 : stick.y
        if (holding) this.journeys?.end()
        this.onStick?.()
      },
      twice: (x, y) => {
        const { left, top, width, height } = element.getBoundingClientRect()
        this.onTwice?.(((x - left) / width) * 2 - 1, 1 - ((y - top) / height) * 2)
      },
      locked: on => on && buzz(12),
    }, () => ({ width: element.clientWidth, height: element.clientHeight }))

    on(window, 'keydown', event => {
      // While the command key is down the browser swallows key-ups, so let go of everything.
      if (event.metaKey || event.ctrlKey || event.altKey) return this.held.clear()
      const key = HELD[event.code]
      if (!key || !this.enabled) return
      if (event.target instanceof HTMLElement) {
        if (event.target.closest('input, textarea, select, [contenteditable]')) return
        const button = event.target.closest<HTMLElement>('button, a')
        if (event.code === 'Space' && button) return
        // Walking off hands the keyboard back, or space would press the last button again.
        if (STEERS.includes(key)) button?.blur()
      }
      event.preventDefault()
      if (!event.repeat) {
        if (key === 'jump') this.hop()
        else if (STEERS.includes(key)) this.fingers.unlock()
      }
      this.held.add(event.code)
    })
    on(window, 'keyup', event => {
      this.held.delete(event.code)
      if (event.key === 'Meta') this.held.clear()
    })
    const quit = () => {
      this.release()
      this.journeys?.end()
    }
    on(window, 'blur', quit)
    on(window, 'pagehide', quit)
    on(window, 'resize', () => {
      if (upright() === tall) return
      tall = !tall
      this.release()
    })
    on(window, 'contextmenu', event => {
      this.held.clear()
      // A long press is a thumb at rest, not a question.
      if (event.target === element) event.preventDefault()
    })
    const hidden = () => {
      if (document.hidden) quit()
    }
    const unlocked = () => {
      if (document.pointerLockElement === element) return
      this.release()
      // Esc is the browser's own way out and the page never hears the key. With nothing else open, somebody pressed it.
      const { activeElement } = document
      if (handling().grab && this.enabled && document.hasFocus() && (!activeElement || activeElement === document.body)) this.onEscape?.()
    }
    document.addEventListener('visibilitychange', hidden)
    document.addEventListener('pointerlockchange', unlocked)
    this.cleanups.push(() => {
      document.removeEventListener('visibilitychange', hidden)
      document.removeEventListener('pointerlockchange', unlocked)
    })

    on(element, 'pointerdown', event => {
      if (!this.enabled) return
      if (event.pointerType !== 'mouse') return this.fingers.down(event.pointerId, event.clientX, event.clientY, event.timeStamp)
      if (this.grabs && event.button === 0 && !document.pointerLockElement) this.grab()
      this.mouse = { x: event.clientX, y: event.clientY }
    })
    on(window, 'pointermove', event => {
      if (!this.enabled) return
      if (event.pointerType !== 'mouse') return this.fingers.move(event.pointerId, event.clientX, event.clientY, event.timeStamp)
      const { look, invert } = handling()
      const turn = (dx: number, dy: number, rate: number) => this.look(dx * rate * look, dy * rate * look * (invert ? -1 : 1))
      if (document.pointerLockElement === element) {
        // Some browsers report one wild jump just after the pointer is locked.
        if (Math.abs(event.movementX) < 260 && Math.abs(event.movementY) < 260) turn(event.movementX, event.movementY, SWIPE.grabbed)
        return
      }
      const { mouse } = this
      if (!mouse) return
      if (!event.buttons) return void (this.mouse = null)
      turn(event.clientX - mouse.x, event.clientY - mouse.y, SWIPE.mouse)
      mouse.x = event.clientX
      mouse.y = event.clientY
    })
    const lift = (event: PointerEvent, kept: boolean) => {
      if (event.pointerType === 'mouse') this.mouse = null
      else this.fingers.up(event.pointerId, event.timeStamp, kept)
    }
    on(window, 'pointerup', event => lift(event, true))
    on(window, 'pointercancel', event => lift(event, false))
    // The same news again when all is well, and the only news when the browser has lost track.
    on(element, 'lostpointercapture', event => lift(event, false))
    // Taps are ours: no zooming, no selecting, no menu, and no going back a page from the edge of an iPhone.
    on(element, 'touchstart', event => event.preventDefault(), { passive: false })
    const swept = (event: TouchEvent) => {
      if (!event.touches.length) this.fingers.sweep()
    }
    on(window, 'touchend', swept)
    on(window, 'touchcancel', swept)
    on(element, 'wheel', event => {
      if (!this.enabled) return
      event.preventDefault()
      this.reach(clamp(event.deltaY * (event.deltaMode ? 0.12 : 0.0045), -1.2, 1.2))
    }, { passive: false })
  }

  /** Mouse look is on, so a click on the world takes the pointer. Otherwise it is never taken: you drag to look. */
  get grabs() {
    return handling().grab
  }

  /** Mouse look on or off. */
  mouseLook(on = !handling().grab) {
    setHandling({ grab: on })
    if (on) this.grab()
    else if (document.pointerLockElement === this.element) document.exitPointerLock()
  }

  /** Takes the pointer. Browsers may refuse (an iframe, or too soon after Esc), some by throwing. Dragging still works. */
  grab() {
    if (document.pointerLockElement === this.element) return
    try {
      Promise.resolve(this.element.requestPointerLock?.()).catch(() => {})
    } catch {}
  }

  /** Would a finger landing here work the stick? Then it is no business of anything else. */
  takes(x: number, y: number) {
    return this.enabled && this.fingers.takes(x, y)
  }

  /** Lets go of every key, finger and stick at once. A journey carries on. */
  release() {
    this.held.clear()
    this.fingers.clear()
    this.mouse = null
    this.stick.x = this.stick.y = 0
    this.swipe.x = this.swipe.y = this.spin.x = this.spin.y = 0
    this.pullUp = false
  }

  /** Carries on forwards by itself until you take over, or stops doing so. */
  onwards() {
    if (this.fingers.onwards) this.fingers.unlock()
    else if (this.enabled && !this.carried) {
      this.journeys?.end()
      this.fingers.lockOn()
    }
  }

  /** Where you are walking by yourself, if you are. */
  get route() {
    return this.journeys?.route ?? null
  }
  get journey() {
    return this.journeys?.current ?? null
  }

  /** Walks to a place along the paths, until you take over. */
  travel(stage: Stage, finder: Wayfinder, goal: Point, label: string, look?: Point) {
    if (this.carried) {
      stage.bus.emit('say', { text: 'get off first' })
      return false
    }
    // Before the paths have come down something else answers for them, and whatever is made with it would be kept.
    if (typeof finder.ready !== 'boolean') return false
    this.fingers.unlock()
    this.journeys ??= createJourneys(stage, finder)
    if (!this.journeys.begin(goal, label, look)) return false
    this.seated = false
    return true
  }

  /** Walks to whatever ground is under a point on the screen (each -1 to 1). */
  travelTo(stage: Stage, finder: Wayfinder, x: number, y: number) {
    const spot = groundAt(stage, (px, pz) => this.solids.top(px, pz), x, y)
    if (spot) return this.travel(stage, finder, spot, 'over there')
    stage.bus.emit('say', { text: 'nobody can walk on that. tap the ground' })
    return false
  }

  stay() {
    this.journeys?.end()
  }

  /** On arriving somewhere: comes round to face it, camera and all. */
  private turnTo([x, z]: Point, delta: number) {
    const off = wrap(Math.atan2(this.position.x - x, this.position.z - z) - this.yaw - this.glance)
    this.yaw += this.glance + off * (1 - Math.exp(-delta * 5))
    this.glance = 0
    if (Math.abs(off) < 0.02) this.facing = null
  }

  /** Turns your body to where the camera looks, so that whatever you do next goes that way. */
  face() {
    if (this.riding) return
    this.yaw += this.glance
    this.glance = 0
  }

  /** Move the camera out or in. All the way in from behind you is your own eyes. */
  private reach(by: number) {
    const { view, zoom } = this
    if (view === 'first') {
      if (by <= 0.02) return
      this.view = 'third'
      zoom.third = ZOOM.third.from + 0.5
      return
    }
    const wanted = zoom[view] * Math.exp(by * 0.35)
    if (view === 'third' && wanted < ZOOM.third.from) {
      this.view = 'first'
      zoom.third = ZOOM.third.start
    } else zoom[view] = clamp(wanted, ZOOM[view].from, ZOOM[view].to)
  }

  private look(dx: number, dy: number) {
    this.rested = 0
    this.facing = null
    // From above, north is always up and you turn by walking.
    if (this.view === 'above') return
    if (this.riding) this.glance = clamp(this.glance - dx, -2.7, 2.7)
    else if (this.orbits) this.glance = wrap(this.glance - dx)
    else this.yaw -= dx
    this.pitch = clamp(this.pitch - dy, -1.35, 1.35)
  }

  /** Is the camera free to go round you? From behind it is, and so are your eyes while you are being walked somewhere. */
  private get orbits() {
    return !this.carried && (this.journey !== null || (this.view === 'third' && !this.aiming))
  }

  private down(action: HeldId) {
    const keys = this.riding ? WHEELS : HELD
    for (const code of this.held) if (keys[code] === action) return 1
    return 0
  }

  /** Jump, or ring the bell when riding. */
  hop() {
    if (!this.enabled) return
    if (this.carried) return
    this.seated = false
    if (this.riding && this.mount) {
      const at = new THREE.Vector3(this.position.x, this.position.y + 1, this.position.z)
      this.bus.emit('horn', { at, kind: RIDES[this.mount].bell })
    } else if (this.lift < 0.02 && this.rise <= 0) {
      this.rise = 4.6
      this.eager = 0
      this.bus.emit('jump')
    } else this.eager = 0.14
  }

  shove(x: number, z: number) {
    if (!this.enabled || this.mount || this.carried || this.seated) return
    this.knocked.set(x, z)
    this.dipping -= Math.min(1.4, Math.hypot(x, z) * 0.16)
  }

  faceTo(yaw: number) {
    // Through your own eyes the picture would jump.
    if (this.view === 'first' || this.mount || this.carried) return
    const turn = wrap(yaw - this.yaw)
    this.yaw += turn
    if (this.view !== 'above') this.glance = wrap(this.glance - turn)
  }

  stand([x, z]: Point, [lx, lz]: Point) {
    this.knocked.set(0, 0)
    this.riding = this.mount = null
    this.carried = false
    this.emote = -1
    this.position.set(x, 0, z)
    if (this.solids.touches(x, z, FOOT)) this.escape(FOOT)
    this.position.y = this.world.heightAt(this.position.x, this.position.z)
    this.yaw = Math.atan2(-(lx - x), -(lz - z))
    this.pitch = 0.02
    this.velocity.set(0, 0)
    this.lift = this.rise = this.drive = this.lean = this.steer = this.turning = this.hands = this.trail = this.glance = this.swing = this.speed = this.dip = this.dipping = this.wobble = 0
    this.slip.set(0, 0, 0)
    this.eye = EYE
    this.seated = false
    this.showing = null
    this.fingers.unlock()
    this.journeys?.end()
  }

  stop() {
    this.enabled = false
    this.speed = this.drive = 0
    this.velocity.set(0, 0)
    this.release()
    this.widen = 0
    if (this.lens) {
      this.lens.camera.fov = this.lens.plain
      this.lens.camera.updateProjectionMatrix()
      this.lens = null
    }
    if (document.pointerLockElement === this.element) document.exitPointerLock()
  }

  /** Get on. The view swings round to face the way the vehicle points. */
  board(kind: Mount, x: number, z: number, yaw: number) {
    this.slip.set(this.position.x - x, 0, this.position.z - z)
    this.swing = Math.atan2(Math.sin(this.yaw - yaw), Math.cos(this.yaw - yaw))
    this.position.x = x
    this.position.z = z
    this.yaw = yaw
    this.riding = this.mount = kind
    this.drive = this.steer = this.turning = this.hands = this.trail = this.glance = this.lean = this.lift = this.rise = 0
    this.velocity.set(0, 0)
    this.emote = -1
    this.seated = false
    if (this.solids.touches(x, z, RIDES[kind].width)) this.escape(RIDES[kind].width)
  }

  /** Get off, onto the nearest clear bit of ground beside the vehicle. */
  alight() {
    const { x, z } = this.position
    const width = this.mount ? RIDES[this.mount].width : FOOT
    this.yaw += this.glance
    if (this.view === 'third') this.swing += this.trail
    this.glance = this.drive = this.steer = this.hands = this.trail = this.lean = 0
    this.velocity.set(0, 0)
    this.riding = this.mount = null
    // The driver's side first, then round to the back.
    const heading = this.yaw
    for (const away of [width + 0.65, width + 1.3, width + 2.4]) for (const turn of [Math.PI / 2, -Math.PI / 2, Math.PI * 0.8, -Math.PI * 0.8, Math.PI]) {
      const [dx, dz] = [-Math.sin(heading + turn), -Math.cos(heading + turn)]
      // Every bit of the way, or a thin wall could be stepped through.
      let open = true
      for (let step = 0.3; open && step < away + 0.3; step += 0.3) open = this.clear(x + dx * Math.min(step, away), z + dz * Math.min(step, away))
      if (!open) continue
      this.position.x = x + dx * away
      this.position.z = z + dz * away
      this.slip.set(-dx * away, 0, -dz * away)
      return
    }
    if (!this.clear(x, z)) this.escape(FOOT)
  }

  /** Take a seat in something somebody else is driving. `ride` it from then on, once it has moved. */
  climbIn(what: 'bus' | 'buggy' = 'bus') {
    this.cradle = what === 'bus' ? ABOARD : BESIDE
    this.carried = this.seated = true
    this.riding = this.mount = null
    this.velocity.set(0, 0)
    this.speed = this.lift = this.rise = this.glance = this.lean = 0
    this.emote = -1
  }

  /** The seat has moved, after everything else has for this frame: go with it, and take the camera along. */
  carry(camera: THREE.PerspectiveCamera, x: number, y: number, z: number, turned: number) {
    // Climbing in is a jump of a metre or two: let the camera catch up.
    if (Math.hypot(this.position.x - x, this.position.z - z) > 1.5) {
      this.slip.x += this.position.x - x
      this.slip.z += this.position.z - z
    }
    this.position.set(x, y, z)
    this.yaw += turned
    const { beat } = this
    this.beat = 0
    this.pose(camera, this.calm)
    this.beat = beat
  }

  /** Step down, on to whichever of these spots is clear. */
  climbOut(spots: readonly Point[]) {
    const { x, z } = this.position
    this.carried = this.seated = false
    const spot = spots.find(([px, pz]) => this.clear(px, pz) && Math.abs(this.world.heightAt(px, pz) - this.world.heightAt(x, z)) < 1.5) ?? spots[0]
    this.position.set(spot[0], this.world.heightAt(...spot), spot[1])
    this.slip.set(x - spot[0], 0, z - spot[1])
    if (!this.clear(...spot)) this.escape(FOOT)
  }

  private clear(x: number, z: number) {
    return !this.solids.touches(x, z, FOOT) && !this.obstacles.some(o => reachInto(o, x, z, FOOT) !== null)
  }

  /** Inside something solid, which should never happen. Go to the nearest spot with room to stand. */
  private escape(width: number) {
    const { x, z } = this.position
    for (let away = 0.15; away < 700; away += away < 3 ? 0.15 : Math.max(0.8, away * 0.04)) for (let i = 0; i < 20; i++) {
      const angle = (i / 20) * Math.PI * 2
      const [px, pz] = [x + Math.cos(angle) * away, z + Math.sin(angle) * away]
      if (this.solids.touches(px, pz, width) || this.obstacles.some(o => reachInto(o, px, pz, width) !== null)) continue
      let open = 0
      for (let k = 0; k < 8; k++) open += Number(!this.solids.touches(px + Math.cos(k * 0.785) * 0.9, pz + Math.sin(k * 0.785) * 0.9, width))
      if (open < 3) continue
      this.position.x = px
      this.position.z = pz
      this.velocity.set(0, 0)
      if (away < 4) {
        this.slip.x += x - px
        this.slip.z += z - pz
      }
      return
    }
  }

  private poll(delta: number) {
    const { pad } = this
    pad.x = pad.y = 0
    pad.run = false
    let buttons = 0
    let name = ''
    for (const device of navigator.getGamepads?.() ?? []) {
      if (!device?.connected || device.axes.length < 2) continue
      const axis = (i: number) => {
        const value = device.axes[i] ?? 0
        return Math.abs(value) < 0.16 ? 0 : (value - Math.sign(value) * 0.16) / 0.84
      }
      const pressed = (i: number) => device.buttons[i]?.pressed ?? false
      pad.x += axis(0) + Number(pressed(15)) - Number(pressed(14))
      pad.y += -axis(1) + Number(pressed(12)) - Number(pressed(13))
      if (this.riding) pad.y += (device.buttons[7]?.value ?? 0) - (device.buttons[6]?.value ?? 0)
      pad.run ||= pressed(10) || pressed(4) || pressed(5) || (!this.riding && (device.buttons[7]?.value ?? 0) > 0.4)
      const [lx, ly] = [axis(2), axis(3)]
      if (this.enabled && (lx || ly)) this.look(lx * Math.abs(lx) * 3 * delta, ly * Math.abs(ly) * 2.1 * delta)
      name = device.id
      for (let i = 0; i < PAD_BUTTONS; i++) if (pressed(i)) buttons |= 1 << i
      // A stick counts as one more button, so the page hears that this is what is being used.
      if (lx || ly || axis(0) || axis(1)) buttons |= 1 << PAD_BUTTONS
    }
    const changed = buttons ^ pad.buttons
    pad.buttons = buttons
    if (!changed) return
    if (!this.onPad && changed & buttons & 1) this.hop()
    for (let i = 0; i <= PAD_BUTTONS; i++) if (changed & (1 << i)) this.onPad?.(i, name, (buttons & (1 << i)) !== 0)
  }

  /** The turning and zooming keys, and whatever is left of the last swipe. */
  private turn(delta: number) {
    const { swipe, spin } = this
    const share = 1 - Math.exp(-delta * 42)
    if (swipe.x || swipe.y) {
      this.look(swipe.x * share, swipe.y * share)
      swipe.x = Math.abs(swipe.x) < 1e-4 ? 0 : swipe.x * (1 - share)
      swipe.y = Math.abs(swipe.y) < 1e-4 ? 0 : swipe.y * (1 - share)
    }
    const across = this.down('turn-right') - this.down('turn-left')
    const up = this.down('look-down') - this.down('look-up')
    if (across || up || spin.x || spin.y) {
      spin.x = near(spin.x, across * TURN.across, 14, delta)
      spin.y = near(spin.y, up * TURN.up, 14, delta)
      if (!across && Math.abs(spin.x) < 0.02) spin.x = 0
      if (!up && Math.abs(spin.y) < 0.02) spin.y = 0
      const { look } = handling()
      if (spin.x || spin.y) this.look(spin.x * look * delta, spin.y * look * delta)
    }
    const further = this.down('further') - this.down('nearer')
    if (further) this.reach(further * delta * 3.4)
  }

  update(delta: number) {
    this.beat = delta
    this.poll(delta)
    this.turn(delta)
    const { enabled, stick, pad, fingers } = this
    const keysX = this.down('right') - this.down('left')
    const keysY = this.down('forward') - this.down('back')
    const mine = keysX || keysY || (enabled && (pad.x || pad.y))
    if (mine) {
      this.journeys?.end()
      this.pullUp = false
      fingers.unlock()
    }
    let x = keysX + stick.x + (enabled ? pad.x : 0)
    let y = keysY + stick.y + (enabled ? pad.y : 0)
    let running = this.down('run') > 0 || pad.run || Math.hypot(stick.x, stick.y) > 0.96 || (this.hurry && Math.hypot(x, y) > 0.35)
    // Somebody else holding the stick, such as a friend you follow, steers your body rather than your eyes.
    const own = !!mine || fingers.holding || fingers.onwards
    const { journey } = this
    const wish = enabled && !own ? this.journeys?.steer(delta, this) ?? null : null
    if (own || wish || this.mount) this.facing = null
    else if (journey?.look && !this.journey) this.facing = journey.look
    if (this.facing) this.turnTo(this.facing, delta)
    if (wish && this.riding) {
      const off = wrap(Math.atan2(-wish.x, -wish.z) - this.yaw)
      const left = this.journey?.metres ?? 0
      x = clamp(-off * 1.9, -1, 1)
      y = Math.abs(off) > 1 ? 0.3 : left < 14 ? 0.45 : 0.9
      running = left > 50 && Math.abs(off) < 0.25
      this.pullUp = true
    } else if (this.pullUp) {
      if (this.drive > 0.4 && !own) y = -1
      else this.pullUp = false
    }
    if (this.riding) {
      x = clamp(x, -1, 1)
      y = clamp(y, -1, 1)
    } else {
      if (!this.orbits) this.face()
      const size = Math.hypot(x, y)
      if (size > 1) {
        x /= size
        y /= size
      }
    }
    if (this.carried) x = y = 0
    if (x || y || wish) this.seated = false
    if (this.seated) {
      // A seat is usually something solid, so none of the rules about walls apply until you get up.
      this.speed = 0
      this.velocity.set(0, 0)
      this.slip.multiplyScalar(Math.exp(-delta * 9))
      return
    }
    const width = this.mount ? RIDES[this.mount].width : FOOT
    if (this.solids.touches(this.position.x, this.position.z, width - 0.03)) this.escape(width)

    const steps = Math.max(1, Math.ceil(delta * 45))
    for (let i = 0; i < steps; i++) {
      if (this.mount) this.ride(RIDES[this.mount], x, y, running, delta / steps)
      else if (wish) this.walk(wish.x, wish.z, wish.push > 0.96, delta / steps)
      else {
        // Pushes are measured from where the camera looks when they are yours, or where you face when they are not.
        const facing = this.view === 'above' ? 0 : own ? this.yaw + this.glance : this.yaw
        const [sin, cos] = [Math.sin(facing), Math.cos(facing)]
        this.walk(x * cos - y * sin, -x * sin - y * cos, running, delta / steps)
      }
      this.yield()
    }
    if (!this.mount) this.settle(delta)
    this.reel(delta)
    // Running on by itself into a wall is nobody's idea of fun.
    this.blockedFor = fingers.onwards && this.speed < 0.4 ? this.blockedFor + delta : 0
    if (this.blockedFor > 1.6) fingers.unlock()

    const floor = this.world.heightAt(this.position.x, this.position.z) + (this.mount ? this.perch : 0)
    // Quick enough to keep your feet on the steps, slow enough to round their corners off.
    this.position.y = Math.max(floor - 0.32, near(this.position.y, floor, 10 + this.speed * 1.6, delta))
    this.sink(delta)
    this.slip.multiplyScalar(Math.exp(-delta * 9))
    this.swing *= Math.exp(-delta * 7)
    if (this.speed > 0.6) this.emote = -1
  }

  /** Goes the way it was shoved, as far as the walls allow. */
  private reel(delta: number) {
    const { knocked } = this
    const fast = knocked.length()
    if (!fast) return
    if (this.mount || fast < 0.2) return void knocked.set(0, 0)
    const steps = Math.ceil((fast * delta) / 0.2)
    for (let i = 0; i < steps; i++) if (!this.advance((knocked.x * delta) / steps, (knocked.y * delta) / steps)) break
    knocked.multiplyScalar(Math.exp(-delta * 6))
  }

  /** From behind, your body turns the way you go while the camera stays put, then comes round after you. */
  private settle(delta: number) {
    this.rested += delta
    if (!this.orbits || !this.glance || this.speed < 0.5 || this.rested < SETTLE.after) return
    // Coming towards the camera it stays where it is, or it would never stop turning.
    const facing = Math.max(0, 1 - Math.abs(this.glance) / 2.5)
    this.glance *= Math.exp(-delta * facing * (this.journey ? 2.2 : SETTLE.rate))
    if (Math.abs(this.glance) < 0.002) this.face()
  }

  /** One step towards somewhere: `wx` and `wz` point the way in the world, and their length is how hard you push. */
  private walk(wx: number, wz: number, running: boolean, delta: number) {
    const { start, stop, ...gait } = GAIT[running ? 'run' : 'walk']
    const speed = gait.speed * this.pace
    const pushed = wx !== 0 || wz !== 0
    if (pushed && (this.view === 'above' || this.orbits)) {
      const eyes = this.view === 'first'
      const turn = wrap(Math.atan2(-wx, -wz) - this.yaw) * (1 - Math.exp(-delta * (eyes ? 4.5 : 11)))
      this.yaw += turn
      if (!eyes && this.view !== 'above') this.glance = wrap(this.glance - turn)
    }
    const [tx, tz] = [wx * speed, wz * speed]
    const { velocity, position, world } = this
    const airborne = this.lift > 0
    const grip = airborne ? 2.2 : !pushed ? HALT : tx * velocity.x + tz * velocity.y > 0 && Math.hypot(tx, tz) >= velocity.length() * 0.9 ? start : stop
    velocity.x = near(velocity.x, tx, grip, delta)
    velocity.y = near(velocity.y, tz, grip, delta)
    if (!pushed && !airborne && velocity.length() < 0.25) velocity.set(0, 0)

    const steps = Math.max(1, Math.ceil((velocity.length() * delta) / 0.2))
    const [ox, oz] = [position.x, position.z]
    // Steps and slopes take a little out of you on the way up.
    const uphill = airborne ? 1 : 1 - 0.3 * clamp((world.heightAt(position.x, position.z) - position.y) / 0.3, 0, 1)
    this.scraping = false
    for (let i = 0; i < steps; i++) if (!this.advance((velocity.x * uphill * delta) / steps, (velocity.y * uphill * delta) / steps)) break
    // Distance really covered, so running into a wall is neither fast nor noisy.
    this.speed = Math.hypot(position.x - ox, position.z - oz) / Math.max(delta, 1e-4)

    this.eager -= delta
    if (this.down('jump') && !this.lift && !this.rise) this.hop()
    if (this.rise || this.lift) this.fall(delta)
    if (this.lift) return
    const before = Math.floor(this.stride)
    // Counted in steps, so breaking into a run never skips or doubles one.
    this.stride += (this.speed * delta) / stepOf(this.speed)
    if (this.scraping && this.speed < Math.hypot(tx, tz) * 0.6) return
    if (before !== Math.floor(this.stride) && this.speed > 0.8 && !this.journey) this.footfall()
  }

  private footfall() {
    this.bus.emit('step', { surface: this.surroundings?.surface(this.position.x, this.position.z) ?? 'paved', running: this.speed > RUNNING, foot: Math.floor(this.stride) % 2 ? 1 : 0 })
  }

  /** One small move, pushed out of anything it runs into so that you slide along it. False when there is no way on. */
  private advance(dx: number, dz: number) {
    const { position, velocity, world, push, solids } = this
    const from = world.heightAt(position.x, position.z)
    if (!solids.settle(position.x + dx, position.z + dz, FOOT, push)) {
      velocity.set(0, 0)
      return false
    }
    const drop = from - world.heightAt(push.x, push.z)
    if (-drop > CLIMB + this.lift) {
      velocity.multiplyScalar(0.2)
      return false
    }
    // Walking off an edge is a fall, not a slide down the face of it.
    if (drop > STOOP || this.lift > 0) {
      this.lift = Math.max(0, this.lift + drop)
      position.y -= drop
      if (!this.rise) this.rise = -0.01
    }
    position.x = push.x
    position.z = push.z
    // Whatever was carrying you into the wall is gone; what runs along it is kept.
    const into = velocity.x * push.nx + velocity.y * push.nz
    if (into < 0) {
      this.scraping = true
      velocity.x -= push.nx * into
      velocity.y -= push.nz * into
    }
    return true
  }

  private fall(delta: number) {
    // Exact for constant gravity, so a jump is the same height at any frame rate.
    this.lift += this.rise * delta - (GRAVITY * delta * delta) / 2
    this.rise -= GRAVITY * delta
    if (this.lift > 0) return
    const hard = -this.rise
    this.lift = this.rise = 0
    this.dipping -= Math.min(1.5, hard * 0.22)
    this.stride = Math.ceil(this.stride)
    this.bus.emit('land')
    if (this.eager > 0) this.hop()
  }

  /** Knees: they give when you land and straighten again. */
  private sink(delta: number) {
    const steps = Math.ceil(delta / 0.01)
    for (let i = 0; i < steps; i++) {
      this.dipping += (-this.dip * 260 - this.dipping * 27) * (delta / steps)
      this.dip += this.dipping * (delta / steps)
    }
  }

  private ride(ride: Ride, x: number, y: number, running: boolean, delta: number) {
    const { position, solids } = this
    // A thumb goes round in a circle, so leaning into a bend would let go of the throttle. With keys it doesn't, and a race should be the same race for both.
    if (this.racing && y > 0.05) y = Math.min(1, (y * Math.hypot(x, y)) / Math.max(Math.abs(x), y))
    // Off the throttle the handlebars are all theirs, to turn round or to get out of somewhere.
    const led = this.racing && (y > 0.05 || !x) ? this.guide?.({ x: position.x, z: position.z, yaw: this.yaw, speed: Math.max(0, this.drive) }, x) ?? null : null
    const top = Math.min(led?.most ?? Infinity, this.racing || (running ? ride.top : ride.cruise))
    // It lets go of the throttle and touches the brake in time for a bend.
    if (led && this.drive > top) this.drive = Math.max(top, this.drive - ride.brake * delta)
    this.braking = false
    if (y > 0.05) {
      if (this.drive < 0) this.drive = Math.min(0, this.drive + ride.brake * delta)
      else if (this.drive < top * y) this.drive += ride.pull * y * Math.max(0.12, 1 - this.drive / (top * 1.06)) * delta
    } else if (y < -0.05) {
      this.braking = this.drive > 0.2
      this.drive = this.drive > 0 ? Math.max(0, this.drive + ride.brake * y * delta) : Math.max(ride.reverse * y, this.drive + ride.pull * 0.6 * y * delta)
    }
    if (y <= 0.05 && y >= -0.05 || this.drive > top) {
      const slow = (ride.drag + ride.air * this.drive * this.drive) * delta
      this.drive = Math.abs(this.drive) <= slow ? 0 : this.drive - Math.sign(this.drive) * slow
    }

    // Steer with the keys or stick. With no steering, going forward follows where you look.
    this.rested += delta
    const following = !led && !x && y > 0.05 && Math.abs(this.glance) > 0.01
    const smooth = this.mount === 'scooter' ? SMOOTH : null
    const asked = led ? led.steer : x ? -x : following ? clamp(this.glance * 2.2, -1, 1) : 0
    // Letting go, or going over to the other side, is quicker than leaning in.
    const leaving = asked * this.hands < 0 || Math.abs(asked) < Math.abs(this.hands)
    if (smooth) this.hands = near(this.hands, asked, led || following || this.pullUp ? smooth.led : leaving ? smooth.out : smooth.into, delta)
    const wish = smooth ? this.hands : asked
    let limit = Math.min(ride.turn, Math.atan((ride.base * ride.grip) / Math.max(1, this.drive * this.drive)))
    if (smooth) limit = Math.min(limit, Math.atan((ride.base * smooth.spin) / Math.max(1, Math.abs(this.drive))))
    const before = this.yaw
    this.steer = near(this.steer, wish * limit, ride.quick, delta)
    let spin = (this.drive * Math.tan(this.steer)) / ride.base
    // Shuffle round on the spot when barely moving, so a wall in front is never a trap.
    if (this.drive > -0.1 && this.drive < 1.3) spin += wish * 1.3 * (1 - Math.max(0, this.drive) / 1.3)
    this.turning = near(this.turning, spin, 12, delta)
    this.yaw += this.turning * delta
    if (following) this.glance -= clamp(this.turning * delta, -Math.abs(this.glance), Math.abs(this.glance))
    else if (this.rested > 0.9 && Math.abs(this.drive) > 1.5) this.glance *= Math.exp(-delta * 2.4)
    const slim = ride.width < 0.5
    // Two wheels are steady at speed, unsure of themselves when slow, and lean on a foot when stopped.
    this.wobble += delta
    const unsure = !slim || this.calm ? 0 : Math.max(0, 1 - Math.abs(this.drive) / 3.2)
    const sway = Math.abs(this.drive) > 0.25 ? Math.sin(this.wobble * 5.3) * 0.045 * unsure * (smooth?.sway ?? 1) : 0.075 * unsure
    // Only a cycle is light enough for that to push its nose about.
    this.yaw += !smooth && Math.abs(this.drive) > 0.25 ? Math.cos(this.wobble * 5.3) * 0.05 * unsure * delta : 0
    const tip = slim ? Math.atan((this.drive * this.turning) / 9.8) + sway : -(this.drive * this.turning) / 160
    this.lean = near(this.lean, clamp(tip, -0.62, 0.62), 7, delta)

    const steps = Math.max(1, Math.ceil(Math.abs(this.drive * delta) / 0.2))
    const [ox, oz] = [position.x, position.z]
    for (let i = 0; i < steps && this.drive; i++) {
      const way = Math.sign(this.drive)
      const far = way > 0 ? ride.nose : ride.tail
      const size = Math.abs(this.drive * delta) / steps
      let open = false
      // Straight on, or glancing off to one side and turning with it.
      for (const off of GLANCES) {
        const [dx, dz] = [-Math.sin(this.yaw + off) * way, -Math.cos(this.yaw + off) * way]
        const [px, pz] = [position.x + dx * size, position.z + dz * size]
        if (solids.touches(px, pz, ride.width) || solids.touches(px + dx * far, pz + dz * far, ride.width * 0.75) || this.ledge(px, pz) || this.ledge(px + dx * far, pz + dz * far)) continue
        position.x = px
        position.z = pz
        open = true
        if (off) {
          this.yaw += off * Math.min(1, delta * 9 / steps)
          this.drive *= 1 - Math.min(0.5, (Math.abs(off) * 2.2 * delta) / steps)
        }
        break
      }
      if (!open) this.drive = Math.abs(this.drive) > 3 ? this.drive * -0.16 : 0
    }
    // Looking where you steer keeps the view still by itself, so there is nothing to come round after.
    if (smooth) this.trail = this.calm ? 0 : clamp(near(this.trail, 0, smooth.follow, delta) - (following ? 0 : this.yaw - before), -smooth.trail, smooth.trail)
    const moved = Math.hypot(position.x - ox, position.z - oz)
    this.speed = moved / Math.max(delta, 1e-4)
    this.travelled += moved * Math.sign(this.drive || 1)
  }

  /** A step, which wheels do not climb: this is what keeps cycles off the tower's terraces. */
  private ledge(x: number, z: number) {
    return Math.abs(this.world.heightAt(x, z) - this.world.heightAt(this.position.x, this.position.z)) > 0.1
  }

  /** Keep out of moving vehicles, by stepping aside rather than being pushed through a wall. */
  private yield() {
    const width = this.mount ? RIDES[this.mount].width : FOOT
    for (const obstacle of this.obstacles) {
      if (obstacle.mine) continue
      const push = reachInto(obstacle, this.position.x, this.position.z, width)
      if (!push) continue
      for (const [dx, dz] of push) {
        if (this.solids.touches(this.position.x + dx, this.position.z + dz, width)) continue
        this.position.x += dx
        this.position.z += dz
        if (Math.hypot(dx, dz) > 0.2) {
          this.slip.x -= dx
          this.slip.z -= dz
        }
        break
      }
      if (this.riding && this.drive > 1) this.drive *= 0.6
    }
  }

  /** Where a view would like the camera, as an offset from your head, and which way it looks. */
  private frame(ride: Pick<Ride, 'reach' | 'selfie'> | typeof ABOARD | null) {
    const { want, aim, euler, pitch, view } = this
    const yaw = this.yaw + this.glance + this.swing + (view === 'third' ? this.trail : 0)
    if (view === 'above') {
      want.set(0, this.far, this.far * 0.34)
      aim.setFromEuler(euler.set(-Math.atan2(1, 0.34), 0, 0))
      return
    }
    if (view === 'selfie') {
      // Held out in front and a little high, tipped by looking up or down.
      const rise = clamp(0.2 - pitch * 0.7, -0.35, 0.75)
      const out = this.far * (ride ? ride.selfie : 1)
      want.set(-Math.sin(yaw) * out, rise * out, -Math.cos(yaw) * out)
      aim.setFromEuler(euler.set(-Math.atan2(rise * out + 0.1, out), yaw + Math.PI, 0))
      return
    }
    aim.setFromEuler(euler.set(pitch, yaw, 0))
    if (view === 'first') {
      want.set(0, 0, 0)
      return
    }
    const down = clamp(pitch, -0.9, 0.5)
    const back = Math.min(11, this.far * (ride ? ride.reach : 1))
    const shoulder = ride ? 0 : 0.42
    want.set(
      Math.sin(yaw) * Math.cos(down) * back + Math.cos(yaw) * shoulder,
      0.28 - Math.sin(down) * back,
      Math.cos(yaw) * Math.cos(down) * back - Math.sin(yaw) * shoulder)
  }

  pose(camera: THREE.PerspectiveCamera, still: boolean) {
    const delta = this.beat
    const { view, from, want, offset, outset, aim } = this
    const ride = this.carried ? this.cradle : this.mount ? RIDES[this.mount] : null
    this.calm = still
    const pace = Math.min(1, this.speed / 4)
    // Down at every footfall, and across from one foot to the other once every two.
    const [heave, sway] = still || this.lift || ride ? [0, 0] : [this.speed > RUNNING ? 0.042 : 0.024, this.speed > RUNNING ? 0.022 : 0.014]
    const bob = -Math.cos(this.stride * Math.PI * 2) * heave * pace + (still ? 0 : this.dip)
    const across = Math.sin(this.stride * Math.PI) * sway * pace
    this.eye = near(this.eye, ride ? ride.eye : this.seated ? SEATED_EYE : EYE, 9, delta)
    // Sitting back a little shows you the handlebars, but only through your own eyes.
    const back = ride && view === 'first' ? ride.back : 0
    from.set(
      this.position.x + this.slip.x + Math.sin(this.yaw) * back + (view === 'first' ? Math.cos(this.yaw) * across : 0),
      this.position.y + this.eye + this.lift + (view === 'first' ? bob : this.dip * (still ? 0 : 0.5)),
      this.position.z + this.slip.z + Math.cos(this.yaw) * back - (view === 'first' ? Math.sin(this.yaw) * across : 0))
    this.widenLens(camera, still, delta)

    if (view !== this.showing) {
      const fresh = this.showing === null || still
      this.high = !fresh && (view === 'above' || this.showing === 'above')
      this.showing = view
      this.far = this.zoom[view]
      this.cut = fresh ? 1 : 0
      outset.copy(camera.position).sub(from)
      this.outsetAim.copy(camera.quaternion)
      this.squeezed = false
    }
    this.cut = Math.min(1, this.cut + delta / CUT)
    this.far = near(this.far, this.zoom[view], 11, delta)
    this.frame(ride)

    const t = this.cut * this.cut * (3 - 2 * this.cut)
    shared.clearTo.value.set(from.x, from.y - 0.3, from.z, view === 'first' ? 1 - t : 1)
    // Going up, climb first and then move across, and the other way round coming down, to stay clear of roofs.
    const sideways = !this.high ? t : view === 'above' ? t * t : 1 - (1 - t) ** 2
    const rising = !this.high ? t : view === 'above' ? 1 - (1 - t) ** 2 : t * t
    offset.set(outset.x + (want.x - outset.x) * sideways, outset.y + (want.y - outset.y) * rising, outset.z + (want.z - outset.z) * sideways)

    const length = offset.length()
    if (length > 0.05 && view !== 'above' && (!this.high || this.cut === 1)) {
      const [dx, dy, dz] = [offset.x / length, offset.y / length, offset.z / length]
      const hard = this.surroundings?.room(from, dx, dy, dz, length) ?? length
      const soft = this.surroundings?.gap(from, dx, dy, dz, hard) ?? hard
      if (soft < length - 0.01) this.squeezed = true
      // In quickly, out gently, and never through a wall however quick that has to be.
      this.arm = this.squeezed ? Math.min(near(this.arm, soft, soft < this.arm ? 14 : 4.5, delta), hard) : length
      if (this.arm > length - 0.02) this.squeezed = false
      offset.multiplyScalar(Math.max(0.1, this.arm) / length)
      // With a wall right behind you, look over your own head rather than through it.
      if (view === 'third') offset.y += Math.max(0, Math.min(length, 1.5) - this.arm) * 0.35
    } else this.arm = length
    camera.position.copy(from).add(offset)
    // Whatever the reason, it never comes to rest inside a wall.
    for (let i = 0; i < 12 && view !== 'above' && this.surroundings?.within?.(camera.position.x, camera.position.y, camera.position.z); i++) {
      camera.position.copy(from).add(offset.multiplyScalar(0.8))
      this.arm *= 0.8
    }
    camera.position.y = Math.max(camera.position.y, 0.4 + this.world.heightAt(camera.position.x, camera.position.z))
    if (this.cut < 1) camera.quaternion.slerpQuaternions(this.outsetAim, aim, t)
    else camera.quaternion.copy(aim)
    if (view === 'first' && !still) camera.rotateZ((ride ? this.lean * 0.4 : -across * 0.22) * t)
  }

  /** The view opens out a little with speed. */
  private widenLens(camera: THREE.PerspectiveCamera, still: boolean, delta: number) {
    if (!this.lens || this.lens.camera !== camera || camera.fov !== this.lens.set) {
      // Whoever resized the page has chosen a new plain angle.
      const plain = camera.aspect < 0.8 ? PLAIN.tall : PLAIN.still
      this.lens = { camera, set: camera.fov, plain }
    }
    const fast = this.view === 'above' || this.view === 'selfie' ? 0 : this.mount ? (this.speed / RIDES[this.mount].top) ** 2 * 11 : clamp((this.speed - 5) / 5, 0, 1) * 5
    this.widen = still ? 0 : near(this.widen, fast, 3.5, delta)
    const fov = this.lens.plain + this.widen
    if (Math.abs(fov - camera.fov) < 0.02) return
    camera.fov = fov
    camera.updateProjectionMatrix()
    this.lens.set = camera.fov
  }

  dispose() {
    this.stop()
    this.cleanups.forEach(cleanup => cleanup())
  }
}

const ways: [[number, number], [number, number]] = [[0, 0], [0, 0]]

/** How to get out of a vehicle's way, shortest first, or null when clear of it. */
function reachInto({ x, z, yaw, halfLength, halfWidth }: Obstacle, px: number, pz: number, width: number) {
  const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)]
  const [dx, dz] = [px - x, pz - z]
  const across = dx * cos - dz * sin
  const along = dx * sin + dz * cos
  const [a, b] = [halfWidth + width - Math.abs(across), halfLength + width - Math.abs(along)]
  if (a <= 0 || b <= 0) return null
  const [sa, sb] = [(Math.sign(across) || 1) * (a + 0.01), (Math.sign(along) || 1) * (b + 0.01)]
  const [first, second] = a < b ? ways : [ways[1], ways[0]]
  first[0] = cos * sa
  first[1] = -sin * sa
  second[0] = sin * sb
  second[1] = cos * sb
  return ways
}
