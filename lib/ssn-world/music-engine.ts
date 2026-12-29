import { quietAway } from './sound-away'
import { ambientAt, GAP_MS, SETLIST, SONG_MS } from '../ssn-live/setlist'
import type { Jukebox, Sent } from '../ssn-live/social'
import { createWay } from './chatter'
import { indoors } from './interior-room'
import { attends, breathe, createRelay, fakeBeat, mixAt, sideOf, type Mix } from './music-clock'
import { createPlayer } from './music-player'
import { soloBooth, type Booth } from './music-queue'
import { createShelf, type Shelf, type Trouble } from './music-shelf'
import { gainOf } from './sound-levels'
import type { Stage } from './stage'

/** Where the sound comes from: between the two speaker stacks, at head height. */
export const SPEAKERS = { x: 132.3, y: 2.6, z: 143.5 }

/** How much the music, or people talking, is covering everything else, 0 to 1. The campus's own sounds should lower themselves by this. */
export const hush = { level: 0 }

export type Playing = { track: number; by: string; startedAt: number }

/** What the panel shows. A new object whenever anything in it changes, the same one otherwise. */
export type MusicView = {
  /** off until you tap listen; blocked when the browser wants another tap. */
  hearing: 'off' | 'starting' | 'on' | 'blocked'
  /** Keep playing at a steady level wherever you walk. */
  roam: boolean
  /** Metres from the speakers. */
  distance: number
  /** Only while there is something it keeps us from hearing: a song that is known plays on. */
  trouble: Trouble | null
  /** This song would not load, though others may. */
  failed: boolean
  playing: Playing | null
  /** The song after this one, as far as anyone can tell. */
  next: number | null
  jukebox: Jukebox
  together: boolean
}

export type Engine = {
  readonly shelf: Shelf
  view: () => MusicView
  on: (listener: () => void) => () => void
  /** Call from a tap or key press. */
  listen: (on: boolean) => void
  setRoam: (on: boolean) => void
  /** Swaps the stand-in jukebox for the shared one once the live connection offers it. Null goes back to playing alone. */
  use: (social: Booth | null) => void
  add: (track: number) => Sent
  vote: (track: number) => Sent
  skip: () => Sent
  /** 0 to 1: how far through the song everyone is. */
  progress: () => number
  /** 0 to 1 for the lamps: the sound itself where it can be measured, a steady pulse where it can't. */
  beat: () => number
  /** A second speaker somewhere else, such as the common room: 0 to 1 while the player is beside it, null when they are not. */
  relay: (level: number | null) => void
  /** Looks up what is on and what comes next. Cheap to call often. */
  prepare: () => void
  /** Moves everything on. The world calls this every frame; with no world calling, the engine keeps its own time. */
  step: (delta: number) => void
  dispose: () => void
}

const ROAM = 'ssn-music-roam'
const STALE = 5000

const recall = () => {
  try {
    return localStorage.getItem(ROAM) === '1'
  } catch {
    return false
  }
}

