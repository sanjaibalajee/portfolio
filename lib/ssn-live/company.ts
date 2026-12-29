/** The page's side of everything people do together. Works alone too, with only you in it. */
import { packAvatar, randomAvatar, unpackAvatar, type Avatar } from './avatar'
import { Games, KEEP_PLACE } from './games'
import { isTrack, Jukebox, NOBODY } from './jukebox'
import { take, type Allowance } from './limits'
import { isWelcome, Pace, tidy } from './manners'
import {
  CHAT_MODES, CHAT_PHRASES, COMMON_ROOM, COMMON_SHELVES, EARSHOT, GAMES, isParty, MY_ROOM, NUDGES, PLACES_TO_BE, REFUSED, SHELF_SIZE, SHELVES, shownName, TABLES, TAKEN, UNDONE, type ChatMode, type NoVoice,
} from './protocol'
import type { Game, Line, Person, Sent, Social } from './social'
import {
  encodeAccuse, encodeGame, encodeMic, encodeNudge, encodePhrase, encodePlay, encodeProfile, encodeReport, encodeResult, encodeSay, encodeShelf, encodeSignal, encodeSong, encodeVoice, PLAY_SIZE,
  type FromServer, type GameAct, type GameView, type Pass, type Profile, type SongAct,
} from './wire'

/** Someone else on this campus, as the connection knows them. */
export type Member = Profile & { id: number; /** What they typed for a name, or ''. */ called: string; /** As in Arrival. */ ref: number; at: { x: number; z: number } | null }

/** What this needs from the connection. */
export type Link = {
  /** False when there was nowhere to send it. */
  send: (bytes: Uint8Array<ArrayBuffer>) => unknown
  together: () => boolean
  now: () => number
  /** This visitor's name, as an index. */
  name: () => number
  /** What they typed for one, or ''. */
  called: () => string
  position: () => { x: number; z: number }
  /** Where the building says this visitor is, as an index into PLACES_TO_BE. */
  place: () => number
  /** Says where we are now, instead of at the next turn. `afresh` when the server may have missed the last time. */
  locate: (afresh?: boolean) => void
  /** There is reason to think that nobody is listening. */
  doubt?: () => void
  members: () => Iterable<Member>
  campus: () => string
  /** Moves to another campus; '' lets the lobby choose. True once there. */
  move: (campus: string) => Promise<boolean>
}

const KEPT_LINES = 100
/** A little stricter than the server, so that what we call sent does arrive. */
const PACE = 1600
/** How long a move may go unanswered before we doubt the line. */
const ANSWER_BY = 3000
const NOWHERE = { x: 0, z: 0 }
const ME = 'me'

