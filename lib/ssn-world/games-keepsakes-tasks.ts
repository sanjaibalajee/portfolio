import { EMOTES } from '../ssn-live/protocol'
import { isExamWeek, dayOf } from './festival-calendar'
import { keepsakesOf, REWARD, type KeepsakeId, type TaskId } from './games-keepsakes'
import { indoors } from './interior-room'
import { GARDEN, TOWER } from './places'
import { purseOf } from './purse'
import type { Stage, System } from './stage'

const near = (stage: Stage, [x, z]: readonly [number, number], reach: number) => Math.hypot(stage.player.position.x - x, stage.player.position.z - z) < reach
const DANCES = new Set(['dance', 'shuffle', 'kuthu'])
const FOUND: Partial<Record<KeepsakeId, string>> = {
  gold: 'ten small tasks. here is a gold star. medium.',
  pass: 'seven days on campus. your bus pass has been stamped.',
  attendance: 'thirty days on campus. here is a certificate nobody will ask for.',
}

/** Hands something over and says so, once. */
export function hand(stage: Stage, id: KeepsakeId, line: string) {
  if (!keepsakesOf(stage).give(id)) return false
  stage.bus.emit('say', { text: line, tone: 'good' })
  return true
}

/** Watches for the day's small task being done, from what is already going on. Nothing here is announced until it is finished. */
export function createTasks(stage: Stage): System {
  const { bus, player } = stage
  const keep = keepsakesOf(stage)
  let since = 0
  const done = (id: TaskId, amount = 1) => {
    if (!keep.progress(id, amount)) return
    purseOf(stage).earn(REWARD)
    bus.emit('say', { text: `today's small task is done. ${REWARD} coins, and nobody needs to know.`, tone: 'good' })
  }
  const spare = new Set(keep.view().have.map(({ id }) => id))
  const stops = [
    bus.on('emote', ({ index }) => {
      const name = (EMOTES as readonly string[])[index] ?? ''
      if (name === 'wave') done('wave')
      else if (DANCES.has(name)) done('dance')
    }),
    bus.on('buy', () => done('buy')),
    bus.on('jump', () => done('jump')),
    bus.on('sound', ({ kind }) => {
      if (kind === 'splash' && !indoors.id && near(stage, GARDEN, 30)) done('coin')
    }),
    // The few that come from counting are told here, whoever did the counting.
    keep.on(() => {
      for (const { id } of keep.view().have) {
        if (spare.has(id)) continue
        spare.add(id)
        const text = FOUND[id]
        if (text) bus.emit('say', { text, tone: 'good' })
      }
    }),
  ]
  return {
    update(delta) {
      since += delta
      if (since < 0.5) return
      const passed = Math.min(since, 1)
      since = 0
      keep.tick()
      if (indoors.id === 'library') {
        done('library')
        if (isExamWeek(dayOf(stage.now()))) hand(stage, 'ticket', 'the library, in exam week. here is your hall ticket. do not lose it.')
      }
      if (!player.enabled) return
      if (player.seated) done('sit', passed)
      if (player.view === 'selfie') done('selfie', passed)
      if (indoors.id) return
      if (player.riding === 'cycle') done('cycle', player.speed * passed)
      else if (!player.riding && player.speed > 0.2) done('walk', player.speed * passed)
      if (player.speed < 0.05 && !player.riding && !player.seated) done('still', passed)
      if (near(stage, TOWER, 14)) done('tower')
      if (near(stage, GARDEN, 34)) done('garden')
    },
    dispose() {
      stops.forEach(stop => stop())
    },
  }
}
