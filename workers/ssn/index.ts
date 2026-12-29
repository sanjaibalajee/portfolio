import { networkOf } from '../../lib/ssn-live/address'
import { Boards, isBoard, type BoardsState } from '../../lib/ssn-live/boards'
import { Lobby, type Listing } from '../../lib/ssn-live/lobby'
import { CAMPUS_CODE, CLOSE, isParty, PER_ADDRESS, readAvoid, readChatMode, readName, SEATS, SWEEP_EVERY, UNREAD, VERSION, type Board, type Score } from '../../lib/ssn-live/protocol'
import { carried } from '../../lib/ssn-live/voice-meter'
import { Room, type Keepsake, type Memory, type Person, type Seat } from '../../lib/ssn-live/room'
import { encodeBye } from '../../lib/ssn-live/wire'
import { ask } from './ask'
import { confess, type ConfessEnv } from './confessions'
import { buyPass, hasVoice, isSpent, tearUp, type VoiceEnv } from './voice'

export { SsnConfessions } from './confessions'
export { SsnVoiceMeter } from './voice'

interface Env extends ConfessEnv, VoiceEnv {
  CAMPUSES: DurableObjectNamespace
  LOBBY: DurableObjectNamespace
  BOARDS: DurableObjectNamespace
  ARRIVALS: RateLimit
  BOARD_READS: RateLimit
  ALLOWED_ORIGINS: string
  /** 'on' for free text, 'phrases' for only the ready-made lines, 'off' for neither. Unset means 'phrases'. */
  SSN_CHAT?: string
  /** Secret mixed into address hashes. Without it the confession board takes no free text. */
  ADDRESS_SALT?: string
}

/** How long this copy of the worker reuses a board before asking again. */
const BOARD_FRESH = 5000
/** Past this the client is better off picking a campus itself. */
const LOBBY_PATIENCE = 1500
const REPORT_PATIENCE = 5000
const SAVE_EVERY = 5000

const lobbyOf = (env: Env) => env.LOBBY.get(env.LOBBY.idFromName('lobby'), { locationHint: 'apac' })
const boardsOf = (env: Env) => env.BOARDS.get(env.BOARDS.idFromName('boards'), { locationHint: 'apac' })
const boardCache = new Map<Board, { at: number; body: string }>()
/** Boards being asked for this moment, so that a crowd opening one asks once. */
const boardAsks = new Map<Board, Promise<string>>()

/** A short hash that changes daily, so nothing kept anywhere can be tied back to an address. */
async function hashAddress(address: string, env: Env) {
  const text = `${env.ADDRESS_SALT ?? 'ssn'}:${new Date().toISOString().slice(0, 10)}:${networkOf(address)}`
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest, 0, 8)].map(byte => byte.toString(16).padStart(2, '0')).join('')
}

const addressOf = (req: Request, env: Env) => hashAddress(req.headers.get('CF-Connecting-IP') ?? '', env)
/** If the limiter itself is down, let people in. */
const isAllowed = async (limiter: RateLimit, key: string) => (await limiter.limit({ key }).catch(() => ({ success: true }))).success

/** The page can only read a reason from an open socket, so open one just to say it. */
function turnAway(code: number) {
  const [client, server] = Object.values(new WebSocketPair())
  server.accept()
  server.send(encodeBye(code))
  server.close(code)
  return new Response(null, { status: 101, webSocket: client })
}

/**
 * There is one boards object for the whole world, so as few reads as possible should reach it. Cloudflare's cache in front of
 * this worker answers most (`cache` in wrangler.jsonc); this copy's own memory answers the rest, and only a read that gets past
 * both uses up any of the address's allowance. Null when that is spent.
 */
