/** Every message, as bytes. Shared by the browser and both servers. No DOM. */
import { AVATAR_CODES, packAvatar, unpackAvatar } from './avatar'
import type { Playing, Song } from './jukebox'
import { BOARDS, CALLED_BYTES, EDGES, EMOTES, NAMES, PLACES_TO_BE, RIDES, SHELF_SIZE, SHELVES, TOP_SPEED, type Board, type NoVoice } from './protocol'

export type State = {
  x: number
  z: number
  yaw: number
  speed: number
  /** How far off the ground, for jumps. */
  lift: number
  /** Index into RIDES. */
  ride: number
  /** Index into EMOTES plus one, or 0 for none. */
  emote: number
  /** Goes up by one, 0 to 15, each time an emote starts, so waving twice looks like waving twice. */
  again: number
}
export type Entry = { slot: number; state: State; /** Milliseconds between the server hearing this and sending it on. */ age: number }
/** Everything about someone that only changes now and then. */
export type Profile = {
  /** A packed avatar. */
  look: number
  /** Index into PLACES_TO_BE. */
  where: number
  /** Doesn't want people coming to them. */
  closed: boolean
  /** Can hear the jukebox, so has a say in skipping. */
  listening: boolean
}
/** `placed` is false for someone who is here but hasn't said where they stand. */
export type Arrival = Entry & Profile & {
  name: number
  /** What they typed for a name, or ''. */
  called: string
  placed: boolean
  /** The same for one visitor for as long as the campus lasts, whatever they are called, and different on every campus. */
  ref: number
}
export type Change = Profile & { slot: number }

export type SongAct = 'add' | 'vote' | 'remove' | 'skip'
export type GameAct = 'open' | 'join' | 'leave' | 'start'
export type GameView = {
  id: number
  kind: number
  seed: number
  startsAt: number
  endsAt: number
  done: boolean
  players: { who: number; called?: string; away: boolean; result: number | null }[]
}
export type JukeboxView = { playing: Playing | null; rest: { at: number; index: number }; queue: Song[]; skips: number; skipsNeeded: number }

/** The way into the call: the relay's addresses and passwords, whether to go by nothing but the relay, and until when they work, by the server's clock. */
export type Pass = { servers: { urls: string[]; username?: string; credential?: string }[]; relay: boolean; until: number }

/** `who` in any message is a Person.id: the index of their name plus one, so it is the same on every page and after a reconnection. */
export type FromClient =
  | { type: 'state'; state: State }
  | { type: 'score'; board: Board; value: number }
  | { type: 'probe'; stamp: number }
  | { type: 'seen'; ticks: number }
  | ({ type: 'profile' } & Profile)
  /** Would like to be called this: a made-up name, and over it what they typed, or ''. The answer is a `renamed`, whatever it is. */
  | { type: 'name'; name: number; called: string }
  | { type: 'say'; near: boolean; text: string }
  | { type: 'phrase'; near: boolean; index: number }
  | { type: 'report'; line: number }
  /** Reports someone for the name they typed. `ref` is as in Arrival. */
  | { type: 'accuse'; ref: number }
  | { type: 'nudge'; who: number; kind: number }
  | { type: 'song'; act: SongAct; track: number }
  | { type: 'game'; act: GameAct; value: number }
  | { type: 'play'; bytes: Uint8Array }
  | { type: 'result'; value: number }
  | { type: 'shelf'; key: number; bytes: Uint8Array }
  /** Into the call or out of it. Nobody is in it who hasn't asked. */
  | { type: 'voice'; on: boolean }
  /** Whether their mic is on, for the meter. Whoever never says is counted as talking. */
  | { type: 'mic'; on: boolean }
  /** For one other person in the call, by their `ref`. What it says is between the two pages. */
  | { type: 'signal'; ref: number; text: string }

