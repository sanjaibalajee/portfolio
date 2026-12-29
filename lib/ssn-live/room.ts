/** One campus: who is on it and what they are doing. Knows nothing about sockets, timers or storage. */
import { packAvatar, randomAvatar } from './avatar'
import { blankChat, Chat, SILENCE_FOR, type ChatState } from './chat'
import { Games, type Session } from './games'
import { blankJukebox, Jukebox, type JukeboxState } from './jukebox'
import { take, type Allowance } from './limits'
import { isWelcome, Pace, tidy } from './manners'
import { likeness, readCalled, tellApart } from './names'
import {
  believable, CHAT_MODES, CLOSE, COMMON_ROOM, COMMON_SHELVES, EARSHOT, LARGEST, MY_ROOM, nameOf, NAMES, NUDGES, CHAT_PHRASES, QUIET_SWEEPS, REFUSED, SEATS, SETTLE, SIGNAL_LARGEST, TABLES, TAKEN, TICK_EVERY, TOP_SPEED, UNDONE, UNREAD, VOICE_SEATS,
  type Board, type ChatMode, type NoVoice,
} from './protocol'
import { mayPlay, same, spotAt } from './tables'
import { apart, inReach } from './voice-range'
import {
  encodeBest, encodeBye, encodeClock, encodeGames, encodeHello, encodeJukebox, encodeLine, encodeNudged, encodePass, encodePlayed, encodeRenamed, encodeShelved, encodeSignalled, encodeSilenced, encodeTick, encodeVoices,
  readClient, SIGNAL, stillState, type Arrival, type Change, type Entry, type FromClient, type Pass, type Profile, type State,
} from './wire'

export type Seat = {
  send: (bytes: Uint8Array) => void
  close: (code: number) => void
  /** When the host last answered a ping from here without telling the room. */
  lastPing?: () => number
}

/** Enough to carry on after the room has been put to sleep and woken again. */
export type Keepsake = Profile & {
  slot: number
  key: string
  address: string
  /** What the others know them by when their name changes. Says nothing about the key. */
  ref: number
  name: number
  /** What they typed for a name and may be called, or ''. Gone with them, but for the songs and games they leave behind. */
  called: string
  shown: boolean
  /** Has said where they stand in the place they are in. Never true in their own room. */
  placed: boolean
  /** Until when they can only use ready-made lines, or 0. */
  silencedUntil: number
  joinedAt: number
  /** The place at one of the common room's tables they are at, or 0, and since when. */
  spot: number
  spotAt: number
  state: State
  /** Sweeps in a row without a word, and the ping time seen at the last one. Counted, not timed, so a clock that jumps can't empty the campus. */
  quiet: number
  pinged: number
  /** Their page knows what voice is. An older one would leave its messages out of what it says it has read, and in the end be dropped for not listening. */
  speaks: boolean
  /** In the call, and who the relay knows them as, or ''. */
  voice: boolean
  relayed: string
  /** Their mic is on, or they haven't said. */
  mic: boolean
}

export type Person = Keepsake & {
  seat: Seat
  stateAt: number
  /** Said anything since the last sweep. */
  heard: boolean
  /** Messages sent since the hello, and how many are known to be read. */
  sent: number
  read: number
  /** False just after waking, until we hear how many they had already read. */
  counted: boolean
  arriving: boolean
  moved: boolean
  changed: boolean
  /** The latest avatar they asked for, while they are changing too often for anyone's eyes. */
  wanted: number | null
  /** Somewhere they say they have jumped to, held back because they have been jumping about too much. */
  held: State | null
  messages: Allowance
  mistakes: Allowance
  jumps: Allowance
  scores: Allowance
  looks: Allowance
  nudges: Allowance
  songs: Allowance
  reports: Allowance
  games: Allowance
  plays: Allowance
  notes: Allowance
  moves: Allowance
  names: Allowance
  calls: Allowance
  signals: Allowance
  /** Has asked to be in the call, and the host is seeing about it. */
  calling: boolean
  pace: Pace
}

/** What the campus itself remembers. No words, and no addresses but the hashes of those silenced, for as long as that lasts. */
export type Memory = {
  chat: ChatState
  jukebox: JukeboxState
  games: Session[]
  shelf: Record<number, Uint8Array>
  wary: Wary[]
  /** Mixed into every `ref`, so that nobody can be followed from one campus to the next. */
  salt: number
  /** When the last person left, or 0. */
  emptyAt: number
}
type Wary = { address: string; until: number }
const newSalt = () => Math.floor(Math.random() * 2 ** 32)
export const blankMemory = (): Memory => ({ chat: blankChat(), jukebox: blankJukebox(), games: [], shelf: {}, wary: [], salt: newSalt(), emptyAt: 0 })