const event = <Args extends unknown[]>() => {
  const listeners = new Set<(...args: Args) => void>()
  return {
    on: (listener: (...args: Args) => void) => {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    /** One listener's trouble shouldn't cost the others, or the connection. */
    tell: (...args: Args) => {
      for (const listener of [...listeners]) {
        try {
          listener(...args)
        } catch (error) {
          console.warn(error)
        }
      }
    },
  }
}

export type Company = ReturnType<typeof createCompany>

export function createCompany(link: Link) {
  const [peopleChanged, lined, songsChanged, nudged, gamesChanged, told, shelved] = [
    event(), event<[Line]>(), event(), event<[Person, number]>(), event(), event<[Person, Uint8Array]>(), event<[number, Uint8Array, number]>(),
  ]
  const [voicesChanged, passed, signalled] = [event(), event<[Pass | null, NoVoice]>(), event<[number, string]>()]
  /** Everyone in the call, or null for as long as the server hasn't said that there is one. */
  let talkers: number[] | null = null
  let visit = 0
  const mine: Profile = { look: packAvatar(randomAvatar()), where: 0, closed: false, listening: true }
  let dressed = false
  let chat: ChatMode = 'on'
  /** Until when only the ready-made lines work, on this page's clock. */
  let silencedUntil = 0
  let pace = new Pace(PACE)
  let lines: Line[] = []
  let ownLine = 0
  /** By `ref`, with the name they had then. */
  const muted = new Map<number, string>()
  /** Our own, once a server has given us one. */
  let ownRef = 0
  let inside = 0
  const box = new Jukebox()
  const voted = new Set<number>()
  let playingSince = 0
  /** When the line went dead, or 0. */
  let lostAt = 0
  let checkAt = 0
  /** Runs games when alone. When together the server does, and this only shows them. */
  let alone = new Games()
  let views: GameView[] | null = null
  const shelf = new Map<number, Uint8Array>()
  /** How many writes to each of the common room's shelves the server hasn't answered yet, and since when it has said nothing. */
  const asked = new Map<number, number>()
  let askedAt = 0
  /** It has turned one down, perhaps because it never heard that we sat down there. */
  let unsure = false
  const looks = new Map<number, Avatar>()

  const allowances = new Map<string, Allowance>()
  const mayI = (what: string, rate: number, burst: number) => {
    const now = performance.now()
    const allowance = allowances.get(what) ?? { left: burst, at: now }
    allowances.set(what, allowance)
    return take(allowance, now, rate, burst)
  }

  const myId = () => link.name() + 1
  const myName = () => shownName(link.name(), link.called())
  const nameOfId = (id: number, called?: string) => (id === NOBODY ? '' : shownName(id - 1, called))
  /** Songs asked for alone are ours whatever we are called by now. */
  const isOurs = ({ ref, key }: { ref?: number; key?: string }) => key === ME || (!!ref && ref === ownRef)
  /** The number may have come to us from somebody who has gone, and their songs didn't come with it. */
  const askedBy = (song: { by: number; ref?: number; called?: string; key?: string }) =>
    (song.key === ME ? myName() : song.by === myId() && !song.called && !isOurs(song) ? 'someone who left' : nameOfId(song.by, song.called))
  const avatarOf = (look: number) => {
    const known = looks.get(look)
    if (known) return known
    if (looks.size > 200) looks.clear()
    const avatar = unpackAvatar(look)
    looks.set(look, avatar)
    return avatar
  }
  const members = () => (link.together() ? [...link.members()] : [])

  const personOf = ({ id, called, ref, look, where, closed, at }: Member): Person => ({
    id, ref, name: nameOfId(id, called), typed: called !== '', avatar: avatarOf(look), where: PLACES_TO_BE[where], me: false, closed,
    ...(!at || where === MY_ROOM ? { at: { ...NOWHERE } } : muted.has(ref) ? { at: { ...NOWHERE }, stands: { x: at.x, z: at.z } } : { at: { x: at.x, z: at.z } }),
  })
  const myself = (): Person => {
    const { x, z } = link.position()
    return { id: myId(), ref: link.together() ? ownRef : 0, name: myName(), avatar: avatarOf(mine.look), at: { x, z }, where: PLACES_TO_BE[mine.where], me: true, closed: mine.closed }
  }
  const find = (id: number) => members().find(member => member.id === id)
  const nameFor = (ref: number) => {
    const member = members().find(one => one.ref === ref)
    return member && nameOfId(member.id, member.called)
  }

  const tellProfile = () => {
    if (link.together()) link.send(encodeProfile(mine))
    peopleChanged.tell()
  }

  const moveTo = (index: number) => {
    if (index === mine.where) return
    // The server only tells us about the common room while we are in it, and tells us everything again when we come back.
    if (link.together() && mine.where === COMMON_ROOM) for (let key = 0; key < COMMON_SHELVES; key++) shelf.delete(key)
    mine.where = index
    tellProfile()
  }
  /**
   * Asks the building itself, every time it matters: whoever should have called `setWhere` may be late, or may never have
   * started, and nobody outside may learn where someone is in a private room.
   */
  const here = () => {
    const now = link.place()
    if (now !== inside) {
      inside = now
      moveTo(now)
    }
    return mine.where
  }

  const hide = (ref: number, name: string) => {
    muted.set(ref, name)
    lines = lines.filter(line => line.ref !== ref)
    peopleChanged.tell()
  }

  const sendReport = (bytes: Uint8Array<ArrayBuffer>): Sent => {
    if (!link.together()) return 'alone'
    if (!mayI('report', 0.09, 5)) return 'too fast'
    return link.send(bytes) === false ? 'alone' : 'sent'
  }

  const addLine = (line: Line) => {
    if (line.ref !== undefined && muted.has(line.ref)) return
    lines = [...lines.slice(1 - KEPT_LINES), line]
    lined.tell(line)
  }

  const song = (act: SongAct, track: number, alone: (now: number) => boolean): Sent => {
    if (act !== 'skip' && !isTrack(track)) return 'not allowed'
    if (!mayI('song', 0.45, 7)) return 'too fast'
    if (link.together()) link.send(encodeSong(act, track))
    else if (!alone(link.now())) return 'not allowed'
    else songsChanged.tell()
    return 'sent'
  }

  const gameList = (): GameView[] => {
    if (views) return views
    return alone.sessions.map(({ id, kind, seed, startsAt, endsAt, doneAt, players }) => ({
      id, kind, seed, startsAt, endsAt, done: doneAt > 0, players: players.map(({ result }) => ({ who: myId(), called: link.called(), away: false, result })),
    }))
  }
  const myGame = () => gameList().find(game => !game.done && !(game.startsAt && link.now() > game.endsAt) && game.players.some(player => player.who === myId()))

  const showGame = ({ id, kind, seed, startsAt, endsAt, done, players }: GameView): Game => {
    const now = link.now()
    const over = done || (startsAt > 0 && now > endsAt)
    const better = GAMES[kind]?.lowerWins ? 1 : -1
    const ranked = players.map(({ who, called, away, result }) => ({ id: who, name: nameOfId(who, called), me: who === myId(), away, result }))
    if (startsAt) ranked.sort((a, b) => (a.result === null ? Infinity : a.result * better) - (b.result === null ? Infinity : b.result * better) || 0)
    return { id, kind, seed, startsAt, endsAt, phase: over ? 'done' : !startsAt ? 'open' : now < startsAt ? 'countdown' : 'running', host: players[0]?.who ?? 0, players: ranked }
  }

  const game = (act: GameAct, value: number, solo: (now: number) => boolean): Sent => {
    if (!mayI('game', 0.9, 7)) return 'too fast'
    if (link.together()) {
      link.send(encodeGame(act, value))
      return 'sent'
    }
    const known = views !== null
    views = null
    const done = solo(link.now())
    if (done || known) gamesChanged.tell()
    return done ? 'sent' : 'alone'
  }

  const social: Social = {
    get together() { return link.together() },
    now: link.now,
    people: () => [myself(), ...members().map(personOf)],
    onPeople: peopleChanged.on,

    setAvatar(avatar) {
      const look = packAvatar(avatar)
      if (dressed && look === mine.look) return
      dressed = true
      mine.look = look
      tellProfile()
    },
    setWhere(where) {
      const index = PLACES_TO_BE.indexOf(where)
      if (index >= 0) moveTo(link.place() === MY_ROOM ? MY_ROOM : index)
    },
    setClosed(closed) {
      if (closed === mine.closed) return
      mine.closed = closed
      tellProfile()
    },

    get chat() { return chat },
    say(text, reach) {
      const phrase = CHAT_PHRASES.findIndex(ready => ready === text)
      const words = phrase < 0 ? tidy(text) : text
      if (!words || chat === 'off' || (phrase < 0 && (chat === 'phrases' || !isWelcome(words)))) return 'not allowed'
      if (phrase < 0 && performance.now() < silencedUntil) return 'muted'
      if (!pace.allow(words, performance.now())) return 'too fast'
      const near = reach === 'near'
      const { x, z } = link.position()
      const place = here()
      const heard = members().some(({ where, at }) => !near || (where === place && where !== MY_ROOM && at && Math.hypot(at.x - x, at.z - z) <= EARSHOT))
      if (!link.together()) {
        addLine({ id: --ownLine, from: myId(), name: myName(), text: words, reach, at: link.now(), mine: true })
        return 'alone'
      }
      link.send(phrase < 0 ? encodeSay(near, words) : encodePhrase(near, phrase))
      return heard ? 'sent' : 'alone'
    },
    lines: () => lines,
    onLine: lined.on,
    mute(ref) {
      if (ref === ownRef) return
      // They may have left already, with their words still on the page.
      const name = nameFor(ref) ?? lines.filter(line => line.ref === ref).at(-1)?.name
      if (name) hide(ref, name)
    },
    isMuted: ref => ref !== undefined && muted.has(ref),
    muted: () => [...muted].map(([ref, name]) => nameFor(ref) ?? name),
    report(line) {
      if (line.mine || line.id < 1) return 'not allowed'
      if (line.ref !== undefined) hide(line.ref, nameFor(line.ref) ?? line.name)
      return sendReport(encodeReport(line.id))
    },
    reportName(ref) {
      const member = members().find(one => one.ref === ref)
      if (member) hide(ref, nameOfId(member.id, member.called))
      if (!member?.called && !talkers?.includes(ref)) return 'not allowed'
      return sendReport(encodeAccuse(ref))
    },

    voice: {
      get talkers() { return talkers },
      get visit() { return visit },
      onChange: voicesChanged.on,
      set: on => void (talkers && link.together() && link.send(encodeVoice(on))),
      mic: on => void (talkers && link.together() && link.send(encodeMic(on))),
      onPass: passed.on,
      signal: (ref, text) => void (talkers?.includes(ref) && link.together() && link.send(encodeSignal(ref, text))),
      onSignal: signalled.on,
    },

    jukebox() {
      const playing = box.playing(link.now())
      const { queue, skips, skipsNeeded } = box.state
      return {
        playing: playing && { track: playing.track, by: askedBy(playing), startedAt: playing.startedAt }, skips, skipsNeeded,
        queue: queue.map(song => {
          const { track, votes } = song
          const mine = isOurs(song)
          return { track, by: askedBy(song), votes, mine, voted: mine || voted.has(track) }
        }),
      }
    },
    onJukebox: songsChanged.on,
    addSong(track) {
      const waiting = box.state.queue.some(song => song.track === track)
      const sent = song('add', track, now => box.add(track, myId(), ME, now))
      if (sent === 'sent' && waiting) voted.add(track)
      return sent
    },
    voteSong(track) {
      const sent = song('vote', track, now => box.vote(track, ME, now))
      if (sent === 'sent') voted.add(track)
      return sent
    },
    voteSkip: () => song('skip', 0, now => box.skip(ME, new Set([ME]), now)),
    removeSong: track => song('remove', track, now => box.remove(track, ME, now)),
    setListening(listening) {
      if (listening === mine.listening) return
      mine.listening = listening
      if (link.together()) link.send(encodeProfile(mine))
    },

    party() {
      const code = link.campus()
      const page = typeof location === 'undefined' ? '/ssn' : `${location.origin}/ssn`
      return { code, link: code ? `${page}?with=${code}&by=${myId()}` : page, private: isParty(code) }
    },
    async startParty() {
      if (!isParty(link.campus()) && !(await link.move('party'))) return ''
      return social.party().link
    },
    leaveParty() {
      if (isParty(link.campus())) void link.move('')
    },

    nudge(id, kind) {
      if (!NUDGES[kind] || id === myId()) return 'not allowed'
      if (!find(id)) return 'alone'
      if (!mayI('nudge', 0.38, 4)) return 'too fast'
      link.send(encodeNudge(id, kind))
      return 'sent'
    },
    onNudge: nudged.on,

    shelf: key => shelf.get(key) ?? null,
    setShelf(key, bytes) {
      if (!Number.isInteger(key) || key < 0 || key >= SHELVES || bytes.length > SHELF_SIZE || (key < COMMON_SHELVES && here() !== COMMON_ROOM)) return 'not allowed'
      // Alone there is nobody to flood, and nothing that could be lost.
      if (link.together()) {
        if (!mayI(key < TABLES ? 'move' : 'shelf', 5.5, 11)) return 'too fast'
        const common = key < COMMON_SHELVES
        // Only someone at a table may change what is on it, and we may have sat down this very moment.
        if (common) {
          if (unsure) link.send(encodeProfile(mine))
          link.locate(unsure)
          unsure = false
        }
        if (link.send(encodeShelf(key, bytes)) === false) return 'not allowed'
        if (common) {
          if (!asked.size) askedAt = performance.now()
          asked.set(key, (asked.get(key) ?? 0) + 1)
        }
      }
      if (bytes.length) shelf.set(key, bytes.slice())
      else shelf.delete(key)
      return 'sent'
    },
    onShelf: shelved.on,

    games: () => gameList().map(showGame),
    onGames: gamesChanged.on,
    openGame(kind) {
      if (!GAMES[kind] || myGame()) return 'not allowed'
      return game('open', kind, now => alone.open(kind, ME, myId(), now))
    },
    joinGame: id => (myGame() ? 'not allowed' : game('join', id, () => false)),
    leaveGame() {
      if (myGame()) game('leave', 0, now => alone.leave(ME, now))
    },
    startGame() {
      const current = myGame()
      if (!current || current.startsAt || current.players[0].who !== myId()) return 'not allowed'
      if (current.players.filter(player => !player.away).length < GAMES[current.kind].fewest) return 'alone'
      return game('start', 0, now => alone.start(ME, now))
    },
    tellGame(bytes) {
      if (!myGame() || !bytes.length || bytes.length > PLAY_SIZE) return 'not allowed'
      if (!link.together()) return 'alone'
      if (!mayI('play', 4.8, 9)) return 'too fast'
      link.send(encodePlay(bytes))
      return 'sent'
    },
    onGameTold: told.on,
    finishGame(value) {
      const current = myGame()
      const rules = current && GAMES[current.kind]
      const result = Math.round(value)
      if (!current?.startsAt || !rules || !(result >= rules.lowest && result <= rules.highest)) return 'not allowed'
      if (link.together()) link.send(encodeResult(result))
      else if (!alone.finish(ME, result, link.now())) return 'not allowed'
      else gamesChanged.tell()
      return 'sent'
    },
  }

  const hearShelf = (key: number, who: number, bytes: Uint8Array) => {
    if (key >= SHELVES) return
    const answer = who === TAKEN || who === REFUSED
    if (answer) {
      const left = (asked.get(key) ?? 0) - 1
      if (left > 0) asked.set(key, left)
      else asked.delete(key)
      askedAt = performance.now()
      unsure ||= who === REFUSED
    }
    // Late for a room we have left. We are told again when we come back.
    if (key < COMMON_SHELVES && mine.where !== COMMON_ROOM) return
    // Something of ours is still on its way there, and the answer to that says what is there after both.
    if (asked.has(key)) return
    const held = shelf.get(key)
    if (bytes.length) shelf.set(key, bytes)
    else shelf.delete(key)
    if (who === TAKEN && held?.length === bytes.length && held.every((value, i) => value === bytes[i])) return
    shelved.tell(key, bytes, answer || who === UNDONE ? -1 : who)
  }

  return {
    social,
    /** Where this visitor is, as an index into PLACES_TO_BE. */
    get where() { return here() },
    isMuted: (ref: number) => muted.has(ref),
    /** In the call, so not to be cut off for looking at something else. */
    get talking() { return talkers?.includes(ownRef) ?? false },
    peopleChanged: peopleChanged.tell,
    /** What someone has said goes by their new name as well, and so do they in every list. */
    renamed({ ref, id, called }: Pick<Member, 'ref' | 'id' | 'called'>) {
      const name = nameOfId(id, called)
      if (muted.has(ref)) muted.set(ref, name)
      lines = lines.map(line => (line.ref === ref ? { ...line, from: id, name } : line))
      peopleChanged.tell()
    },
    /** The same for us. */
    renamedMe() {
      lines = lines.map(line => (line.mine ? { ...line, from: myId(), name: myName() } : line))
      peopleChanged.tell()
    },

    /** A new connection: the server knows nothing about us yet, and will send all it knows. */
    greeted(hello: Extract<FromServer, { type: 'hello' }>, sameCampus: boolean) {
      chat = CHAT_MODES[hello.chat] ?? 'off'
      ownRef = hello.ref
      talkers = null
      visit++
      // If it still holds, the server says so next.
      silencedUntil = 0
      here()
      if (!dressed) mine.look = hello.look
      if (!sameCampus) {
        lines = []
        muted.clear()
        voted.clear()
        pace = new Pace(PACE)
      }
      shelf.clear()
      asked.clear()
      unsure = false
      views = []
      alone = new Games()
      if (dressed || mine.where || mine.closed || !mine.listening) link.send(encodeProfile(mine))
    },

    /** True if the message was for here. */
    hear(message: FromServer) {
      switch (message.type) {
        case 'line': {
          const text = message.text === null ? CHAT_PHRASES[message.phrase] : tidy(message.text)
          if (text) addLine({ id: message.id, from: message.who, name: nameOfId(message.who, message.called), text, reach: message.near ? 'near' : 'all', at: message.at, ref: message.ref, mine: message.ref === ownRef })
          return true
        }
        case 'voices':
          talkers = message.refs
          voicesChanged.tell()
          return true
        case 'pass':
          passed.tell(message.pass, message.no)
          return true
        case 'signal':
          signalled.tell(message.ref, message.text)
          return true
        case 'silenced':
          silencedUntil = performance.now() + message.left
          return true
        case 'jukebox': {
          box.load(message.jukebox, link.now())
          for (const track of voted) if (!box.state.queue.some(waiting => waiting.track === track)) voted.delete(track)
          songsChanged.tell()
          return true
        }
        case 'games':
          views = message.games.filter(({ kind }) => GAMES[kind])
          gamesChanged.tell()
          return true
        case 'nudged': {
          const from = find(message.who)
          if (from && !muted.has(from.ref) && NUDGES[message.kind]) nudged.tell(personOf(from), message.kind)
          return true
        }
        case 'played': {
          const from = find(message.who)
          if (from) told.tell(personOf(from), message.bytes)
          return true
        }
        case 'shelf':
          hearShelf(message.key, message.who, message.bytes)
          return true
      }
      return false
    },

    /** Notices songs changing and games beginning and ending by themselves. */
    update() {
      const local = performance.now()
      if (local < checkAt) return
      checkAt = local + 200
      const now = link.now()
      lostAt = link.together() ? 0 : lostAt || local
      // A page that nobody answers finds out soon, and is told what is on the tables when it comes back.
      if (asked.size && !lostAt && local - askedAt > ANSWER_BY) {
        asked.clear()
        link.doubt?.()
      }
      // Our place is gone by now, whatever was being played.
      if (views !== null && lostAt && local - lostAt > KEEP_PLACE) {
        views = null
        gamesChanged.tell()
      }
      const since = box.playing(now)?.startedAt ?? 0
      if (since !== playingSince) {
        playingSince = since
        songsChanged.tell()
      }
      if (views === null && alone.settle(now)) gamesChanged.tell()
    },
  }
}