export type FromServer =
  | { type: 'hello'; now: number; slot: number; name: number; /** Your own, as in Arrival. */ ref: number; look: number; online: number; /** Index into CHAT_MODES. */ chat: number; people: Arrival[] }
  | { type: 'tick'; now: number; online: number; left: number[]; arrived: Arrival[]; changed: Change[]; moved: Entry[] }
  | { type: 'line'; id: number; who: number; /** As in Arrival. */ ref: number; called: string; at: number; near: boolean; text: string | null; /** Index into CHAT_PHRASES when there is no text. */ phrase: number }
  | { type: 'nudged'; who: number; kind: number }
  | { type: 'jukebox'; jukebox: JukeboxView }
  | { type: 'games'; games: GameView[] }
  | { type: 'played'; who: number; bytes: Uint8Array }
  | { type: 'silenced'; /** Milliseconds until they may type again, to the nearest second. */ left: number }
  | { type: 'renamed'; slot: number; name: number; called: string }
  | { type: 'shelf'; key: number; who: number; bytes: Uint8Array }
  | { type: 'clock'; now: number; stamp: number }
  | { type: 'best'; slot: number; name: number; called: string; board: Board; value: number }
  | { type: 'bye'; code: number }
  /** Everyone in the call, by `ref`. A server that has no voice never sends one. */
  | { type: 'voices'; refs: number[] }
  | { type: 'pass'; pass: Pass | null; /** When there is no pass. */ no: NoVoice }
  | { type: 'signal'; ref: number; text: string }

const STATE = 1
const SCORE = 2
const PROBE = 3
const SEEN = 4
const PROFILE = 5
const SAY = 6
const PHRASE = 7
const REPORT = 8
const NUDGE = 9
const SONG = 10
const GAME = 11
const PLAY = 12
const RESULT = 13
const SHELF = 14
const NAME = 15
const ACCUSE = 16
const VOICE = 17
export const SIGNAL = 18
export const HELLO = 1
const TICK = 2
const CLOCK = 3
const BEST = 4
const BYE = 5
const LINE = 6
const NUDGED = 7
const JUKEBOX = 8
const GAMES = 9
const PLAYED = 10
const SILENCED = 11
const SHELVED = 12
const RENAMED = 13
const VOICES = 14
const PASS = 15
const SIGNALLED = 16
const SONG_ACTS: readonly SongAct[] = ['add', 'vote', 'remove', 'skip']
const GAME_ACTS: readonly GameAct[] = ['open', 'join', 'leave', 'start']
/** Bytes one player may pass to the others at a time. */
export const PLAY_SIZE = 16

const STATE_SIZE = 8
const ENTRY_SIZE = 2 + STATE_SIZE
const PROFILE_SIZE = 8
const CHANGE_SIZE = 1 + PROFILE_SIZE
const ARRIVAL_SIZE = 2 + PROFILE_SIZE + ENTRY_SIZE + 4
const FINE = 32
const TURN = Math.PI * 2

export const stillState = (): State => ({ x: 0, z: 0, yaw: 0, speed: 0, lift: 0, ride: 0, emote: 0, again: 0 })

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))
const viewOf = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)

function writeState(view: DataView, at: number, state: State) {
  view.setInt16(at, Math.round(clamp(state.x, EDGES.west, EDGES.east) * FINE))
  view.setInt16(at + 2, Math.round(clamp(state.z, EDGES.north, EDGES.south) * FINE))
  view.setUint8(at + 4, Math.round((state.yaw / TURN) * 256) & 255)
  view.setUint8(at + 5, Math.round(clamp(state.speed, 0, 25) * 10))
  view.setUint8(at + 6, state.ride | (Math.round(clamp(state.lift, 0, 1.96) * FINE) << 2))
  view.setUint8(at + 7, state.emote | (state.again << 4))
}

function readState(view: DataView, at: number): State | null {
  const ride = view.getUint8(at + 6) & 3
  const emote = view.getUint8(at + 7) & 15
  if (ride >= RIDES.length || emote > EMOTES.length) return null
  return {
    x: clamp(view.getInt16(at) / FINE, EDGES.west, EDGES.east),
    z: clamp(view.getInt16(at + 2) / FINE, EDGES.north, EDGES.south),
    yaw: (view.getUint8(at + 4) / 256) * TURN,
    speed: Math.min(TOP_SPEED[ride], view.getUint8(at + 5) / 10),
    lift: (view.getUint8(at + 6) >> 2) / FINE,
    ride,
    emote,
    again: view.getUint8(at + 7) >> 4,
  }
}

