/** The live campus on this machine: the same rooms, lobby and boards as the worker, kept in memory. */
import { createHash, randomBytes } from 'node:crypto'
import { createServer, type IncomingMessage } from 'node:http'
import type { AddressInfo } from 'node:net'
import { networkInterfaces } from 'node:os'
import { parseArgs } from 'node:util'
import { pathToFileURL } from 'node:url'
import { WebSocketServer, WebSocket, type RawData } from 'ws'
import { networkOf } from '../../lib/ssn-live/address'
import { Boards, isBoard } from '../../lib/ssn-live/boards'
import { take, type Allowance } from '../../lib/ssn-live/limits'
import { readConfessMode } from '../../lib/ssn-live/confessions'
import { Lobby } from '../../lib/ssn-live/lobby'
import {
  CAMPUS_CODE, CHAT_PHRASES, CLOSE, isParty, PER_ADDRESS, readAvoid, readChatMode, readName, SEATS, SEEN_EVERY, SEND_EVERY, SIGNAL_LARGEST, SWEEP_EVERY, UNREAD, VERSION, type ChatMode,
} from '../../lib/ssn-live/protocol'
import { Room, type Person } from '../../lib/ssn-live/room'
import { encodeBye, encodePhrase, encodeSeen, HELLO } from '../../lib/ssn-live/wire'
import { createBot } from './bots'
import { createConfessions } from './confessions'

export type ServerOptions = {
  port?: number
  host?: string
  bots?: number
  /** Exact origins to allow. With none, any page served from a private network address may connect. */
  origins?: string[]
  /** Most people from one address on one campus. */
  perAddress?: number
  /** New arrivals a minute from one address, counting questions to the lobby. */
  joins?: number
  /** Messages someone may leave unread before being dropped. */
  unread?: number
  sweepEvery?: number
  /** Free text, only ready-made lines, or nothing. */
  chat?: ChatMode
  /** The same for the confession board, which doesn't follow the chat. Unlike the worker's it takes free text without any secrets: it is for trying things out. */
  confess?: ChatMode
  /** The owner's secret for seeing what reports have hidden, putting it back and removing any of it. Without one nobody can. */
  confessKey?: string
  /** Whether people can talk. There is no relay here: the pages reach each other over this network, and so learn each other's addresses. */
  voice?: boolean
}

/** Most sockets this machine will hold at once, whoever they are from. */
const MOST_SOCKETS = 4000
/** Bytes waiting for one slow reader before giving up on them. */
const MOST_WAITING = 256 * 1024

const BOT_SPEAKS_EVERY = 90_000

const PRIVATE = /^(localhost|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d+\.\d+|\[::1\]|\[f[cd][0-9a-f:]+\]|[\w-]+\.local)$/

function isPrivate(origin: string) {
  try {
    return PRIVATE.test(new URL(origin).hostname)
  } catch {
    return false
  }
}

const bytesOf = (data: RawData) => (data instanceof Buffer ? data : null)
const urlOf = (req: IncomingMessage) => {
  try {
    return new URL(req.url ?? '/', 'http://local')
  } catch {
    return new URL('http://local/nowhere')
  }
}