function createEngine(stage: Stage): Engine {
  const listeners = new Set<() => void>()
  const shelf = createShelf()
  const solo = soloBooth(() => stage.now())
  let booth: Booth = solo
  let leave = solo.onJukebox(() => change())
  let hearing = false
  /** Really hearing it: only these count towards skipping a song. */
  let attending = false
  let roam = recall()
  let playing: Playing | null = null
  let view: MusicView | null = null
  let distance = 999
  let shown = 999
  let level = 0.4
  let stepped = -1
  let timer = 0
  let last = 0
  let gone = false
  const relayed = createRelay(() => performance.now() / 1000)
  const way = createWay()
  const mix: Mix = { volume: 0, pan: 0, cut: 0 }

  function change() {
    view = null
    for (const listener of [...listeners]) listener()
  }
  const player = createPlayer(change)
  const forget = shelf.on(change)

  const attend = (now: boolean) => {
    if (now === attending) return
    attending = now
    booth.setListening(now)
  }

  /** A touch or a return to the page is the browser's leave to make sound again, after a call or a long sleep. */
  const wake = () => {
    if (hearing && !quietAway()) player.wake()
  }
  const back = () => player.retry()
  const watch = (on: boolean) => {
    document.removeEventListener('visibilitychange', wake)
    window.removeEventListener('pointerdown', wake, true)
    window.removeEventListener('keydown', wake, true)
    window.removeEventListener('online', back)
    if (!on) return
    document.addEventListener('visibilitychange', wake)
    window.addEventListener('pointerdown', wake, true)
    window.addEventListener('keydown', wake, true)
    window.addEventListener('online', back)
  }

  /** What is on right now: the jukebox's song, or the setlist by the clock when it has nothing or has stopped keeping up. */
  const current = (): Playing => {
    const now = booth.now()
    const on = booth.jukebox().playing
    return on && now < on.startedAt + SONG_MS + GAP_MS + STALE ? on : ambientAt(now)
  }
  const upNext = (): number | null => {
    const { queue } = booth.jukebox()
    if (queue.length) return queue[0].track
    const at = SETLIST.indexOf(playing?.track ?? -1)
    return at < 0 ? null : SETLIST[(at + 1) % SETLIST.length]
  }

  const prepare = () => {
    const on = current()
    if (!playing || playing.track !== on.track || playing.startedAt !== on.startedAt) {
      playing = on
      change()
    }
    const next = upNext()
    shelf.want(next === null ? [on.track] : [on.track, next])
    if (hearing) player.cue(shelf.get(on.track) ?? null, on.startedAt, SONG_MS / 1000)
  }

  const step = (delta: number) => {
    if (gone) return
    stepped = performance.now()
    solo.tick()
    // Voices come first: the music and everything else make room for them.
    const voices = way.step(delta) * 0.7
    const { camera } = stage
    const [dx, dz] = [SPEAKERS.x - camera.position.x, SPEAKERS.z - camera.position.z]
    distance = Math.hypot(dx, dz, SPEAKERS.y - camera.position.y)
    if (Math.abs(distance - shown) > Math.max(4, shown * 0.2)) {
      shown = distance
      change()
    }
    const inside = indoors.room !== null
    const relay = relayed.read()
    const audible = hearing || relay !== null || (!inside && distance < 150)
    if (audible) prepare()
    const measured = hearing ? player.level() : -1
    const pulse = stage.still ? 0.55 : measured >= 0 ? Math.min(1, 0.18 + measured * 1.5) : fakeBeat(positionSeconds())
    level = breathe(level, pulse, delta, 6, 3)
    if (!hearing) {
      hush.level = breathe(hush.level, voices, delta, 3, 3)
      return
    }
    const e = camera.matrixWorld.elements
    const { volume, pan, cut } = mixAt(distance, inside, roam, relay, mix)
    const loud = gainOf('music')
    attend(attends(attending, volume * loud))
    player.update(booth.now(), volume * loud * 0.9 * way.music, pan ? sideOf(dx, dz, -e[8], -e[10]) * pan : 0, cut, delta)
    hush.level = breathe(hush.level, Math.max(voices, player.state === 'playing' ? Math.min(1, volume * loud * 2.5) : 0), delta, 3, 3)
  }

  const positionSeconds = () => (playing ? (booth.now() - playing.startedAt) / 1000 : 0)

  /** With the page hidden, or no world stepping us, keep time anyway so the song never drifts. */
  const mind = () => {
    // A world that has been taken down has an empty scene: stop with it.
    if (!stage.scene.children.length) return endEngine(stage)
    const now = performance.now()
    if (now - stepped > 400) step(Math.min(1, (now - last) / 1000))
    last = now
  }

  return {
    shelf,
    view() {
      return (view ??= {
        hearing: !hearing ? 'off' : player.state === 'blocked' ? 'blocked' : player.state === 'playing' || player.state === 'failed' ? 'on' : 'starting',
        roam, distance: shown, trouble: shelf.trouble !== 'off' && playing && shelf.get(playing.track) ? null : shelf.trouble, failed: hearing && (player.state === 'failed' || (!!playing && shelf.get(playing.track) === null)),
        playing, next: upNext(), jukebox: booth.jukebox(), together: booth.together,
      })
    },
    on(listener) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    listen(on) {
      hearing = on
      window.clearInterval(timer)
      watch(on)
      if (!on) attend(false)
      if (on) {
        prepare()
        player.start()
        last = performance.now()
        timer = window.setInterval(mind, 200)
      } else {
        player.stop()
        hush.level = 0
      }
      change()
    },
    setRoam(on) {
      roam = on
      try {
        localStorage.setItem(ROAM, on ? '1' : '0')
      } catch {
        // Remembered for this visit only, then.
      }
      change()
    },
    use(social) {
      const next = social ?? solo
      if (next === booth) return
      leave()
      booth = next
      leave = booth.onJukebox(() => change())
      // Until told otherwise the connection takes it that everyone is listening.
      booth.setListening(attending)
      prepare()
      change()
    },
    add: track => booth.addSong(track),
    vote: track => booth.voteSong(track),
    // The server only counts a skip from someone it knows to be listening.
    skip: () => (booth.together && !attending ? 'not allowed' : booth.voteSkip()),
    progress: () => Math.min(1, Math.max(0, positionSeconds() / (SONG_MS / 1000))),
    beat: () => level,
    relay: next => relayed.set(next),
    prepare,
    step,
    dispose() {
      gone = true
      window.clearInterval(timer)
      watch(false)
      leave()
      forget()
      player.dispose()
      shelf.dispose()
      listeners.clear()
      hush.level = 0
    },
  }
}

const engines = new WeakMap<Stage, Engine>()

/** The one music engine of a world. The theatre and the panel both come here, whichever turns up first. */
export function engineFor(stage: Stage): Engine {
  let engine = engines.get(stage)
  if (!engine) engines.set(stage, (engine = createEngine(stage)))
  return engine
}

/** Stops the music and forgets the engine, when the world is taken down. */
export function endEngine(stage: Stage) {
  engines.get(stage)?.dispose()
  engines.delete(stage)
}