/** Seven bytes, which is more than enough for an avatar and exact up to 2^53. */
function writeLook(view: DataView, at: number, look: number) {
  view.setUint32(at, Math.floor(look / 2 ** 24))
  view.setUint8(at + 4, (look / 2 ** 16) & 255)
  view.setUint16(at + 5, look % 2 ** 16)
}

/** Null for a number that no avatar has. */
function readLook(view: DataView, at: number) {
  const look = view.getUint32(at) * 2 ** 24 + view.getUint8(at + 4) * 2 ** 16 + view.getUint16(at + 5)
  return look < AVATAR_CODES && packAvatar(unpackAvatar(look)) === look ? look : null
}

function writeProfile(view: DataView, at: number, { look, where, closed, listening }: Profile) {
  writeLook(view, at, look)
  view.setUint8(at + 7, where | (closed ? 16 : 0) | (listening ? 32 : 0))
}

function readProfile(view: DataView, at: number): Profile | null {
  const look = readLook(view, at)
  const flags = view.getUint8(at + 7)
  const where = flags & 15
  if (look === null || where >= PLACES_TO_BE.length || flags > 63) return null
  return { look, where, closed: (flags & 16) > 0, listening: (flags & 32) > 0 }
}

export function encodeProfile(profile: Profile) {
  const bytes = new Uint8Array(1 + PROFILE_SIZE)
  bytes[0] = PROFILE
  writeProfile(viewOf(bytes), 1, profile)
  return bytes
}

const encoder = new TextEncoder()
const join = (...parts: Uint8Array[]) => {
  const bytes = new Uint8Array(parts.reduce((size, part) => size + part.length, 0))
  let at = 0
  for (const part of parts) {
    bytes.set(part, at)
    at += part.length
  }
  return bytes
}
/** Typed names one after another, each behind its length. They follow whatever records they belong to, in the same order. */
const packNames = (names: string[]) => join(...names.flatMap(name => {
  const body = encoder.encode(name)
  return [new Uint8Array([body.length]), body]
}))
/** Throws when there is less there than it says. */
function unpackNames(buffer: ArrayBufferLike, at: number, count: number) {
  const names: string[] = []
  const decoder = new TextDecoder()
  for (let i = 0; i < count; i++) {
    const [size] = new Uint8Array(buffer, at, 1)
    names.push(decoder.decode(new Uint8Array(buffer, at + 1, size)))
    at += 1 + size
  }
  return { names, at }
}

export const encodeName = (name: number, called = '') => join(new Uint8Array([NAME, name >> 8, name & 255]), encoder.encode(called))
export function encodeSay(near: boolean, text: string) {
  const body = encoder.encode(text)
  const bytes = new Uint8Array(2 + body.length)
  bytes.set([SAY, Number(near)])
  bytes.set(body, 2)
  return bytes
}

export const encodePhrase = (near: boolean, index: number) => new Uint8Array([PHRASE, Number(near), index])

export function encodeReport(line: number) {
  const bytes = new Uint8Array(5)
  bytes[0] = REPORT
  viewOf(bytes).setUint32(1, line)
  return bytes
}

export function encodeAccuse(ref: number) {
  const bytes = new Uint8Array(5)
  bytes[0] = ACCUSE
  viewOf(bytes).setUint32(1, ref)
  return bytes
}

export const encodeVoice = (on: boolean) => new Uint8Array([VOICE, Number(on)])
export const encodeMic = (on: boolean) => new Uint8Array([VOICE, 2 + Number(on)])

const signal = (type: number, ref: number, text: string) => {
  const head = new Uint8Array(5)
  head[0] = type
  viewOf(head).setUint32(1, ref)
  return join(head, encoder.encode(text))
}
export const encodeSignal = (ref: number, text: string) => signal(SIGNAL, ref, text)
export const encodeSignalled = (ref: number, text: string) => signal(SIGNALLED, ref, text)