export type RoomLimits = { perAddress: number; unread: number; chat: ChatMode; /** Friends don't get quietened by address. */ party: boolean; /** Keys of pretend visitors, who don't count as being here. Only the local server has any. */ pretend: ReadonlySet<string> }
const USUAL: RoomLimits = { perAddress: SEATS, unread: UNREAD, chat: 'on', party: false, pretend: new Set() }

export type RoomHost = {
  now: () => number
  /** Call `flush` once, this many milliseconds from now. */
  later: (ms: number) => void
  /** A believable score from someone here. Call `announce` if it turns out to be the best today. */
  score: (person: Person, board: Board, value: number) => void
  /** Remember this in case the room is put to sleep. */
  keep: (person: Person) => void
  /** Something in `memory()` changed and should be saved within a few seconds. */
  remember: () => void
  /** Get them a way into the call, then call `admit`. Without this there is no voice here. */
  admit?: (person: Person) => void
  /** Whoever the relay knew by this is done with it. */
  tearUp?: (relayed: string) => void
}

/** Generous next to what a real client sends (6 a second walking, up to 18 in a game), so a burst after a stall is fine. */
const MESSAGES = { rate: 24, burst: 60 }
const MISTAKES = { rate: 0.5, burst: 30 }
/** Being moved to another part of campus is allowed, just not constantly. */
const JUMPS = { rate: 0.4, burst: 4 }
const SCORES = { rate: 0.15, burst: 3 }
const LOOKS = { rate: 0.7, burst: 6 }
const NUDGE = { rate: 0.4, burst: 5 }
const SONGS = { rate: 0.5, burst: 8 }
const REPORTS = { rate: 0.1, burst: 5 }
const GAME = { rate: 1, burst: 8 }
const PLAYS = { rate: 5, burst: 10 }
const RENAMES = { rate: 0.05, burst: 3 }
const NOTES = { rate: 6, burst: 12 }
/** Moves at the tables, apart from the notes so that the light switch can't cost anybody theirs. */
const MOVES = { rate: 6, burst: 12 }
/** How long an empty campus remembers its songs, games and boards, so that reloading the page alone doesn't clear them. */
const FORGET_AFTER = 60_000
/** Reports from this many addresses take someone's free text away, each from someone who has been here this long. */
const REPORTS_NEEDED = 3
const REPORTER_HERE_FOR = 60_000
const EMPTY = new Uint8Array()
const CALLS = { rate: 0.05, burst: 4 }
/** Enough to ring a full call at once. */
const SIGNALS = { rate: 3, burst: 36 }
const fits = (data: Uint8Array) => data.length <= (data[0] === SIGNAL ? SIGNAL_LARGEST : LARGEST)

/** A well-mixed number from a visitor's key, so the server decides what each key is called. */
function mix(key: string, seed: number) {
  let hash = seed
  for (let i = 0; i < key.length; i++) hash = Math.imul(hash ^ key.charCodeAt(i), 0x01000193)
  hash = Math.imul(hash ^ (hash >>> 15), 0x85ebca6b)
  return (hash ^ (hash >>> 13)) >>> 0
}

/** What someone wears until they say otherwise: the same every time for the same key. */
function firstLook(key: string) {
  let turn = 0
  return packAvatar(randomAvatar(() => mix(key, 77 + turn++) / 2 ** 32))
}

export class Room {
  readonly people = new Map<number, Person>()
  private left: number[] = []
  private nextSlot = 0
  private flushedAt = 0
  private waiting = false
  private headcount = 0
  private limits: RoomLimits
  private chat: Chat
  private jukebox: Jukebox
  private games: Games
  private shelf: Record<number, Uint8Array>
  /** What was on each table before what is there now. */
  private earlier: Record<number, Uint8Array | undefined> = {}
  private emptyAt: number
  private songsChanged = false
  private gamesChanged = false
  /** Addresses of those silenced, so that a new tab doesn't get round it. */
  private wary: Wary[]
  private salt: number

  constructor(private host: RoomHost, limits: Partial<RoomLimits> = {}, memory = blankMemory()) {
    this.limits = { ...USUAL, ...limits }
    this.chat = new Chat(memory.chat)
    this.jukebox = new Jukebox(memory.jukebox)
    this.games = new Games(memory.games)
    this.shelf = memory.shelf
    this.wary = memory.wary
    this.salt = memory.salt
    // Nobody was seen leaving if everything stopped at once, so whoever is on their way back gets a minute from now.
    this.emptyAt = memory.emptyAt || host.now()
  }

  memory(): Memory {
    this.wary = this.stillWary(this.host.now())
    return { wary: this.wary, salt: this.salt, chat: this.chat.state, jukebox: this.jukebox.state, games: this.games.sessions, shelf: this.shelf, emptyAt: this.emptyAt }
  }

  /** Nobody here, and long enough ago that nobody is on their way back. */
  isForgotten() {
    return !this.people.size && Math.abs(this.host.now() - this.emptyAt) > FORGET_AFTER
  }

