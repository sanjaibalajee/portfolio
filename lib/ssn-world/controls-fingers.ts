import { createStick, dragStick, restStick, type Stick } from './controls-stick'

/** What the fingers on the picture ask for. Buttons lie over the picture and keep their own fingers. */
export type Asked = {
  /** Look round by this many pixels, already weighted for speed. */
  look: (dx: number, dy: number) => void
  /** Two fingers moved apart (below zero) or together. */
  pinch: (by: number) => void
  /** The stick is somewhere new. Called with the finger's own event, so it can be drawn at once. */
  stick: () => void
  /** Two quick taps on the same spot, clear of the stick. */
  twice: (x: number, y: number) => void
  /** The run has been locked, or let go. */
  locked: (on: boolean) => void
}

type Finger = { role: 'stick' | 'look' | 'spare'; x: number; y: number; at: number; downX: number; downY: number; since: number; moved: boolean }

/** A thumb that hasn't gone this far hasn't moved. */
const STILL = 7
const TAP = 260
const AGAIN = 300
/** Two fingers this close together and this soon after one another are a pinch, wherever they land. */
const [PINCH_WIDE, PINCH_SOON] = [190, 140]

/**
 * Who is who among the fingers on the picture: one for the stick, one to look with, two away from the stick to pinch.
 * Each keeps its job until it lifts, so a third one never takes over from the others.
 */
export class Fingers {
  readonly stick: Stick = createStick()
  /** Set by the page: where the stick rests, how far the thumb travels, whose hand it is under and how it behaves. */
  readonly rest = { x: 80, y: 0 }
  reach = 54
  left = false
  fixed = false
  /** Something on the field wants taps, so the stick only answers right where it is drawn. */
  tight = false
  /** No stick just now: something else has the thumbs. */
  off = false
  /** The run is on by itself. Any touch of the stick ends it. */
  onwards = false
  /** How far a finger has ever dragged the view round, in pixels. */
  looked = 0
  private fingers = new Map<number, Finger>()
  private spread = 0
  private last = { x: 0, y: 0, at: -Infinity }

  constructor(private asked: Asked, private size: () => { width: number; height: number }) {}

  /** A thumb is on the stick. */
  get holding() {
    for (const finger of this.fingers.values()) if (finger.role === 'stick') return true
    return false
  }

  /** Would a finger landing here take the stick? */
  takes(x: number, y: number) {
    if (this.off || this.holding) return false
    if (this.tight || this.fixed) return Math.hypot(x - this.rest.x, y - this.rest.y) < this.reach * 1.45
    const { width, height } = this.size()
    const across = this.left ? width - x : x
    return height > width ? across < width * 0.5 && y > height * 0.52 : across < width * 0.42 && y > height * 0.3
  }

  down(id: number, x: number, y: number, now: number) {
    const finger: Finger = { role: 'look', x, y, at: now, downX: x, downY: y, since: now, moved: false }
    let looking = 0
    let thumb: Finger | null = null
    let partner: Finger | null = null
    for (const each of this.fingers.values()) {
      if (each.role === 'spare') continue
      if (each.role === 'look') looking++
      else thumb = each
      if (!each.moved && now - each.since < PINCH_SOON && Math.hypot(x - each.x, y - each.y) < PINCH_WIDE) partner = each
    }
    // Whichever of the two came first, and whichever of them is over the stick.
    if (partner && looking + (thumb ? 1 : 0) === 1) {
      if (partner === thumb) {
        thumb.role = 'look'
        this.settle()
      }
    } else if (this.takes(x, y)) {
      finger.role = 'stick'
      this.unlock()
      const { width, height } = this.size()
      const edge = this.reach * 0.6
      if (this.fixed || this.tight) restStick(this.stick, this.rest.x, this.rest.y)
      else restStick(this.stick, Math.max(edge, Math.min(width - edge, x)), Math.min(height - edge, y))
      this.asked.stick()
    } else if (looking > (thumb ? 0 : 1)) finger.role = 'spare'
    this.fingers.set(id, finger)
    this.spread = this.apart()
  }

  move(id: number, x: number, y: number, now: number) {
    const finger = this.fingers.get(id)
    if (!finger) return
    const dx = x - finger.x
    const dy = y - finger.y
    const took = Math.max(4, now - finger.at)
    finger.x = x
    finger.y = y
    finger.at = now
    if (!finger.moved) {
      if (Math.hypot(x - finger.downX, y - finger.downY) < STILL) return
      finger.moved = true
    }
    if (finger.role === 'stick') {
      dragStick(this.stick, x, y, this.reach, !this.fixed && !this.tight)
      this.asked.stick()
    } else if (finger.role === 'look') {
      const spread = this.apart()
      if (spread && this.spread) this.asked.pinch(-Math.log(spread / this.spread) * 5)
      else {
        // Careful when slow, quicker when flicked: half a turn takes one swipe and a small nudge stays small.
        const gain = Math.min(1.75, 0.8 + (Math.hypot(dx, dy) / took) * 0.42)
        this.looked += Math.abs(dx)
        this.asked.look(dx * gain, dy * gain)
      }
      this.spread = spread
    }
  }

  /** `kept` is false when the browser took the finger away rather than the player lifting it. */
  up(id: number, now: number, kept = true) {
    const finger = this.fingers.get(id)
    if (!finger) return
    this.fingers.delete(id)
    if (finger.role === 'stick') {
      const locks = kept && this.stick.lock >= 1
      this.settle()
      if (locks) this.lockOn()
    }
    this.spread = this.apart()
    if (!kept || finger.role !== 'look' || finger.moved || now - finger.since > TAP || this.tight) return
    const { last } = this
    const again = finger.since - last.at < AGAIN && Math.hypot(finger.x - last.x, finger.y - last.y) < 34
    last.x = finger.x
    last.y = finger.y
    last.at = again ? -Infinity : now
    if (again) this.asked.twice(finger.x, finger.y)
  }

  lockOn() {
    if (this.onwards) return
    this.onwards = true
    this.asked.locked(true)
    this.asked.stick()
  }

  unlock() {
    if (!this.onwards) return
    this.onwards = false
    this.asked.locked(false)
    this.asked.stick()
  }

  /** The screen says that nothing is touching it, so anything still here was lost on the way up. */
  sweep() {
    if (!this.fingers.size) return
    const held = this.holding
    this.fingers.clear()
    this.spread = 0
    if (held) this.settle()
  }

  /** Lets go of everything at once. */
  clear() {
    this.fingers.clear()
    this.spread = 0
    this.last.at = -Infinity
    this.settle()
    this.unlock()
  }

  /** Puts the ring back where it rests. Call after moving `rest`. */
  settle() {
    restStick(this.stick, this.rest.x, this.rest.y)
    this.asked.stick()
  }

  /** How far apart the two looking fingers are, or 0 with fewer than two. */
  private apart() {
    let first: Finger | null = null
    for (const finger of this.fingers.values()) {
      if (finger.role !== 'look') continue
      if (first) return Math.hypot(first.x - finger.x, first.y - finger.y)
      first = finger
    }
    return 0
  }
}