export function startServer({
  port = 3422, host = '0.0.0.0', bots = 0, origins = [], perAddress = PER_ADDRESS, joins = 240, unread = UNREAD, sweepEvery = SWEEP_EVERY, chat = 'on', confess = 'on', confessKey, voice = true,
}: ServerOptions = {}) {
  const salt = randomBytes(16)
  const confessions = createConfessions({ mode: confess, salt: salt.toString('hex'), secret: confessKey })
  const rooms = new Map<string, Room>()
  const pretend = new Set<string>()
  const lobby = new Lobby()
  const boards = new Boards(Date.now())
  const arrivals = new Map<string, Allowance>()
  const timers = new Set<ReturnType<typeof setTimeout>>()
  const allowed = (origin?: string) => !!origin && (origins.length ? origins.includes(origin) : isPrivate(origin))
  const hash = (req: IncomingMessage) => createHash('sha256').update(salt).update(networkOf(req.socket.remoteAddress ?? '')).digest('hex').slice(0, 16)

  /** Whether this address may knock once more. */
  const mayArrive = (address: string) => {
    const arrival = arrivals.get(address) ?? { left: joins, at: Date.now() }
    arrivals.set(address, arrival)
    return take(arrival, Date.now(), joins / 60, joins)
  }

  const after = (ms: number, run: () => void) => {
    const timer = setTimeout(() => {
      timers.delete(timer)
      run()
    }, ms)
    timers.add(timer)
  }

  const roomFor = (code: string) => {
    const known = rooms.get(code)
    if (known) return known
    const room: Room = new Room({
      now: Date.now,
      later: ms => after(ms, () => room.flush()),
      score(person, board, value) {
        if (boards.submit(board, { ...person, value }, Date.now()) === 0) room.announce(person, board, value)
      },
      keep() {},
      remember() {},
      ...(voice && { admit: person => room.admit(person, { pass: { servers: [], relay: false, until: Date.now() + 7_200_000 }, user: '' }) }),
    }, { perAddress: isParty(code) ? SEATS : perAddress, unread, chat, party: isParty(code), pretend })
    rooms.set(code, room)
    return room
  }
  const report = (code: string, room: Room) => lobby.report(code, room.people.size, Date.now())

  const http = createServer((req, res) => {
    const { origin } = req.headers
    if (!allowed(origin)) return void res.writeHead(403).end()
    const url = urlOf(req)
    const reply = (status: number, body: unknown) =>
      void res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': origin, Vary: 'Origin' }).end(JSON.stringify(body))
    if (url.pathname.split('/')[1] === 'confessions') return void confessions(req, url.pathname, reply)
    if (req.method !== 'GET') return reply(405, null)
    if (url.pathname === '/campus') return mayArrive(hash(req)) ? reply(200, { campus: lobby.offer(Date.now(), readAvoid(url.searchParams.get('not'))) }) : reply(429, null)
    const board = url.pathname.match(/^\/boards\/(\w+)$/)?.[1]
    if (board && isBoard(board)) return reply(200, boards.top(board, Date.now()))
    reply(404, null)
  })

  const sockets = new WebSocketServer({ noServer: true, maxPayload: SIGNAL_LARGEST * 2, perMessageDeflate: false })
  http.on('upgrade', (req, stream, head) => {
    const url = urlOf(req)
    const code = url.pathname.match(/^\/campus\/(\w+)$/)?.[1] ?? ''
    const address = hash(req)
    stream.on('error', () => stream.destroy())
    if (!CAMPUS_CODE.test(code) || !allowed(req.headers.origin) || sockets.clients.size >= MOST_SOCKETS) {
      stream.end('HTTP/1.1 403 Forbidden\r\n\r\n')
      return
    }
    const welcome = url.searchParams.get('v') === String(VERSION)
    const busy = welcome && !mayArrive(address)
    sockets.handleUpgrade(req, stream, head, socket => {
      if (welcome && !busy) return attach(socket, code, address, url.searchParams)
      socket.on('error', () => socket.terminate())
      turnAway(socket, busy ? CLOSE.busy : CLOSE.version)
    })
  })

  /** A polite close, then a firm one for anyone who doesn't answer it. */
  const end = (socket: WebSocket, code: number) => {
    socket.close(code)
    after(2000, () => socket.terminate())
  }
  const turnAway = (socket: WebSocket, code: number) => {
    socket.send(encodeBye(code))
    end(socket, code)
  }

  function attach(socket: WebSocket, code: string, address: string, asked: URLSearchParams) {
    const me = asked.get('me') ?? ''
    socket.on('error', () => socket.terminate())
    const room = roomFor(code)
    const person = room.join({
      send(bytes) {
        if (socket.readyState !== WebSocket.OPEN) return
        // Someone too slow to keep up starts afresh rather than filling this machine's memory.
        if (socket.bufferedAmount > MOST_WAITING) socket.terminate()
        else socket.send(bytes)
      },
      close: status => end(socket, status),
    }, /^[0-9a-f]{16}$/.test(me) ? me : randomBytes(8).toString('hex'), address, readName(asked.get('name')), asked.get('voice') === '1')
    report(code, room)
    if (!person) return turnAway(socket, CLOSE.full)
    socket.on('message', (data, isBinary) => {
      if (!isBinary && String(data) === 'ping') {
        room.touch(person.slot)
        socket.send('pong')
      } else room.hear(person.slot, isBinary ? bytesOf(data) : null)
    })
    socket.on('close', () => {
      if (room.people.get(person.slot) === person) room.leave(person.slot)
      report(code, room)
    })
  }

  const sweeping = setInterval(() => {
    for (const [code, room] of rooms) {
      room.sweep()
      if (room.people.size) report(code, room)
      else if (room.isForgotten()) rooms.delete(code)
    }
    for (const [address, arrival] of arrivals) if (Date.now() - arrival.at > 120_000) arrivals.delete(address)
  }, sweepEvery)

  const walkers = Array.from({ length: bots }, () => {
    const room = roomFor(lobby.offer(Date.now()))
    let read = 0
    const key = randomBytes(8).toString('hex')
    pretend.add(key)
    const person: Person | null = room.join({
      send(bytes) {
        if (bytes[0] !== HELLO && ++read % SEEN_EVERY === 0 && person) room.hear(person.slot, encodeSeen(read))
      },
      close() {},
    }, key, key)
    for (const [code, each] of rooms) if (each === room) report(code, room)
    return { room, person, walk: createBot() }
  })
  const walking = setInterval(() => {
    for (const { room, person, walk } of walkers) {
      if (!person) continue
      if (Math.random() < SEND_EVERY / BOT_SPEAKS_EVERY) room.hear(person.slot, encodePhrase(true, Math.floor(Math.random() * CHAT_PHRASES.length)))
      const message = walk(SEND_EVERY / 1000)
      if (message) room.hear(person.slot, message)
      else room.touch(person.slot)
    }
  }, SEND_EVERY)

  const ready = new Promise<number>((resolve, reject) => {
    http.once('error', reject)
    http.listen(port, host, () => resolve((http.address() as AddressInfo).port))
  })
  return {
    ready,
    rooms,
    stop() {
      clearInterval(sweeping)
      clearInterval(walking)
      timers.forEach(clearTimeout)
      for (const socket of sockets.clients) socket.terminate()
      http.closeAllConnections()
      return new Promise(resolve => http.close(resolve))
    },
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { values } = parseArgs({ options: { bots: { type: 'string', default: '0' } } })
  const origins = (process.env.SSN_ALLOWED_ORIGINS ?? '').split(',').map(origin => origin.trim()).filter(Boolean)
  const bots = Math.min(500, Math.max(0, Math.floor(Number(values.bots)) || 0))
  startServer({
    port: Number(process.env.SSN_PORT || 3422), bots, origins,
    chat: readChatMode(process.env.SSN_CHAT, 'on'), confess: readConfessMode(process.env.SSN_CONFESS), confessKey: process.env.SSN_CONFESS_KEY, perAddress: Number(process.env.SSN_PER_ADDRESS || PER_ADDRESS), joins: Number(process.env.SSN_JOINS || 240),
  }).ready.then(port => {
    const addresses = Object.values(networkInterfaces()).flat().filter(net => net?.family === 'IPv4').map(net => `http://${net?.address}:${port}`)
    console.log(`live campus ready, ${bots} bots\n${addresses.join('\n')}`)
  }, error => {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = 1
  })
}