  /** No room, or already enough people from the same address. Someone coming back takes over their old place. */
  isFull(key: string, address: string) {
    let people = 0
    let neighbours = 0
    for (const person of this.people.values()) {
      if (person.key === key) continue
      people++
      if (person.address === address) neighbours++
    }
    return people >= SEATS || neighbours >= this.limits.perAddress
  }

  /** Null when full. `wish` is the name they would like, and `speaks` whether their page can do voice. */
  join(seat: Seat, key: string, address: string, wish: number | null = null, speaks = false): Person | null {
    if (this.isFull(key, address)) return null
    for (const old of this.people.values()) {
      if (old.key !== key) continue
      this.dismiss(old, CLOSE.replaced)
    }

    const now = this.host.now()
    if (this.isForgotten()) this.forget()
    this.emptyAt = 0
    const silencedUntil = Math.max(this.chat.silencedUntil(key, now), this.limits.party ? 0 : this.waryUntil(address, now))
    const person = this.seatPerson(seat, {
      slot: this.freeSlot(), key, address, ref: mix(key, this.salt), name: this.freeName(key, wish), called: '', look: firstLook(key), where: 0, closed: false, listening: true,
      shown: false, placed: false, silencedUntil, joinedAt: now, spot: 0, spotAt: 0, state: stillState(), quiet: 0, pinged: 0, speaks, voice: false, relayed: '', mic: true,
    }, true)
    const people: Arrival[] = []
    for (const other of this.people.values()) if (other.shown) people.push(this.arrival(other, now))
    const { slot, name, ref, look } = person
    this.tell(person, encodeHello({ now, slot, name, ref, look, online: this.online(), chat: CHAT_MODES.indexOf(this.limits.chat), people }))
    person.sent = 0
    if (silencedUntil) this.tellSilenced(person, now)
    if (this.games.back(key)) this.gamesChanged = true
    this.countListeners(now)
    this.jukebox.settle(now)
    // Whatever they typed for a name comes in a message of its own: an address is no place for one.
    this.credit(key, name + 1, '')
    this.tell(person, encodeJukebox(this.songViews()))
    this.tell(person, encodeGames(this.gameViews()))
    for (const [key, bytes] of Object.entries(this.shelf)) if (Number(key) >= COMMON_SHELVES) this.tell(person, encodeShelved(Number(key), 0, bytes))
    if (this.host.admit && speaks) this.tell(person, encodeVoices(this.voices()))
    this.host.keep(person)
    this.host.remember()
    this.stir()
    return person
  }

  /** Puts someone back after the room was asleep. */
  restore(seat: Seat, keepsake: Keepsake) {
    const person = this.seatPerson(seat, keepsake, false)
    this.headcount = this.online()
    return person
  }

  leave(slot: number) {
    const person = this.people.get(slot)
    if (!person) return
    this.people.delete(slot)
    this.hangUp(person)
    if (person.shown) this.left.push(slot)
    const now = this.host.now()
    if (this.games.away(person.key, now)) this.gamesChanged = true
    if (!this.people.size) this.emptyAt = now
    this.countListeners(now)
    this.host.remember()
    this.stir()
  }

  hear(slot: number, data: Uint8Array | null) {
    const person = this.people.get(slot)
    if (!person) return
    const now = this.host.now()
    person.heard = true
    if (!take(person.messages, now, MESSAGES.rate, MESSAGES.burst)) {
      this.mistake(person, now)
      // Most of what is lost here is soon said again, but not these two. A move has to be answered, and whoever isn't
      // known to have come into the common room is told nothing about its tables.
      const lost = this.people.has(slot) && data && fits(data) ? readClient(data) : null
      if (lost?.type === 'shelf') this.giveBack(person, lost.key)
      if (lost?.type === 'profile') this.present(person, lost, now)
      return
    }
    const message = data && fits(data) && readClient(data)
    if (!message) return this.mistake(person, now)
    this.answer(person, message, now)
  }

  private answer(person: Person, message: FromClient, now: number) {
    switch (message.type) {
      case 'probe': return this.tell(person, encodeClock(now, message.stamp))
      case 'seen': return this.catchUp(person, message.ticks)
      case 'state': return this.move(person, message.state, now)
      case 'profile': return this.present(person, message, now)
      case 'name': return this.rename(person, message.name, message.called, now)
      case 'say': return this.say(person, message.near, message.text, now)
      case 'phrase': return this.say(person, message.near, message.index, now)
      case 'report': return this.report(person, message.line, now)
      case 'accuse': return this.accuse(person, message.ref, now)
      case 'voice': return message.on ? this.call(person, now) : this.hangUp(person)
      case 'mic':
        if (!person.voice || person.mic === message.on) return
        person.mic = message.on
        return this.host.keep(person)
      case 'signal': return this.signal(person, message.ref, message.text, now)
      case 'nudge': return this.nudge(person, message.who, message.kind, now)
      case 'song': return this.song(person, message, now)
      case 'game': return this.game(person, message, now)
      case 'result':
        if (this.games.finish(person.key, message.value, now)) this.noteGames()
        return
      case 'play': return this.play(person, message.bytes, now)
      case 'shelf': return this.note(person, message.key, message.bytes, now)
      case 'score':
        if (Math.abs(now - person.joinedAt) < SETTLE || !believable(message.board, message.value) || !take(person.scores, now, SCORES.rate, SCORES.burst)) return
        this.host.score(person, message.board, message.value)
    }
  }