export function encodeVoices(refs: number[]) {
  const bytes = new Uint8Array(1 + refs.length * 4)
  bytes[0] = VOICES
  refs.forEach((ref, i) => viewOf(bytes).setUint32(1 + i * 4, ref))
  return bytes
}
export const encodePass = (pass: Pass | null, no: NoVoice = 'down') => join(new Uint8Array([PASS]), encoder.encode(JSON.stringify(pass ? { pass } : { no })))

export const encodeNudge = (who: number, kind: number) => new Uint8Array([NUDGE, who >> 8, who & 255, kind])

export function encodeSong(act: SongAct, track: number) {
  const bytes = new Uint8Array(10)
  bytes.set([SONG, SONG_ACTS.indexOf(act)])
  viewOf(bytes).setFloat64(2, track)
  return bytes
}

/** `value` is the kind of game to open, or the id of the one to join. */
export const encodeGame = (act: GameAct, value = 0) => new Uint8Array([GAME, GAME_ACTS.indexOf(act), value >> 8, value & 255])

export function encodePlay(play: Uint8Array) {
  const bytes = new Uint8Array(1 + play.length)
  bytes[0] = PLAY
  bytes.set(play, 1)
  return bytes
}

export function encodeResult(value: number) {
  const bytes = new Uint8Array(5)
  bytes[0] = RESULT
  viewOf(bytes).setUint32(1, value)
  return bytes
}

export function encodeShelf(key: number, note: Uint8Array) {
  const bytes = new Uint8Array(2 + note.length)
  bytes.set([SHELF, key])
  bytes.set(note, 2)
  return bytes
}

export function encodeState(state: State) {
  const bytes = new Uint8Array(1 + STATE_SIZE)
  bytes[0] = STATE
  writeState(viewOf(bytes), 1, state)
  return bytes
}

export function encodeScore(board: Board, value: number) {
  const bytes = new Uint8Array(6)
  const view = viewOf(bytes)
  view.setUint8(0, SCORE)
  view.setUint8(1, BOARDS.indexOf(board))
  view.setUint32(2, value)
  return bytes
}

/** `stamp` comes back untouched in the reply, so the client can tell how long the round trip took. */
export function encodeProbe(stamp: number) {
  const bytes = new Uint8Array(5)
  const view = viewOf(bytes)
  view.setUint8(0, PROBE)
  view.setUint32(1, stamp >>> 0)
  return bytes
}

/** How many messages this visitor has read since the hello, so the server can tell who isn't keeping up. Wraps at 65,536. */
export function encodeSeen(ticks: number) {
  const bytes = new Uint8Array(3)
  const view = viewOf(bytes)
  view.setUint8(0, SEEN)
  view.setUint16(1, ticks & 0xffff)
  return bytes
}

/** Null for anything that isn't exactly one well-formed message. */
export function readClient(bytes: Uint8Array): FromClient | null {
  const view = viewOf(bytes)
  if (bytes.length === 1 + STATE_SIZE && bytes[0] === STATE) {
    const state = readState(view, 1)
    return state && { type: 'state', state }
  }
  if (bytes.length === 6 && bytes[0] === SCORE) {
    const board = BOARDS[bytes[1]]
    return board ? { type: 'score', board, value: view.getUint32(2) } : null
  }
  if (bytes.length === 5 && bytes[0] === PROBE) return { type: 'probe', stamp: view.getUint32(1) }
  if (bytes.length === 3 && bytes[0] === SEEN) return { type: 'seen', ticks: view.getUint16(1) }
  return readSocial(bytes, view)
}

const strict = new TextDecoder('utf-8', { fatal: true, ignoreBOM: false })
const readText = (bytes: Uint8Array) => {
  try {
    return strict.decode(bytes)
  } catch {
    return null
  }
}

