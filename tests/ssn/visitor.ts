/** A bare visitor for tests: a real socket that remembers what it was told. */
import { randomBytes } from 'node:crypto'
import { WebSocket } from 'ws'
import { SEEN_EVERY, VERSION } from '../../lib/ssn-live/protocol'
import { encodeSeen, encodeState, readServer, stillState, type Arrival, type FromServer, type State } from '../../lib/ssn-live/wire'

export const ORIGIN = process.env.SSN_TEST_ORIGIN || 'http://localhost:3421'

export async function until<T>(check: () => T | undefined | false | null, ms = 5000): Promise<T> {
  const end = Date.now() + ms
  while (Date.now() < end) {
    const value = check()
    if (value) return value
    await new Promise(resolve => setTimeout(resolve, 10))
  }
  throw new Error('waited too long')
}

type Seen = { name: number; state: State; look: number; where: number; closed: boolean }
const seen = ({ name, state, look, where, closed }: Arrival): Seen => ({ name, state, look, where, closed })

export class Visitor {
  readonly socket: WebSocket
  readonly people = new Map<number, Seen>()
  hello?: Extract<FromServer, { type: 'hello' }>
  messages: FromServer[] = []
  bytes = 0
  frames = 0
  online = 0
  /** Messages since the hello. */
  read = 0
  bye = 0
  closed = 0
  onTick?: (tick: Extract<FromServer, { type: 'tick' }>) => void

  constructor(base: string, code: string, { origin = ORIGIN, key = randomBytes(8).toString('hex'), keep = true, version = VERSION, reads = true, voice = false } = {}) {
    this.socket = new WebSocket(`${base.replace('http', 'ws')}/campus/${code}?v=${version}&me=${key}${voice ? '&voice=1' : ''}`, { origin, perMessageDeflate: false })
    this.socket.binaryType = 'arraybuffer'
    this.socket.on('error', () => {
      this.closed ||= 1006
    })
    this.socket.on('close', status => {
      this.closed = status
    })
    this.socket.on('message', (data, isBinary) => {
      if (!isBinary) return
      const buffer = data as ArrayBuffer
      this.bytes += buffer.byteLength
      this.frames++
      const message = readServer(buffer)
      if (!message) throw new Error('unreadable message from the server')
      if (keep) this.messages.push(message)
      if (message.type !== 'hello' && ++this.read % SEEN_EVERY === 0 && reads) this.socket.send(encodeSeen(this.read))
      if (message.type === 'hello') {
        this.hello = message
        this.online = message.online
        for (const person of message.people) this.people.set(person.slot, seen(person))
      } else if (message.type === 'tick') {
        this.online = message.online
        for (const slot of message.left) this.people.delete(slot)
        for (const person of message.arrived) this.people.set(person.slot, seen(person))
        for (const { slot, look, where, closed } of message.changed) Object.assign(this.people.get(slot) ?? {}, { look, where, closed })
        for (const { slot, state } of message.moved) {
          const person = this.people.get(slot)
          if (person) person.state = state
        }
        this.onTick?.(message)
      } else if (message.type === 'bye') this.bye = message.code
    })
  }

  ready = () => until(() => this.hello || this.closed)
  /** Every message of one kind so far. */
  all = <T extends FromServer['type']>(type: T) => this.messages.filter((message): message is Extract<FromServer, { type: T }> => message.type === type)
  send = (bytes: Uint8Array) => this.socket.send(bytes)
  move = (state: Partial<State>) => this.socket.send(encodeState({ ...stillState(), ...state }))
}