  /** Something arrived that needs no answer, such as a ping. */
  touch(slot: number) {
    const person = this.people.get(slot)
    if (person) person.heard = true
  }

  announce(person: Person, board: Board, value: number) {
    this.tellAll(encodeBest(person.slot, person.name, person.called, board, value))
    this.dropDeaf()
  }

  /** Tells everyone what changed since last time, in one message that is the same for all of them. */
  flush() {
    this.waiting = false
    this.tellChanges()
  }

  private tellChanges() {
    const now = this.host.now()
    this.flushedAt = now
    const arrived: Arrival[] = []
    const changed: Change[] = []
    const moved: Entry[] = []
    let holding = false
    for (const person of this.people.values()) {
      // They may be standing still there by now and have nothing more to say, so it can't just be forgotten.
      if (person.held && take(person.jumps, now, JUMPS.rate, JUMPS.burst)) {
        this.place(person, person.held, now)
      }
      if (person.wanted !== null && take(person.looks, now, LOOKS.rate, LOOKS.burst)) this.wear(person, person.wanted)
      holding ||= person.held !== null || person.wanted !== null
      if (!person.moved && !person.arriving && !person.changed) continue
      if (person.arriving) arrived.push(this.arrival(person, now))
      else {
        const { slot, look, where, closed, listening } = person
        if (person.changed && person.shown) changed.push({ slot, look, where, closed, listening })
        if (person.moved) moved.push({ slot, state: person.state, age: now - person.stateAt })
      }
      person.moved = person.arriving = person.changed = false
      this.host.keep(person)
    }
    if (holding) this.stir()
    const left = this.left
    this.left = []
    const news = left.length > 0 || this.headcount !== this.online()
    this.headcount = this.online()
    // Nobody needs telling about themselves.
    if (news || (this.people.size > 1 && arrived.length + changed.length + moved.length > 0)) {
      this.tellAll(encodeTick({ now, online: this.online(), left, arrived, changed, moved }))
    }
    if (this.songsChanged) this.tellAll(encodeJukebox(this.songViews()))
    if (this.gamesChanged) this.tellAll(encodeGames(this.gameViews()))
    this.songsChanged = this.gamesChanged = false
    this.dropDeaf()
  }

  private dropDeaf() {
    for (const person of [...this.people.values()]) if (person.sent - person.read > this.limits.unread) this.dismiss(person, CLOSE.behind)
  }

  /** Drops anyone who has gone quiet without saying goodbye. Call every SWEEP_EVERY. */
  sweep() {
    for (const person of [...this.people.values()]) {
      const pinged = person.seat.lastPing?.() ?? 0
      person.quiet = person.heard || pinged !== person.pinged ? 0 : person.quiet + 1
      person.pinged = pinged
      person.heard = false
      if (person.quiet >= QUIET_SWEEPS) this.dismiss(person, CLOSE.gone)
      else this.host.keep(person)
    }
    const now = this.host.now()
    // Reports from those who had only just arrived count by now, and a name goes on being read without another word from its owner.
    for (const person of [...this.people.values()]) if (person.called || person.voice) this.judge(person.key, now)
    this.jukebox.settle(now)
    this.countListeners(now)
    if (this.games.settle(now)) this.noteGames()
    if (this.isForgotten()) this.forget()
  }

  /** Changes to what someone looks like, where they are and whether they want company. */
  private present(person: Person, { look, where, closed, listening }: Profile, now: number) {
    if (look !== person.look || person.wanted !== null) {
      // The first time is getting dressed, not changing.
      if (!person.shown || take(person.looks, now, LOOKS.rate, LOOKS.burst)) this.wear(person, look)
      else person.wanted = look
    }
    if (where !== person.where) {
      person.where = where
      person.placed = person.moved = false
      person.held = null
      person.spot = 0
      person.state = stillState()
      if (where === COMMON_ROOM) this.showCommonRoom(person)
      if (where > 0 && !person.shown) person.shown = person.arriving = true
    }
    person.closed = closed
    person.listening = listening
    person.changed = true
    this.countListeners(now)
    this.host.keep(person)
    this.stir()
  }

