import { AVATAR_CODES, packAvatar, unpackAvatar } from '../ssn-live/avatar'
import type { Social } from '../ssn-live/social'
import { createBoard, quietShow } from './festival-board'
import { createBursts } from './festival-bursts'
import {
  createNotices, dayOf, eventsOf, festivalOn, greeting, hourOf, isExamWeek, MINUTE, RING, type EventKind, type Happening, type Notice,
} from './festival-calendar'
import { createDecor } from './festival-decor'
import { festShow } from './festival-fest'
import { holiShow } from './festival-holi'
import { byTier, type Kit, type Maker, type Show } from './festival-kit'
import { kiteShow } from './festival-kites'
import { lanternShow } from './festival-lanterns'
import { lightsShow, midnightShow, rainShow } from './festival-midnight'
import { mobShow } from './festival-mob'
import { peacockShow } from './festival-peacock'
import { powerShow } from './festival-power'
import { createShared } from './festival-share'
import { wantsTelling } from './festival-tell'
import { createTroupe } from './festival-troupe'
import { createTasks } from './games-keepsakes-tasks'
import { indoors } from './interior-room'
import { isNumber, recall, remember } from './memory'
import { TOWER } from './places'
import type { Stage, System } from './stage'

export type FestivalOptions = {
  /** The live connection, once there is one. Everything works without it. */
  social?: () => Social | null
  /** Changes how the player's own body looks, as a packed avatar: `people.setAvatar`. */
  dress?: (code: number) => void
  /** True while the weather is really Chennai's, not one the visitor has chosen. */
  real?: () => boolean
  /** True while it would be rude to interrupt: the run, a game. Notices wait. */
  busy?: () => boolean
}
export type FestivalSystem = System & {
  /** What is built just now, by id. */
  readonly on: string[]
}

type Plan = {
  make: Maker
  /** Seconds before the start when people begin to arrive, and seconds after the end before the last trace is gone. */
  lead: number; tail: number
  /** How near the camera must be, in metres, for any of it to be built. */
  reach: number
  /** Needs people, whose figures are made a moment earlier so that no one frame does it all. */
  crowd?: boolean
}
const PLANS: Record<EventKind, Plan> = {
  lanterns: { make: lanternShow, lead: 45, tail: 45, reach: 420, crowd: true },
  mob: { make: mobShow, lead: 80, tail: 0, reach: 170, crowd: true },
  kites: { make: kiteShow, lead: 40, tail: 15, reach: 260, crowd: true },
  peacock: { make: peacockShow, lead: 4, tail: 14, reach: 130 },
  holi: { make: holiShow, lead: 45, tail: 45, reach: 210, crowd: true },
  fest: { make: festShow, lead: 120, tail: 45, reach: 230, crowd: true },
  power: { make: powerShow, lead: 2, tail: 4, reach: Infinity },
  midnight: { make: midnightShow, lead: 900, tail: 40, reach: 420, crowd: true },
  lights: { make: lightsShow, lead: 40, tail: 10, reach: 700, crowd: true },
}
/** Said instead of the usual when it is too wet. */
const RAINED: Partial<Record<EventKind, string>> = {
  lanterns: 'too wet for paper lanterns. there is always the next hour.',
  kites: 'kite hour is off. the rain got there first.',
  lights: 'no lights tonight. the rain got there first.',
}
const WET = 0.45
/** How long before people are wanted, in seconds, their figures may be made if there is a quiet moment for it. */
const AHEAD = 60
/** How much further away something may get before it is packed up, so walking along the edge does not build it twice. */
const SLACK = 60
/** Real rain has to mean it for this many seconds before anybody dances, and then not again for a while. */
const SOAK = 20
const HIDDEN = 31
const REST = 25 * 60

type Running = { event: Happening; plan: Plan; show: Show }
const isCode = (value: unknown): value is number => isNumber(value) && Number.isSafeInteger(value) && value >= 0 && value < AVATAR_CODES

