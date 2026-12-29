/** A room by itself, on a clock the test controls. */
import assert from 'node:assert/strict'
import { SEATS, type Board } from '../../lib/ssn-live/protocol'
import { Room, type Keepsake, type Memory, type RoomLimits } from '../../lib/ssn-live/room'
import { readServer, stillState, type Arrival, type FromServer, type State } from '../../lib/ssn-live/wire'

export const arrival = (person: Partial<Arrival>): Arrival => ({ slot: 1, name: 1, called: '', look: 0, where: 0, closed: false, listening: true, placed: true, ref: 1, age: 0, state: stillState(), ...person })
export const at = (state: Partial<State>) => ({ ...stillState(), ...state })

export function setUp(limits: Partial<RoomLimits> = {}, memory?: Memory) {
  const world = { now: 1_000_000, scores: [] as [Board, number][], due: null as number | null, kept: new Map<number, Keepsake>(), remembered: 0 }
  const room = new Room({
    now: () => world.now,
    later: ms => {
      assert.equal(world.due, null, 'only one flush is ever waiting')
      world.due = world.now + ms
    },
    score: (person, board, value) => void world.scores.push([board, value]),
    keep: ({ seat, ...person }) => void world.kept.set(person.slot, structuredClone(person)),
    remember: () => void world.remembered++,
  }, { perAddress: SEATS, ...limits }, memory)
  const pass = (ms: number) => {
    const end = world.now + ms
    while (world.due !== null && world.due <= end) {
      world.now = Math.max(world.now, world.due)
      world.due = null
      room.flush()
    }
    world.now = end
  }
  const join = (key = Math.random().toString(16), address = key, wish: number | null = null) => {
    const heard: FromServer[] = []
    const visitor = {
      heard, closed: 0,
      all: <T extends FromServer['type']>(type: T) => heard.filter((message): message is Extract<FromServer, { type: T }> => message.type === type),
      ticks: () => heard.filter(message => message.type === 'tick'),
    }
    const person = room.join({
      send: bytes => void heard.push(readServer(new Uint8Array(bytes).buffer) as FromServer),
      close: code => void (visitor.closed = code),
    }, key, address, wish)
    const slot = person?.slot ?? -1
    return Object.assign(visitor, { person, slot, id: (person?.name ?? -1) + 1, says: (bytes: Uint8Array) => room.hear(slot, bytes) })
  }
  return { world, room, pass, join }
}