  /** A made-up name that is taken, or a typed one that won't do, changes nothing. They always hear what they are called now. */
  private rename(person: Person, wish: number, typed: string, now: number) {
    const name = wish === person.name || this.isTaken(wish, person) ? person.name : wish
    const { called } = readCalled(typed)
    const silenced = called !== '' && (this.judge(person.key, now) || this.isSilenced(person, now))
    const next = silenced ? '' : this.freeCalled(person, name, called)
    if ((name === person.name && next === person.called) || !take(person.names, now, RENAMES.rate, RENAMES.burst)) return this.tell(person, encodeRenamed(person.slot, person.name, person.called))
    this.know(person, name, next)
    this.dropDeaf()
  }

  /** From now on this is who they are, here and on everything they have done. */
  private know(person: Person, name: number, called: string) {
    Object.assign(person, { name, called })
    this.credit(person.key, name + 1, called)
    this.tellAll(encodeRenamed(person.slot, name, called))
    this.host.keep(person)
  }

  private credit(key: string, who: number | null, called: string) {
    if (this.jukebox.rename(key, who, called)) this.noteSongs()
    if (this.games.rename(key, who, called)) this.noteGames()
  }

  private wear(person: Person, look: number) {
    person.look = look
    person.wanted = null
    person.changed = true
  }

  /** `words` is free text, or the number of a ready-made line. */
  private say(person: Person, near: boolean, words: string | number, now: number) {
    const { chat } = this.limits
    const phrase = typeof words === 'number' ? words : CHAT_PHRASES.findIndex(ready => ready === words)
    const written = phrase < 0
    if (chat === 'off' || (written && chat === 'phrases')) return
    const text = written ? tidy(String(words)) : CHAT_PHRASES[phrase]
    if (!text) return
    // A report may have been made by someone who had only just arrived, and counts by now.
    if (written && this.judge(person.key, now)) return
    if (written && this.isSilenced(person, now)) return this.tellSilenced(person, now)
    if (!person.pace.allow(text, now) || (written && !isWelcome(text))) return
    const id = this.chat.said(person.key, now)
    const line = encodeLine({ id, who: person.name + 1, ref: person.ref, called: person.called, at: now, near, text: written ? text : null, phrase: Math.max(0, phrase) })
    for (const other of this.people.values()) if (other === person || !near || this.isNear(person, other)) this.tell(other, line)
    this.dropDeaf()
    this.host.remember()
  }

  /** Makes sure everyone knows who and where someone is before hearing what they did. */
  private introduce(person: Person) {
    if (person.arriving || person.changed) this.tellChanges()
  }

  private isNear(a: Person, b: Person) {
    return a.where === b.where && a.placed && b.placed && Math.hypot(a.state.x - b.state.x, a.state.z - b.state.z) <= EARSHOT
  }

  private report(person: Person, line: number, now: number) {
    if (!take(person.reports, now, REPORTS.rate, REPORTS.burst)) return
    const key = this.chat.report(line, person.key, now)
    if (!key) return
    this.judge(key, now)
    this.host.remember()
  }

  /** For a name they typed, or for what they say in the call. A made-up name is ours. */
  private accuse(person: Person, ref: number, now: number) {
    if (!take(person.reports, now, REPORTS.rate, REPORTS.burst)) return
    const about = [...this.people.values()].find(other => other.ref === ref)
    if (!about || about === person || !(about.called || about.voice)) return
    this.chat.accuse(about.key, person.key, now)
    this.judge(about.key, now)
    this.host.remember()
  }

  /**
   * Takes someone's free text away, their name with it, for a while once enough people have reported them. Several tabs behind one address
   * are one voice, and so are friends in one hostel; they can still mute.
   */
  private judge(key: string, now: number) {
    const reporters = this.chat.reportersOf(key, now)
    if (reporters.length < REPORTS_NEEDED) return false
    const people = [...this.people.values()]
    const heard = people.filter(person => reporters.includes(person.key) && Math.abs(now - person.joinedAt) >= REPORTER_HERE_FOR)
    if (new Set(heard.map(person => person.address)).size < REPORTS_NEEDED) return false
    const until = now + SILENCE_FOR
    this.chat.silence(key, until)
    // They may have left, and their songs not.
    this.credit(key, null, '')
    for (const person of people) {
      if (person.key !== key) continue
      if (person.called) this.know(person, person.name, '')
      person.silencedUntil = until
      this.wary = [...this.wary.slice(-20), { address: person.address, until }]
      if (person.voice || person.calling) this.sendOut(person, 'muted')
      this.host.keep(person)
      this.tellSilenced(person, now)
    }
    this.host.remember()
    return true
  }

  private isSilenced({ silencedUntil }: Person, now: number) {
    return silencedUntil > now && silencedUntil - now <= SILENCE_FOR
  }