function readSocial(bytes: Uint8Array, view: DataView): FromClient | null {
  const size = bytes.length
  switch (bytes[0]) {
    case PROFILE: {
      const profile = size === 1 + PROFILE_SIZE ? readProfile(view, 1) : null
      return profile && { type: 'profile', ...profile }
    }
    case NAME: {
      if (size < 3 || size > 3 + CALLED_BYTES || view.getUint16(1) >= NAMES) return null
      const called = readText(bytes.subarray(3))
      return called === null ? null : { type: 'name', name: view.getUint16(1), called }
    }
    case SAY: {
      const text = size < 3 || bytes[1] > 1 ? null : readText(bytes.subarray(2))
      return text === null ? null : { type: 'say', near: bytes[1] === 1, text }
    }
    case PHRASE:
      return size === 3 && bytes[1] < 2 ? { type: 'phrase', near: bytes[1] === 1, index: bytes[2] } : null
    case REPORT:
      return size === 5 ? { type: 'report', line: view.getUint32(1) } : null
    case ACCUSE:
      return size === 5 ? { type: 'accuse', ref: view.getUint32(1) } : null
    case VOICE:
      return size === 2 && bytes[1] < 4 ? { type: bytes[1] < 2 ? 'voice' : 'mic', on: bytes[1] % 2 === 1 } : null
    case SIGNAL: {
      const text = size > 5 ? readText(bytes.subarray(5)) : null
      return text === null ? null : { type: 'signal', ref: view.getUint32(1), text }
    }
    case NUDGE:
      return size === 4 ? { type: 'nudge', who: view.getUint16(1), kind: bytes[3] } : null
    case SONG: {
      const act = SONG_ACTS[bytes[1]]
      return size === 10 && act ? { type: 'song', act, track: view.getFloat64(2) } : null
    }
    case GAME: {
      const act = GAME_ACTS[bytes[1]]
      return size === 4 && act ? { type: 'game', act, value: view.getUint16(2) } : null
    }
    case PLAY:
      return size > 1 && size <= 1 + PLAY_SIZE ? { type: 'play', bytes: bytes.slice(1) } : null
    case RESULT:
      return size === 5 ? { type: 'result', value: view.getUint32(1) } : null
    case SHELF:
      return size >= 2 && size <= 2 + SHELF_SIZE && bytes[1] < SHELVES ? { type: 'shelf', key: bytes[1], bytes: bytes.slice(2) } : null
  }
  return null
}

function writeEntry(view: DataView, at: number, { slot, state, age }: Entry) {
  view.setUint8(at, slot)
  view.setUint8(at + 1, Math.round(clamp(age, 0, 508) / 2))
  writeState(view, at + 2, state)
}

/** An age no real update has. */
const NOT_PLACED = 255

function writeArrival(view: DataView, at: number, arrival: Arrival) {
  view.setUint16(at, arrival.name)
  writeProfile(view, at + 2, arrival)
  writeEntry(view, at + 2 + PROFILE_SIZE, arrival)
  if (!arrival.placed) view.setUint8(at + 3 + PROFILE_SIZE, NOT_PLACED)
  view.setUint32(at + 2 + PROFILE_SIZE + ENTRY_SIZE, arrival.ref)
}

const HELLO_SIZE = 26
export function encodeHello(hello: Omit<Extract<FromServer, { type: 'hello' }>, 'type'>) {
  const bytes = new Uint8Array(HELLO_SIZE + hello.people.length * ARRIVAL_SIZE)
  const view = viewOf(bytes)
  view.setUint8(0, HELLO)
  view.setFloat64(1, hello.now)
  view.setUint8(9, hello.slot)
  view.setUint16(10, hello.name)
  writeLook(view, 12, hello.look)
  view.setUint8(19, hello.online)
  view.setUint8(20, hello.chat)
  view.setUint8(21, hello.people.length)
  view.setUint32(22, hello.ref)
  hello.people.forEach((person, i) => writeArrival(view, HELLO_SIZE + i * ARRIVAL_SIZE, person))
  return join(bytes, packNames(hello.people.map(({ called }) => called)))
}

