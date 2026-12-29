/** Pages at the common room's tables with the real room behind them, over lines that the test can slow down, block or cut. */
import { mock } from 'node:test'
import { createCompany, type Member } from '../../lib/ssn-live/company'
import { COMMON_ROOM } from '../../lib/ssn-live/protocol'
import type { Person } from '../../lib/ssn-live/room'
import { encodeState, readServer, stillState, type FromServer } from '../../lib/ssn-live/wire'
import type { Desk } from '../../lib/ssn-world/common-room-tables'
import { setUp } from '../ssn/place'

type Spot = { x: number; z: number }
type Table = { update: (delta: number) => void }
type Page = { readonly on: boolean; readonly person: Person | null; tables: Table[]; deliver: () => void; locate: () => void; company: { update: () => void } }
const STEP = 20

export function openRoom() {
  const place = setUp()
  const { room, world } = place
  mock.method(performance, 'now', () => world.now)
  const pages: Page[] = []

  const join = (key: string, spot: Spot) => {
    let person: Person | null = null
    let up: { at: number; bytes: Uint8Array }[] = []
    let down: { at: number; message: FromServer }[] = []
    let said = ''
    const page = {
      spot, tables: [] as Table[],
      /** Milliseconds each way. */
      lag: 40,
      /** While true, nothing gets out: it is all kept, and arrives at once. */
      blocked: false,
      /** The socket has died and nobody has noticed: what is sent goes nowhere. */
      dead: false,
      get on() { return person !== null },
      get person() { return person },
      connect() {
        page.dead = false
        person = room.join({ send: bytes => void down.push({ at: world.now + page.lag, message: readServer(new Uint8Array(bytes).buffer) as FromServer }), close: () => page.cut() }, key, key)
      },
      cut() {
        if (person) room.leave(person.slot)
        person = null
        up = []
        down = []
        greeted = false
        said = ''
      },
      deliver() {
        while (down.length && down[0].at <= world.now) {
          const { message } = down.shift()!
          if (message.type === 'hello') {
            greeted = true
            company.greeted(message, true)
          } else company.hear(message)
        }
        if (page.blocked) return
        while (up.length && up[0].at <= world.now && person) room.hear(person.slot, up.shift()!.bytes)
      },
    }
    let greeted = false
    const locate = (afresh = false) => {
      const now = `${page.spot.x} ${page.spot.z}`
      if (now === said && !afresh) return
      if (send(encodeState({ ...stillState(), ...page.spot }))) said = now
    }
    const send = (bytes: Uint8Array) => {
      if (page.dead || !greeted) return false
      up.push({ at: world.now + page.lag, bytes: bytes.slice() })
      return true
    }
    const company = createCompany({
      send, locate, together: () => greeted, now: () => world.now, name: () => person?.name ?? 0, called: () => '', position: () => page.spot, place: () => COMMON_ROOM,
      campus: () => 'ccccc', move: async () => false, doubt() {},
      *members(): Iterable<Member> {
        for (const other of pages) {
          const { person: them } = other
          if (other === self || !them?.placed) continue
          yield { id: them.name + 1, ref: them.ref, called: '', look: them.look, where: them.where, closed: false, listening: true, at: { x: them.state.x, z: them.state.z } }
        }
      },
    })
    const desk: Desk = { social: company.social, time: () => world.now / 1000, say() {}, mutter() {}, knock() {}, random: () => 0.4 }
    const self = Object.assign(page, { social: company.social, company, desk, locate })
    pages.push(self)
    page.connect()
    return self
  }

  const pass = (ms: number) => {
    for (let gone = 0; gone < ms; gone += STEP) {
      place.pass(STEP)
      for (const page of pages) {
        page.deliver()
        if (page.on) page.locate()
        page.company.update()
        for (const table of page.tables) table.update(STEP / 1000)
      }
    }
  }
  return { room, world, join, pass, done: () => mock.restoreAll() }
}