  private waryUntil(address: string, now: number) {
    return Math.max(0, ...this.stillWary(now).filter(one => one.address === address).map(one => one.until))
  }

  private stillWary(now: number) {
    return this.wary.filter(({ until }) => until > now && until - now <= SILENCE_FOR)
  }

  private tellSilenced(person: Person, now: number) {
    this.tell(person, encodeSilenced(person.silencedUntil - now))
  }

  private nudge(person: Person, who: number, kind: number, now: number) {
    if (!NUDGES[kind] || who === person.name + 1 || !take(person.nudges, now, NUDGE.rate, NUDGE.burst)) return
    this.introduce(person)
    for (const other of this.people.values()) if (other.name + 1 === who) this.tell(other, encodeNudged(person.name + 1, kind))
    this.dropDeaf()
  }

  // The call. Pages talk to each other through a relay; all that passes through here is who is in it and how to reach them.

  private voices() {
    return [...this.people.values()].filter(({ voice }) => voice).map(({ ref }) => ref)
  }

  private tellVoices() {
    const voices = encodeVoices(this.voices())
    for (const person of this.people.values()) if (person.speaks) this.tell(person, voices)
  }

  private call(person: Person, now: number) {
    if (!this.host.admit || !person.speaks || person.voice || person.calling) return
    const taken = [...this.people.values()].filter(({ voice, calling }) => voice || calling).length
    const no: NoVoice | null = this.judge(person.key, now) || this.isSilenced(person, now) ? 'muted' : taken >= VOICE_SEATS ? 'full' : take(person.calls, now, CALLS.rate, CALLS.burst) ? null : 'later'
    if (no) return this.tell(person, encodePass(null, no))
    person.calling = true
    this.host.admit(person)
  }

  /** The host's answer. They may have thought better of it meanwhile, or gone. */
  admit(person: Person, found: { pass: Pass; user: string } | null, no: NoVoice = 'down') {
    if (this.people.get(person.slot) !== person || !person.calling) {
      if (found?.user) this.host.tearUp?.(found.user)
      return
    }
    person.calling = false
    if (!found) return this.tell(person, encodePass(null, no))
    person.voice = true
    person.mic = true
    person.relayed = found.user
    // Before anybody hears that they are there, so that nobody rings them too early.
    this.tell(person, encodePass(found.pass))
    this.tellVoices()
    this.host.keep(person)
    this.dropDeaf()
  }

  private hangUp(person: Person) {
    person.calling = false
    if (!person.voice) return
    if (person.relayed) this.host.tearUp?.(person.relayed)
    person.voice = false
    person.relayed = ''
    this.tellVoices()
    this.host.keep(person)
  }

  private sendOut(person: Person, no: NoVoice) {
    this.hangUp(person)
    this.tell(person, encodePass(null, no))
  }

  /** Ends the call for everyone here. */
  endCall(no: NoVoice) {
    for (const person of [...this.people.values()]) if (person.voice) this.sendOut(person, no)
  }

  /** For the meter: how many ways there are just now from somebody in the call to somebody who may be on the line to them, and how many of those start at a mic that is on. */
  lines() {
    const people = [...this.people.values()].filter(({ voice }) => voice)
    const from = (person: Person) => people.filter(other => other !== person && this.mayRing(person, other)).length
    return { open: people.reduce((sum, person) => sum + from(person), 0), talking: people.filter(({ mic }) => mic).reduce((sum, person) => sum + from(person), 0) }
  }

  /** Strangers have to be near each other. The pages see to it that a call ends when they no longer are. */
  private mayRing(a: Person, b: Person) {
    const spotOf = ({ where, placed, state }: Person) => ({ where, at: placed ? state : null })
    return inReach(apart(spotOf(a), spotOf(b)), this.limits.party, true)
  }

  private signal(person: Person, ref: number, text: string, now: number) {
    if (!person.voice || !take(person.signals, now, SIGNALS.rate, SIGNALS.burst)) return
    const other = [...this.people.values()].find(one => one.ref === ref)
    if (!other?.voice || other === person || !this.mayRing(person, other)) return
    this.tell(other, encodeSignalled(person.ref, text))
    this.dropDeaf()
  }

  private song(person: Person, { act, track }: Extract<FromClient, { type: 'song' }>, now: number) {
    if (!take(person.songs, now, SONGS.rate, SONGS.burst)) return
    const { jukebox } = this
    const done = act === 'add' ? jukebox.add(track, person.name + 1, person.key, now, person.called)
      : act === 'vote' ? jukebox.vote(track, person.key, now)
      : act === 'remove' ? jukebox.remove(track, person.key, now)
      : person.listening && jukebox.skip(person.key, this.listeners(), now)
    if (done) this.noteSongs()
  }

  private online() {
    const { pretend } = this.limits
    return pretend.size ? [...this.people.values()].filter(person => !pretend.has(person.key)).length : this.people.size
  }