const TICK_SIZE = 13
export function encodeTick(tick: Omit<Extract<FromServer, { type: 'tick' }>, 'type'>) {
  const { left, arrived, changed, moved } = tick
  const names = packNames(arrived.map(({ called }) => called))
  const bytes = new Uint8Array(TICK_SIZE + left.length + arrived.length * ARRIVAL_SIZE + names.length + changed.length * CHANGE_SIZE + moved.length * ENTRY_SIZE)
  const view = viewOf(bytes)
  view.setUint8(0, TICK)
  view.setFloat64(1, tick.now)
  view.setUint8(9, tick.online)
  view.setUint8(10, left.length)
  view.setUint8(11, arrived.length)
  view.setUint8(12, changed.length)
  let at = TICK_SIZE
  for (const slot of left) view.setUint8(at++, slot)
  for (const person of arrived) {
    writeArrival(view, at, person)
    at += ARRIVAL_SIZE
  }
  bytes.set(names, at)
  at += names.length
  for (const change of changed) {
    view.setUint8(at, change.slot)
    writeProfile(view, at + 1, change)
    at += CHANGE_SIZE
  }
  for (const entry of moved) {
    writeEntry(view, at, entry)
    at += ENTRY_SIZE
  }
  return bytes
}

const LINE_SIZE = 20
export function encodeLine({ id, who, ref, called, at, near, text, phrase }: Omit<Extract<FromServer, { type: 'line' }>, 'type'>) {
  const body = text === null ? new Uint8Array([phrase]) : encoder.encode(text)
  const bytes = new Uint8Array(LINE_SIZE)
  const view = viewOf(bytes)
  view.setUint8(0, LINE)
  view.setUint32(1, id)
  view.setUint16(5, who)
  view.setFloat64(7, at)
  view.setUint8(15, Number(near) | (text === null ? 2 : 0))
  view.setUint32(16, ref)
  return join(bytes, packNames([called]), body)
}

export const encodeNudged = (who: number, kind: number) => new Uint8Array([NUDGED, who >> 8, who & 255, kind])
export function encodeSilenced(left: number) {
  const seconds = Math.min(0xffff, Math.max(0, Math.ceil(left / 1000)))
  return new Uint8Array([SILENCED, seconds >> 8, seconds & 255])
}
export const encodeRenamed = (slot: number, name: number, called: string) => join(new Uint8Array([RENAMED, slot, name >> 8, name & 255]), packNames([called]))

export function encodePlayed(who: number, play: Uint8Array) {
  const bytes = new Uint8Array(3 + play.length)
  bytes.set([PLAYED, who >> 8, who & 255])
  bytes.set(play, 3)
  return bytes
}

/** `who` is 0 for what was there before you came, and REFUSED for what is there after all. */
export function encodeShelved(key: number, who: number, note: Uint8Array) {
  const bytes = new Uint8Array(4 + note.length)
  bytes.set([SHELVED, key, who >> 8, who & 255])
  bytes.set(note, 4)
  return bytes
}

const SONGS_AT = 43
const SONG_SIZE = 15
export function encodeJukebox({ playing, rest, queue, skips, skipsNeeded }: JukeboxView) {
  const bytes = new Uint8Array(SONGS_AT + queue.length * SONG_SIZE)
  const view = viewOf(bytes)
  view.setUint8(0, JUKEBOX)
  view.setFloat64(1, playing?.track ?? 0)
  view.setUint16(9, playing?.by ?? 0)
  view.setFloat64(11, playing?.startedAt ?? 0)
  view.setFloat64(19, rest.at)
  view.setFloat64(27, rest.index)
  view.setUint8(35, skips)
  view.setUint8(36, skipsNeeded)
  view.setUint16(37, queue.length)
  view.setUint32(39, playing?.ref ?? 0)
  queue.forEach(({ track, by, ref, votes }, i) => {
    const at = SONGS_AT + i * SONG_SIZE
    view.setFloat64(at, track)
    view.setUint16(at + 8, by)
    view.setUint8(at + 10, votes)
    view.setUint32(at + 11, ref ?? 0)
  })
  return join(bytes, packNames([playing, ...queue].map(song => song?.called ?? '')))
}