/** The campus calendar: what is on, who has been told, and whatever has to be built for it. */
export function createFestival(stage: Stage, { social = () => null, dress, real = () => false, busy = () => false }: FestivalOptions = {}): FestivalSystem {
  const { bus, player, air, camera } = stage
  const troupe = createTroupe(stage)
  const bursts = createBursts(stage)
  const shared = createShared(() => stage.now(), social)
  const tasks = createTasks(stage)
  const people = () => quietly(() => troupe.ready())
  const kit: Kit = {
    stage, troupe, bursts, shared, social, power: 1,
    of: byTier(stage),
    // The saved outfit is only ever read here, so putting it back is always possible.
    wear(change) {
      const code = recall<number | null>('avatar', null, isCode)
      if (code === null) return
      const avatar = change ? change(unpackAvatar(code)) : unpackAvatar(code)
      dress?.(packAvatar(avatar))
      social()?.setAvatar(avatar)
    },
  }
  const running = new Map<string, Running>()
  const notices = createNotices()
  const lines: string[] = []
  let look = 0
  let quiet = 0
  let walked = 0
  let greeted = recall('greeted', 0, isNumber)
  let welcome = ''

  const away = (x: number, z: number) => Math.hypot(camera.position.x - x, camera.position.z - z)
  const due = (now: number, { from, to }: Happening, { lead, tail }: Plan) => now >= from - lead * 1000 && now < to + tail * 1000

  /** Things that stand for a day or longer, by the tower. Each is built once somebody is near enough to see it. */
  type Standing = { key: (now: number) => string | null; make: (now: number) => Show; reach: number; crowd?: boolean; up: { key: string; show: Show } | null }
  const standing: Standing[] = [
    {
      reach: 260, up: null,
      key: now => { const feast = festivalOn(dayOf(now)); return feast && `${feast.id}-${dayOf(now)}` },
      make: now => createDecor(kit, festivalOn(dayOf(now))!, dayOf(now)),
    },
    { reach: 140, up: null, key: () => 'board', make: () => createBoard(kit) },
    {
      reach: 150, up: null, crowd: true,
      key: now => (isExamWeek(dayOf(now)) && hourOf(now) > 8 && hourOf(now) < 22 ? 'quiet' : null),
      make: now => quietShow(kit, { id: 'quiet', kind: 'mob', from: now, to: now, seed: 1, at: TOWER, where: '' }),
    },
  ]

  let wet = 0
  let rested = 0
  let rain: Running | null = null
  /** Nobody has this in the calendar: it happens when it really rains in Chennai. */
  const pour = (now: number, delta: number) => {
    if (rain) {
      if (now > rain.event.from - MINUTE && now < rain.event.to + 9000 && away(...RING) < 230) {
        if (air.rain < 0.12) rain.event.to = Math.min(rain.event.to, now)
        return
      }
      rain.show.dispose()
      rain = null
      return
    }
    const hour = hourOf(now)
    wet = real() && air.rain > 0.3 && hour > 6 && hour < 23 ? wet + delta : 0
    if (wet < SOAK || stage.time < rested || troupe.busy || away(...RING) > 170) return
    if (!people()) return
    rested = stage.time + REST
    const event: Happening = { id: 'rain', kind: 'mob', from: now, to: now + 5 * MINUTE, seed: dayOf(now), at: RING, where: 'by the clock tower' }
    rain = { event, plan: PLANS.mob, show: quietly(() => rainShow(kit, event)) }
    lines.push('it is really raining in chennai. some people by the clock tower have stopped minding.')
  }

  /**
   * Whatever `make` puts in the scene stays out of the picture until its shaders are ready, which the browser sees to on the side.
   * There are always some seconds to spare before a show, so nobody waits for it and nothing stutters.
   */
  const quietly = <T>(make: () => T): T => {
    const before = new Set(stage.scene.children)
    const made = make()
    const fresh = stage.scene.children.filter(object => !before.has(object))
    if (!fresh.length) return made
    const layer = (number: number) => fresh.forEach(object => object.traverse(part => part.layers.set(number)))
    layer(HIDDEN)
    const wait = async () => {
      try {
        await Promise.all(fresh.map(object => stage.renderer.compileAsync(object, camera, stage.scene)))
      } catch {}
      layer(0)
    }
    void wait()
    return made
  }

  /** Starts at most one thing at a time, so nothing piles up in one frame. */
  const arrange = (now: number) => {
    for (const [id, { event, plan, show }] of running) {
      if (due(now, event, plan) && away(...event.at) < plan.reach + SLACK) continue
      running.delete(id)
      show.dispose()
    }
    for (const thing of standing) {
      if (!thing.up || (thing.key(now) === thing.up.key && away(...TOWER) < thing.reach + SLACK)) continue
      thing.up.show.dispose()
      thing.up = null
    }
    const day = dayOf(now)
    // A build takes a few frames' worth of time, which nobody notices while standing still, so that is waited for while it can be.
    const settled = !player.enabled || player.speed < 0.3
    for (const near of [day - 1, day, day + 1]) for (const event of eventsOf(near)) {
      const plan = PLANS[event.kind]
      if (running.has(event.id) || now >= event.to + plan.tail * 1000 || now < event.from - (plan.lead + AHEAD) * 1000 || away(...event.at) > plan.reach) continue
      if (event.kind in RAINED && air.rain > WET) continue
      if (!due(now, event, plan)) {
        if (plan.crowd && (settled || troupe.made) && !people()) return
        continue
      }
      if (!settled && now < event.from - plan.lead * 500) continue
      if (plan.crowd && !people()) return
      running.set(event.id, { event, plan, show: quietly(() => plan.make(kit, event)) })
      return
    }
    for (const thing of standing) {
      const key = thing.key(now)
      if (thing.up || !key || away(...TOWER) > thing.reach) continue
      if (thing.crowd && !people()) return
      thing.up = { key, show: quietly(() => thing.make(now)) }
      return
    }
  }

  /** In the rain: the usual ten minutes before, nothing at one, and the truth when it should have begun, unless it did. */
  const wording = ({ event, mark, text }: Notice) => {
    const off = air.rain > WET && !running.has(event.id) && RAINED[event.kind]
    if (!off || mark === 'ten' || mark === 'soon') return text
    return mark === 'one' ? '' : off
  }
  const announce = (now: number, delta: number) => {
    if (!player.enabled) return
    walked += delta
    // Let people find their feet first.
    if (walked < 5) return
    const day = dayOf(now)
    if (greeted !== day) {
      greeted = day
      remember('greeted', day)
      const feast = festivalOn(day)
      const hello = feast ? greeting(feast, day) : isExamWeek(day) ? 'exam week. everything is quieter than it looks.' : ''
      // Somebody still walking about at midnight has heard it.
      if (hello && hello !== welcome) lines.push(hello)
      welcome = hello
    }
    const news = notices(now)
    if (wantsTelling()) lines.push(...news.map(wording).filter(Boolean))
    quiet -= delta
    if (!lines.length || quiet > 0 || busy()) return
    bus.emit('say', { text: lines.shift()! })
    if (lines.length > 3) lines.length = 3
    quiet = 7
  }

  return {
    get on() {
      return [...running.keys(), ...(rain ? ['rain'] : []), ...standing.flatMap(({ up }) => (up ? [up.key] : []))]
    },
    update(delta) {
      const now = stage.now()
      if (!Number.isFinite(now)) return
      tasks.update(delta)
      shared.update(delta)
      look += delta
      if (look >= 0.5) {
        announce(now, look)
        if (!indoors.hidden) {
          arrange(now)
          pour(now, look)
        }
        look = 0
      }
      if (indoors.hidden) return
      for (const { event, show } of running.values()) show.update(delta, (now - event.from) / 1000)
      if (rain) rain.show.update(delta, (now - rain.event.from) / 1000)
      for (const { up } of standing) if (up) up.show.update(delta, (now % 1e8) / 1000)
      troupe.update(delta)
      bursts.update()
    },
    dispose() {
      for (const { show } of running.values()) show.dispose()
      running.clear()
      rain?.show.dispose()
      for (const { up } of standing) up?.show.dispose()
      tasks.dispose?.()
      shared.dispose()
      troupe.dispose()
      bursts.dispose()
    },
  }
}