  private listeners() {
    return new Set([...this.people.values()].filter(person => person.listening).map(person => person.key))
  }

  private countListeners(now: number) {
    if (this.jukebox.count(this.listeners(), now)) this.noteSongs()
  }

  private noteSongs() {
    this.songsChanged = true
    this.host.remember()
    this.stir()
  }

  private game(person: Person, { act, value }: Extract<FromClient, { type: 'game' }>, now: number) {
    if (!take(person.games, now, GAME.rate, GAME.burst)) return
    const { games } = this
    const [key, who] = [person.key, person.name + 1]
    const done = act === 'open' ? games.open(value, key, who, now, person.called) : act === 'join' ? games.join(value, key, who, now, person.called) : act === 'start' ? games.start(key, now) : games.leave(key, now)
    if (done) this.noteGames()
  }

  private noteGames() {
    this.gamesChanged = true
    this.host.remember()
    this.stir()
  }

  private songViews() {
    const signed = <T extends { key?: string }>(song: T) => (song.key ? { ...song, ref: mix(song.key, this.salt) } : song)
    const { playing, queue, ...rest } = this.jukebox.state
    return { ...rest, playing: playing && signed(playing), queue: queue.map(signed) }
  }

  private gameViews() {
    return this.games.sessions.map(({ id, kind, seed, startsAt, endsAt, doneAt, players }) => ({
      id, kind, seed, startsAt, endsAt, done: doneAt > 0, players: players.map(({ who, called, awayAt, result }) => ({ who, called, away: awayAt > 0, result })),
    }))
  }

  /** Passed straight on, since a game can't wait for the next batch. */
  private play(person: Person, bytes: Uint8Array, now: number) {
    const session = this.games.of(person.key)
    if (!session || !take(person.plays, now, PLAYS.rate, PLAYS.burst)) return
    this.introduce(person)
    const played = encodePlayed(person.name + 1, bytes)
    for (const other of this.people.values()) if (other !== person && session.players.some(player => player.key === other.key)) this.tell(other, played)
    this.dropDeaf()
  }

  private note(person: Person, key: number, bytes: Uint8Array, now: number) {
    const common = key < COMMON_SHELVES
    let undone = false
    const [left, { rate, burst }] = key < TABLES ? [person.moves, MOVES] : [person.notes, NOTES]
    if ((common && person.where !== COMMON_ROOM) || !take(left, now, rate, burst)) return this.giveBack(person, key)
    if (key < TABLES) {
      const earlier = this.earlier[key]
      if (!mayPlay(person, this.people.values(), key, this.shelf[key], bytes, now, earlier)) return this.giveBack(person, key)
      undone = same(earlier, bytes)
      this.earlier[key] = undone ? undefined : this.shelf[key]
      // The others check for themselves that the player is sitting there.
      if (person.moved) this.tellChanges()
    }
    if (bytes.length) this.shelf[key] = bytes
    else delete this.shelf[key]
    this.introduce(person)
    if (common) this.tell(person, encodeShelved(key, TAKEN, bytes))
    // Said in so many words, or the page whose move it was would object in turn, and the two would never stop.
    const shelved = encodeShelved(key, undone ? UNDONE : person.name + 1, bytes)
    for (const other of this.people.values()) if (other !== person && (!common || other.where === COMMON_ROOM)) this.tell(other, shelved)
    this.dropDeaf()
    this.host.remember()
  }

  /** Their page now shows something nobody else has, so it is told what is really there. */
  private giveBack(person: Person, key: number) {
    if (key < COMMON_SHELVES) this.tell(person, encodeShelved(key, REFUSED, this.shelf[key] ?? EMPTY))
  }

  /** The empty ones as well: someone coming back may think that there is a game on. */
  private showCommonRoom(person: Person) {
    for (let key = 0; key < COMMON_SHELVES; key++) this.tell(person, encodeShelved(key, 0, this.shelf[key] ?? EMPTY))
  }

  private forget() {
    const { chat, jukebox, games, shelf, wary, salt } = blankMemory()
    this.chat = new Chat(chat)
    this.jukebox = new Jukebox(jukebox)
    this.games = new Games(games)
    this.shelf = shelf
    this.earlier = {}
    this.wary = wary
    this.salt = salt
  }