const GAME_SIZE = 25
const PLAYER_SIZE = 7
export function encodeGames(games: GameView[]) {
  const bytes = new Uint8Array(2 + games.reduce((size, game) => size + GAME_SIZE + game.players.length * PLAYER_SIZE, 0))
  const view = viewOf(bytes)
  view.setUint8(0, GAMES)
  view.setUint8(1, games.length)
  let at = 2
  for (const { id, kind, seed, startsAt, endsAt, done, players } of games) {
    view.setUint16(at, id)
    view.setUint8(at + 2, kind)
    view.setUint32(at + 3, seed)
    view.setFloat64(at + 7, startsAt)
    view.setFloat64(at + 15, endsAt)
    view.setUint8(at + 23, Number(done))
    view.setUint8(at + 24, players.length)
    at += GAME_SIZE
    for (const { who, away, result } of players) {
      view.setUint16(at, who)
      view.setUint8(at + 2, Number(away) | (result === null ? 0 : 2))
      view.setUint32(at + 3, result ?? 0)
      at += PLAYER_SIZE
    }
  }
  return join(bytes, packNames(games.flatMap(({ players }) => players.map(({ called }) => called ?? ''))))
}

/** Left out when there is none. */
const named = (called: string | undefined) => (called ? { called } : {})
const signed = (ref: number) => (ref ? { ref } : {})

function readGames(view: DataView): GameView[] {
  const games: GameView[] = []
  let at = 2
  for (let i = view.getUint8(1); i > 0; i--) {
    const game: GameView = {
      id: view.getUint16(at), kind: view.getUint8(at + 2), seed: view.getUint32(at + 3), startsAt: view.getFloat64(at + 7), endsAt: view.getFloat64(at + 15),
      done: view.getUint8(at + 23) === 1, players: [],
    }
    const count = view.getUint8(at + 24)
    at += GAME_SIZE
    for (let j = 0; j < count; j++, at += PLAYER_SIZE) {
      const flags = view.getUint8(at + 2)
      game.players.push({ who: view.getUint16(at), away: (flags & 1) > 0, result: flags & 2 ? view.getUint32(at + 3) : null })
    }
    games.push(game)
  }
  const players = games.flatMap(game => game.players)
  unpackNames(view.buffer, at, players.length).names.forEach((called, i) => Object.assign(players[i], named(called)))
  return games
}

function readJukebox(view: DataView): JukeboxView {
  const track = view.getFloat64(1)
  const size = view.getUint16(37)
  const { names: [first, ...names] } = unpackNames(view.buffer, SONGS_AT + size * SONG_SIZE, 1 + size)
  return {
    playing: track ? { track, by: view.getUint16(9), ...signed(view.getUint32(39)), ...named(first), startedAt: view.getFloat64(11) } : null,
    rest: { at: view.getFloat64(19), index: view.getFloat64(27) },
    skips: view.getUint8(35),
    skipsNeeded: view.getUint8(36),
    queue: Array.from({ length: size }, (_, i) => SONGS_AT + i * SONG_SIZE).map((at, i) => ({
      track: view.getFloat64(at), by: view.getUint16(at + 8), ...signed(view.getUint32(at + 11)), ...named(names[i]), votes: view.getUint8(at + 10),
    })),
  }
}

export function encodeClock(now: number, stamp: number) {
  const bytes = new Uint8Array(13)
  const view = viewOf(bytes)
  view.setUint8(0, CLOCK)
  view.setFloat64(1, now)
  view.setUint32(9, stamp)
  return bytes
}

export function encodeBest(slot: number, name: number, called: string, board: Board, value: number) {
  const bytes = new Uint8Array(9)
  const view = viewOf(bytes)
  view.setUint8(0, BEST)
  view.setUint8(1, slot)
  view.setUint16(2, name)
  view.setUint8(4, BOARDS.indexOf(board))
  view.setUint32(5, value)
  return join(bytes, packNames([called]))
}

/** Why the connection is about to close. A close code can take seconds to reach the page; this doesn't. */
export function encodeBye(code: number) {
  const bytes = new Uint8Array(3)
  const view = viewOf(bytes)
  view.setUint8(0, BYE)
  view.setUint16(1, code)
  return bytes
}

