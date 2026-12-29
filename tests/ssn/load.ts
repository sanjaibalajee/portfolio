/** How it holds up: one full campus, then 1,000 people at once, then 1,000 with no lobby. `npm run load:ssn` */
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { CLOSE, SEATS, SEND_EVERY, spareCampus } from '../../lib/ssn-live/protocol'
import { createBot } from '../../scripts/ssn/bots'
import { ORIGIN, until, Visitor } from './visitor'

const CROWD = Number(process.env.SSN_CROWD || 1000)
const port = 18422
const base = `http://127.0.0.1:${port}`
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
const at = (values: number[], share: number) => [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * share))]
const ms = (value: number) => `${value.toFixed(1)} ms`

const server = spawn(process.execPath, ['--import', 'tsx', 'scripts/ssn/live-server.ts'], {
  env: { ...process.env, SSN_PORT: String(port), SSN_PER_ADDRESS: String(SEATS), SSN_JOINS: '100000' }, stdio: ['ignore', 'pipe', 'inherit'],
})
/** Processor seconds the server has used. Linux only. */
const work = () => {
  const fields = readFileSync(`/proc/${server.pid}/stat`, 'utf8').split(') ')[1].split(' ')
  return (Number(fields[11]) + Number(fields[12])) / 100
}

/** Everyone walks about for a while. Reports what reached them and how long it took. */
async function walkAbout(visitors: Visitor[], seconds: number) {
  const walks = visitors.map(() => createBot())
  const sentAt = visitors.map(() => new Map<string, number>())
  const delays: number[] = []
  const gaps: number[] = []
  const rooms = new Map<string, Visitor[]>()
  for (const visitor of visitors) {
    const url = visitor.socket.url.split('?')[0]
    rooms.set(url, [...(rooms.get(url) ?? []), visitor])
  }
  // One pair of eyes on each campus is enough to time everyone there.
  for (const crowd of rooms.values()) {
    const [watcher, ...others] = crowd
    const bySlot = new Map(others.map(other => [other.hello?.slot, sentAt[visitors.indexOf(other)]]))
    let last = 0
    watcher.onTick = ({ moved }) => {
      const now = performance.now()
      if (last) gaps.push(now - last)
      last = now
      for (const { slot, state } of moved) {
        const sent = bySlot.get(slot)?.get(`${state.x},${state.z}`)
        if (sent) delays.push(now - sent)
      }
    }
  }
  const before = { work: work(), bytes: visitors.reduce((sum, visitor) => sum + visitor.bytes, 0), frames: visitors.reduce((sum, visitor) => sum + visitor.frames, 0) }
  const started = performance.now()
  let messages = 0
  const steps = Math.round((seconds * 1000) / SEND_EVERY)
  for (let step = 0; step < steps; step++) {
    visitors.forEach((visitor, i) => {
      const message = walks[i](SEND_EVERY / 1000)
      if (!message) return
      const view = new DataView(message.buffer)
      sentAt[i].set(`${view.getInt16(1) / 32},${view.getInt16(3) / 32}`, performance.now())
      visitor.socket.send(message)
      messages++
    })
    await wait(Math.max(0, started + (step + 1) * SEND_EVERY - performance.now()))
  }
  const span = (performance.now() - started) / 1000
  const total = (key: 'bytes' | 'frames') => (visitors.reduce((sum, visitor) => sum + visitor[key], 0) - before[key]) / span / visitors.length
  console.log(`  each sent ${(messages / span / visitors.length).toFixed(1)} messages/s, received ${total('frames').toFixed(1)} messages/s and ${Math.round(total('bytes'))} bytes/s`)
  console.log(`  update to screen ${ms(at(delays, 0.5))} typical, ${ms(at(delays, 0.95))} p95; gap between batches ${ms(at(gaps, 0.5))} typical, ${ms(at(gaps, 0.95))} p95`)
  console.log(`  server used ${(((work() - before.work) / span) * 100).toFixed(0)}% of one core`)
  for (const visitor of visitors) visitor.onTick = undefined
}

const check = (fine: boolean, text: string) => {
  if (fine) return
  console.error(`  FAILED: ${text}`)
  process.exitCode = 1
}

async function run() {
  try {
    await new Promise(resolve => server.stdout.once('data', resolve))
    console.log(`one campus, ${SEATS} people, everyone moving`)
    const full = Array.from({ length: SEATS }, () => new Visitor(base, 'bbbbb', { keep: false }))
    await Promise.all(full.map(visitor => visitor.ready()))
    const late = new Visitor(base, 'bbbbb')
    await until(() => late.closed)
    check(late.closed === CLOSE.full, 'a 33rd person got in')
    await walkAbout(full, 4)
    check(full.every(visitor => visitor.people.size === SEATS && !visitor.closed), 'someone could not see everyone')
    full.forEach(visitor => visitor.socket.close())
    await wait(300)

    console.log(`${CROWD} people arriving at once through the lobby`)
    const started = performance.now()
    const took: number[] = []
    let refused = 0
    const crowd = await Promise.all(Array.from({ length: CROWD }, async () => {
      for (let full = ''; ; ) {
        const { campus } = (await (await fetch(`${base}/campus?not=${full}`, { headers: { Origin: ORIGIN } })).json()) as { campus: string }
        const visitor = new Visitor(base, campus, { keep: false })
        await until(() => visitor.hello || visitor.closed, 20_000)
        if (visitor.hello) {
          took.push(performance.now() - started)
          return visitor
        }
        refused++
        full = campus
      }
    }))
    const sizes = new Map<string, number>()
    for (const { socket } of crowd) sizes.set(socket.url.split('?')[0], (sizes.get(socket.url.split('?')[0]) ?? 0) + 1)
    const spread = [...sizes.values()]
    console.log(`  all in after ${ms(performance.now() - started)} (typical ${ms(at(took, 0.5))}), ${refused} turned away and sent on`)
    console.log(`  ${spread.length} campuses holding ${Math.min(...spread)} to ${Math.max(...spread)}`)
    check(Math.max(...spread) <= SEATS && spread.length <= Math.ceil(CROWD / 28) + 2, 'badly spread')
    await walkAbout(crowd, 4)
    check(crowd.every(visitor => !visitor.closed), 'someone was dropped')
    crowd.forEach(visitor => visitor.socket.terminate())
    await wait(500)

    console.log(`${CROWD} people with no lobby, each picking a campus`)
    const tries: number[] = []
    const begun = performance.now()
    const alone = await Promise.all(Array.from({ length: CROWD }, async () => {
      for (let attempt = 0; ; attempt++) {
        const visitor = new Visitor(base, spareCampus(attempt), { keep: false })
        await until(() => visitor.hello || visitor.closed, 20_000)
        if (!visitor.hello) continue
        tries.push(attempt + 1)
        return visitor
      }
    }))
    const places = new Set(alone.map(({ socket }) => socket.url.split('?')[0]))
    console.log(`  all in after ${ms(performance.now() - begun)}, on ${places.size} campuses, ${at(tries, 0.5)} tries typical, ${Math.max(...tries)} at most`)
    alone.forEach(visitor => visitor.socket.terminate())
  } finally {
    server.kill()
  }
}
void run()