  private seatPerson(seat: Seat, keepsake: Keepsake, counted: boolean) {
    const now = this.host.now()
    const allowance = (left: number) => ({ left, at: now })
    const person: Person = {
      // Whoever was written down before there was voice has neither.
      ...keepsake, speaks: keepsake.speaks ?? false, voice: keepsake.voice ?? false, relayed: keepsake.relayed ?? '', mic: keepsake.mic ?? true, calling: false, seat, stateAt: now, heard: counted, sent: 0, read: 0, counted, arriving: false, moved: false, changed: false, held: null, wanted: null, pace: new Pace(),
      messages: allowance(MESSAGES.burst), mistakes: allowance(MISTAKES.burst), jumps: allowance(JUMPS.burst), scores: allowance(SCORES.burst),
      looks: allowance(LOOKS.burst), nudges: allowance(NUDGE.burst), songs: allowance(SONGS.burst), reports: allowance(REPORTS.burst),
      games: allowance(GAME.burst), plays: allowance(PLAYS.burst), notes: allowance(NOTES.burst), moves: allowance(MOVES.burst), names: allowance(RENAMES.burst),
      calls: allowance(CALLS.burst), signals: allowance(SIGNALS.burst),
    }
    this.people.set(person.slot, person)
    return person
  }

  private move(person: Person, state: State, now: number) {
    // A message that was already on its way when they went in. Nobody needs to know.
    if (person.where === MY_ROOM) return
    const last = person.state
    if (person.placed) {
      const seconds = Math.min(2, Math.max(0, now - person.stateAt) / 1000)
      const reach = 4 + Math.max(TOP_SPEED[state.ride], TOP_SPEED[last.ride]) * 1.3 * seconds
      const far = Math.hypot(state.x - last.x, state.z - last.z) > reach
      if (far && !take(person.jumps, now, JUMPS.rate, JUMPS.burst)) {
        person.held = state
        return this.stir()
      }
    } else if (!person.shown) person.shown = person.arriving = true
    person.placed = true
    this.place(person, state, now)
    this.stir()
  }

  private place(person: Person, state: State, now: number) {
    person.state = state
    person.stateAt = now
    person.moved = true
    person.held = null
    const spot = person.where === COMMON_ROOM ? spotAt(state.x, state.z) : 0
    if (spot !== person.spot) person.spotAt = now
    person.spot = spot
  }

  private mistake(person: Person, now: number) {
    if (take(person.mistakes, now, MISTAKES.rate, MISTAKES.burst)) return
    this.dismiss(person, CLOSE.noisy)
  }

  private catchUp(person: Person, ticks: number) {
    if (!person.counted) person.sent = ticks
    person.counted = true
    // The count wraps, so go by the difference. Claiming to have read more than was sent changes nothing.
    const unread = (person.sent - ticks) & 0xffff
    if (unread <= person.sent - person.read) person.read = person.sent - unread
  }

  private dismiss(person: Person, code: number) {
    this.leave(person.slot)
    this.tell(person, encodeBye(code))
    try {
      person.seat.close(code)
    } catch {
      // Already closing.
    }
  }

  private stir() {
    if (this.waiting) return
    this.waiting = true
    this.host.later(Math.min(TICK_EVERY, Math.max(0, this.flushedAt + TICK_EVERY - this.host.now())))
  }

  private tellAll(bytes: Uint8Array) {
    for (const person of this.people.values()) this.tell(person, bytes)
  }

  /** A broken connection is only ever that visitor's problem. */
  private tell(person: Person, bytes: Uint8Array) {
    person.sent++
    try {
      person.seat.send(bytes)
    } catch {
      // It will be swept out if it doesn't close by itself.
    }
  }

  private arrival(person: Person, now: number): Arrival {
    const { slot, name, called, ref, look, where, closed, listening, placed, state } = person
    return { slot, name, called, ref, look, where, closed, listening, placed, state, age: now - person.stateAt }
  }

  /** Slots go round in turn, so a new arrival is never mistaken for someone who has just left. */
  private freeSlot() {
    // Only a storm of people coming and going within one batch gets anywhere near this.
    if (this.left.length > 128) this.tellChanges()
    while (this.people.has(this.nextSlot) || this.left.includes(this.nextSlot)) this.nextSlot = (this.nextSlot + 1) % 256
    const slot = this.nextSlot
    this.nextSlot = (slot + 1) % 256
    return slot
  }

  /** By someone else, or somebody has typed something very like it. */
  private isTaken(name: number, but?: Person) {
    const like = likeness(nameOf(name))
    return [...this.people.values()].some(person => person !== but && (person.name === name || (person.called !== '' && likeness(person.called) === like)))
  }

  /** What they may be called over the made-up name they have, with a number after it if somebody else would be taken for them. */
  private freeCalled(person: Person, name: number, called: string) {
    if (!called || likeness(called) === likeness(nameOf(name))) return ''
    const others = [...this.people.values()].filter(other => other !== person)
    return tellApart(called, new Set(others.flatMap(other => [nameOf(other.name), other.called]).filter(Boolean).map(likeness)))
  }

  private freeName(key: string, wish: number | null) {
    if (wish !== null && wish >= 0 && wish < NAMES && !this.isTaken(wish)) return wish
    let name = mix(key, 2025) % NAMES
    while (this.isTaken(name)) name = (name + 1) % NAMES
    return name
  }
}