async function readBoard(board: Board, req: Request, env: Env, ctx: ExecutionContext) {
  const held = () => {
    const kept = boardCache.get(board)
    return kept && Date.now() - kept.at < BOARD_FRESH ? kept.body : boardAsks.get(board)
  }
  const known = held()
  if (known !== undefined) return known
  const kept = boardCache.get(board)
  if (!(await isAllowed(env.BOARD_READS, await addressOf(req, env)))) return kept?.body ?? null
  // Somebody else may have asked meanwhile.
  const since = held()
  if (since !== undefined) return since
  const asking = (async () => {
    try {
      const { ok, body } = await ask(boardsOf(env), `https://boards/${board}`, REPORT_PATIENCE)
      if (ok) boardCache.set(board, { at: Date.now(), body })
      return ok ? body : kept?.body ?? '[]'
    } catch {
      return kept?.body ?? '[]'
    } finally {
      boardAsks.delete(board)
    }
  })()
  boardAsks.set(board, asking)
  // Others may be waiting for this even if whoever asked first has gone.
  ctx.waitUntil(asking)
  return asking
}

const worker = {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const origin = req.headers.get('Origin')
    if (!origin || !env.ALLOWED_ORIGINS.split(',').includes(origin)) return new Response('Forbidden', { status: 403 })
    const reply = (body: string, status = 200, cache = 'no-store') =>
      new Response(body, { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': cache, 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } })
    if (new URL(req.url).pathname.split('/')[1] === 'confessions') return confess(req, env, reply, () => addressOf(req, env), task => ctx.waitUntil(task))
    if (req.method !== 'GET') return reply('null', 405)

    const url = new URL(req.url)
    const [, place, name, extra] = url.pathname.split('/')
    if (extra !== undefined) return reply('null', 404)
    if (place === 'boards' && isBoard(name ?? '')) {
      const body = await readBoard(name as Board, req, env, ctx)
      return body === null ? reply('null', 429) : reply(body, 200, `public, max-age=${BOARD_FRESH / 1000}`)
    }
    if (place !== 'campus') return reply('null', 404)

    const socket = name !== undefined && req.headers.get('Upgrade') === 'websocket'
    if (socket && url.searchParams.get('v') !== String(VERSION)) return turnAway(CLOSE.version)
    const address = await addressOf(req, env)
    if (!(await isAllowed(env.ARRIVALS, address))) return socket ? turnAway(CLOSE.busy) : reply('null', 429)

    if (name === undefined) {
      const avoid = readAvoid(url.searchParams.get('not')).join()
      try {
        const { body, status } = await ask(lobbyOf(env), `https://lobby/offer?not=${avoid}`, LOBBY_PATIENCE)
        return reply(body, status)
      } catch {
        return reply('null', 503)
      }
    }
    if (!CAMPUS_CODE.test(name) || !socket) return reply('null', 404)
    const me = url.searchParams.get('me') ?? ''
    // A new request, so the address itself never travels further than this.
    return env.CAMPUSES.get(env.CAMPUSES.idFromName(name)).fetch(`https://campus/${name}?me=${encodeURIComponent(me)}&name=${readName(url.searchParams.get('name')) ?? ''}&from=${address}${url.searchParams.get('voice') === '1' ? '&voice=1' : ''}`, { headers: { Upgrade: 'websocket' } })
  },
}
export default worker

type Kept = Keepsake & { code: string }
/** What a campus writes down. An older version's notes are ignored. */
type Saved = { version: number; code: string; memory: Memory }

/** One campus. Sleeps whenever nobody is moving; the sockets stay open meanwhile. */
export class SsnCampus {
  private room: Room
  private code = ''
  private sockets = new Map<Person, WebSocket>()
  private reporting = false
  private saving = false

  constructor(readonly ctx: DurableObjectState, readonly env: Env) {
    const saved = ctx.storage.kv.get<Saved>('campus')
    this.room = this.open(saved?.code ?? '', saved?.version === VERSION ? saved.memory : undefined)
    for (const socket of ctx.getWebSockets()) {
      const kept = socket.deserializeAttachment() as Kept | null
      if (!kept || socket.readyState !== WebSocket.READY_STATE_OPEN) continue
      if (!this.code) this.room = this.open(kept.code)
      this.sockets.set(this.room.restore(this.seatFor(socket), kept), socket)
    }
    // After a crash nobody wrote down that everyone left, and without that this would be kept for ever.
    if (saved && !this.sockets.size && (saved.version !== VERSION || !saved.memory.emptyAt)) this.save()
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'))
  }

  private open(code: string, memory?: Memory) {
    this.code = code
    const room: Room = new Room({
      now: Date.now,
      later: ms => void setTimeout(() => room.flush(), ms),
      score: (person, board, value) => this.ctx.waitUntil(this.score(person, board, value)),
      keep: person => this.keep(person),
      remember: () => this.save(),
      ...(hasVoice(this.env) && { admit: person => this.ctx.waitUntil(this.admit(room, person)), tearUp: relayed => this.ctx.waitUntil(tearUp(this.env, relayed)) }),
    }, { perAddress: isParty(code) ? SEATS : PER_ADDRESS, unread: UNREAD, chat: readChatMode(this.env.SSN_CHAT, 'phrases'), party: isParty(code) }, memory)
    return room
  }

  async fetch(req: Request) {
    const url = new URL(req.url)
    if (!this.code) this.room = this.open(url.pathname.slice(1))
    const me = url.searchParams.get('me') ?? ''
    const key = /^[0-9a-f]{16}$/.test(me) ? me : crypto.randomUUID().replaceAll('-', '').slice(0, 16)
    const address = url.searchParams.get('from') ?? ''
    this.report()
    if (this.room.isFull(key, address)) return turnAway(CLOSE.full)
    const [client, server] = Object.values(new WebSocketPair())
    this.ctx.acceptWebSocket(server)
    const person = this.room.join(this.seatFor(server), key, address, readName(url.searchParams.get('name')), url.searchParams.get('voice') === '1')
    if (person) {
      this.sockets.set(person, server)
      this.keep(person)
    }
    this.tidy()
    this.ctx.waitUntil(this.keepSweeping())
    return new Response(null, { status: 101, webSocket: client })
  }

  webSocketMessage(socket: WebSocket, message: string | ArrayBuffer) {
    const slot = this.slotOf(socket)
    if (slot !== undefined) this.room.hear(slot, typeof message === 'string' ? null : new Uint8Array(message))
  }

  webSocketClose(socket: WebSocket) {
    const slot = this.slotOf(socket)
    if (slot === undefined) return
    this.room.leave(slot)
    this.tidy()
    this.report()
  }

  webSocketError(socket: WebSocket) {
    this.webSocketClose(socket)
  }

  /** Runs while anyone is here and for a minute after: clears out the silent and tells the lobby how full it is. */
  async alarm() {
    this.room.sweep()
    this.tidy()
    if (this.room.isForgotten()) this.ctx.storage.kv.delete('campus')
    else await this.ctx.storage.setAlarm(Date.now() + SWEEP_EVERY)
    if (this.room.people.size) await this.tellLobby()
    await this.readMeter()
  }

  private async admit(room: Room, person: Person) {
    try {
      if (!(await isAllowed(this.env.BOARD_READS, `voice ${person.address}`))) return room.admit(person, null, 'later')
      if (await isSpent(this.env)) return room.admit(person, null, 'spent')
      room.admit(person, await buyPass(this.env, Date.now()))
    } catch (error) {
      console.warn(`voice: ${error instanceof Error ? error.message : error}`)
      room.admit(person, null)
    }
  }

  /** Counts everybody whose mic is on now as if it had been since the last sweep. Over a month the ones just missed and the ones just caught even out. */
  private async readMeter() {
    const lines = this.room.lines()
    if (!lines.open) return
    try {
      if (await isSpent(this.env, carried(lines, SWEEP_EVERY / 1000))) this.room.endCall('spent')
    } catch {
      // Counted again at the next sweep. A few seconds that were never written down don't matter.
    }
  }

  private async keepSweeping() {
    if ((await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(Date.now() + SWEEP_EVERY)
  }

  private seatFor(socket: WebSocket): Seat {
    return {
      send: bytes => socket.send(bytes),
      close: code => socket.close(code),
      lastPing: () => this.ctx.getWebSocketAutoResponseTimestamp(socket)?.getTime() ?? 0,
    }
  }

  private keep(person: Person) {
    const { slot, key, address, ref, name, called, look, where, closed, listening, shown, placed, silencedUntil, joinedAt, spot, spotAt, state, quiet, pinged, speaks, voice, relayed, mic } = person
    this.sockets.get(person)?.serializeAttachment({
      slot, key, address, ref, name, called, look, where, closed, listening, shown, placed, silencedUntil, joinedAt, spot, spotAt, state, quiet, pinged, speaks, voice, relayed, mic, code: this.code,
    } satisfies Kept)
  }

  /** Undefined once someone has been removed, even if their socket is still closing. */
  private slotOf(socket: WebSocket) {
    const kept = socket.deserializeAttachment() as Kept | null
    const person = kept && this.room.people.get(kept.slot)
    return person && person.key === kept.key && person.joinedAt === kept.joinedAt ? kept.slot : undefined
  }

  private tidy() {
    for (const person of this.sockets.keys()) if (this.room.people.get(person.slot) !== person) this.sockets.delete(person)
  }

  /** Every few seconds at most. Losing the last of it to a crash costs a song or a chess move. */
  private save() {
    if (this.saving) return
    this.saving = true
    setTimeout(() => {
      this.saving = false
      const { code, room } = this
      if (!room.isForgotten()) this.ctx.storage.kv.put('campus', { version: VERSION, code, memory: room.memory() } satisfies Saved)
    }, SAVE_EVERY)
  }

  /** At most once a second, however many people come and go. */
  private report() {
    if (this.reporting || isParty(this.code)) return
    this.reporting = true
    setTimeout(() => {
      this.reporting = false
      this.ctx.waitUntil(this.tellLobby())
    }, 1000)
  }

  private async tellLobby() {
    if (isParty(this.code)) return
    try {
      await ask(lobbyOf(this.env), `https://lobby/report?code=${this.code}&people=${this.room.people.size}`, REPORT_PATIENCE)
    } catch {
      // The campus carries on without a lobby. It will hear at the next sweep.
    }
  }

  private async score(person: Person, board: Board, value: number) {
    try {
      // Not what they typed: the boards are public, last all day, and are nobody's to moderate.
      const { key, name, look } = person
      const { body } = await ask(boardsOf(this.env), `https://boards/${board}`, REPORT_PATIENCE, { method: 'POST', body: JSON.stringify({ key, name, look, value }) })
      const { place } = JSON.parse(body) as { place: number }
      if (place === 0) this.room.announce(person, board, value)
    } catch {
      // A lost score isn't worth disturbing anyone.
    }
  }
}

/** Only this worker's campuses and front door can reach the two objects below. */
export class SsnLobby {
  private lobby = new Lobby()
  private saving = false

  constructor(readonly ctx: DurableObjectState) {
    ctx.blockConcurrencyWhile(async () => {
      this.lobby = new Lobby(await ctx.storage.get<Listing[]>('listings'))
    })
  }

  async fetch(req: Request) {
    const url = new URL(req.url)
    const now = Date.now()
    if (url.pathname === '/report') {
      this.lobby.report(url.searchParams.get('code') ?? '', Number(url.searchParams.get('people')), now)
      this.save()
      return new Response(null, { status: 204 })
    }
    const campus = this.lobby.offer(now, readAvoid(url.searchParams.get('not')))
    this.save()
    return Response.json({ campus })
  }

  /** Counts are only hints, so writing them down every few seconds is plenty. */
  private save() {
    if (this.saving || !this.lobby.changed) return
    this.saving = true
    setTimeout(() => {
      this.saving = false
      this.ctx.waitUntil(this.ctx.storage.put('listings', this.lobby.listings().slice(0, 1500)))
    }, 3000)
  }
}

export class SsnBoards {
  private boards = new Boards(Date.now())

  constructor(readonly ctx: DurableObjectState) {
    ctx.blockConcurrencyWhile(async () => {
      this.boards = new Boards(Date.now(), await ctx.storage.get<BoardsState>('today'))
    })
  }

  async fetch(req: Request) {
    const board = new URL(req.url).pathname.slice(1)
    if (!isBoard(board)) return new Response(null, { status: 404 })
    if (req.method === 'GET') return Response.json(this.boards.top(board, Date.now()))
    const place = this.boards.submit(board, (await req.json()) as Score & { key: string }, Date.now())
    if (place >= 0) await this.ctx.storage.put('today', this.boards.save())
    return Response.json({ place })
  }
}