export function readServer(buffer: ArrayBuffer): FromServer | null {
  const view = new DataView(buffer)
  const entry = (at: number): Entry | null => {
    const state = readState(view, at + 2)
    return state && { slot: view.getUint8(at), age: view.getUint8(at + 1) * 2, state }
  }
  const arrivals = (at: number, count: number) => {
    const people: Arrival[] = []
    const { names, at: end } = unpackNames(buffer, at + count * ARRIVAL_SIZE, count)
    for (let i = 0; i < count; i++, at += ARRIVAL_SIZE) {
      const found = entry(at + 2 + PROFILE_SIZE)
      const profile = readProfile(view, at + 2)
      if (found && profile) people.push({ ...found, ...profile, name: view.getUint16(at), called: names[i], placed: found.age !== NOT_PLACED * 2, ref: view.getUint32(at + 2 + PROFILE_SIZE + ENTRY_SIZE) })
    }
    return { people, end }
  }
  try {
    switch (view.getUint8(0)) {
      case HELLO:
        return {
          type: 'hello', now: view.getFloat64(1), slot: view.getUint8(9), name: view.getUint16(10), ref: view.getUint32(22), look: readLook(view, 12) ?? 0,
          online: view.getUint8(19), chat: view.getUint8(20), people: arrivals(HELLO_SIZE, view.getUint8(21)).people,
        }
      case TICK: {
        const [gone, came, changes] = [view.getUint8(10), view.getUint8(11), view.getUint8(12)]
        const left = Array.from(new Uint8Array(buffer, TICK_SIZE, gone))
        const { people: arrived, end } = arrivals(TICK_SIZE + gone, came)
        let at = end
        const changed: Change[] = []
        for (let i = 0; i < changes; i++, at += CHANGE_SIZE) {
          const profile = readProfile(view, at + 1)
          if (profile) changed.push({ slot: view.getUint8(at), ...profile })
        }
        const moved: Entry[] = []
        for (; at < view.byteLength; at += ENTRY_SIZE) {
          const found = entry(at)
          if (found) moved.push(found)
        }
        return { type: 'tick', now: view.getFloat64(1), online: view.getUint8(9), left, arrived, changed, moved }
      }
      case LINE: {
        const flags = view.getUint8(15)
        const { names: [called], at } = unpackNames(buffer, LINE_SIZE, 1)
        const body = new Uint8Array(buffer, at)
        return {
          type: 'line', id: view.getUint32(1), who: view.getUint16(5), ref: view.getUint32(16), called, at: view.getFloat64(7), near: (flags & 1) > 0,
          text: flags & 2 ? null : new TextDecoder().decode(body), phrase: flags & 2 ? view.getUint8(at) : 0,
        }
      }
      case NUDGED:
        return { type: 'nudged', who: view.getUint16(1), kind: view.getUint8(3) }
      case JUKEBOX:
        return { type: 'jukebox', jukebox: readJukebox(view) }
      case GAMES:
        return { type: 'games', games: readGames(view) }
      case PLAYED:
        return { type: 'played', who: view.getUint16(1), bytes: new Uint8Array(buffer.slice(3)) }
      case SILENCED:
        return { type: 'silenced', left: view.getUint16(1) * 1000 }
      case RENAMED:
        return { type: 'renamed', slot: view.getUint8(1), name: view.getUint16(2), called: unpackNames(buffer, 4, 1).names[0] }
      case SHELVED:
        return { type: 'shelf', key: view.getUint8(1), who: view.getUint16(2), bytes: new Uint8Array(buffer.slice(4)) }
      case VOICES:
        return { type: 'voices', refs: Array.from({ length: Math.floor((view.byteLength - 1) / 4) }, (_, i) => view.getUint32(1 + i * 4)) }
      case PASS: {
        const { pass = null, no = 'down' } = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 1))) as { pass?: Pass; no?: NoVoice }
        return { type: 'pass', pass, no }
      }
      case SIGNALLED:
        return { type: 'signal', ref: view.getUint32(1), text: new TextDecoder().decode(new Uint8Array(buffer, 5)) }
      case BYE:
        return { type: 'bye', code: view.getUint16(1) }
      case CLOCK:
        return { type: 'clock', now: view.getFloat64(1), stamp: view.getUint32(9) }
      case BEST: {
        const board = BOARDS[view.getUint8(4)]
        return board ? { type: 'best', slot: view.getUint8(1), name: view.getUint16(2), called: unpackNames(buffer, 9, 1).names[0], board, value: view.getUint32(5) } : null
      }
    }
  } catch {
    // Cut short in transit, or from a newer server.
  }
  return null
}
