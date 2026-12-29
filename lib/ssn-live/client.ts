import { isComputer } from '../ssn-world/sound-away'
import * as THREE from 'three'
import { indoors } from '../ssn-world/interior-room'
import { saveCalled, savedCalled, spare } from '../ssn-world/my-name'
import type { Remote, Stage, System } from '../ssn-world/stage'
import { Clock } from './clock'
import { createCompany, type Member } from './company'
import { take } from './limits'
import { readCalled } from './names'
import {
  AVOID_MOST, believable, BELIEVABLE, CAMPUS_CODE, campusCode, CLOSE, isParty, MY_ROOM, PING_EVERY, nameOf, readName, RIDES, SEEN_EVERY, SEND_EVERY, TICK_EVERY, SETTLE, shownName, spareCampus, VERSION,
  type Board, type Score,
} from './protocol'
import type { Social } from './social'
import { Track } from './track'
import { placeOf } from './whereabouts'
import { encodeName, encodeProbe, encodeScore, encodeSeen, encodeState, readServer, stillState, type Arrival, type FromServer, type Profile, type State } from './wire'

export type Live = System & {
  /** Everyone on campus, you included. */
  readonly online: number
  readonly status: 'off' | 'connecting' | 'on' | 'lost'
  /** This visitor's made-up name, as an index, what they typed instead, or '', and packed avatar. */
  readonly me: { name: number; called: string; look: number }
  /** The campus this visitor is on, for a link that brings friends to the same one. Empty until connected. */
  readonly campus: string
  submit: (board: Board, value: number) => void
  top: (board: Board) => Promise<Score[]>
  /** Who is here, chat, the jukebox, games and everything else people do together. */
  readonly social: Social
}

/** Others are drawn this far in the past, so there is usually an update on either side to move between. */
const BEHIND = 200
/** A tab left in the background this long gives up its place: a phone soon, but people at a computer look at something else and come back. */
const HIDDEN_FOR = 30_000
const HIDDEN_AT_A_DESK = 300_000
const hiddenFor = () => (isComputer() ? HIDDEN_AT_A_DESK : HIDDEN_FOR)
/** How often to check the line, how long it may be silent, and how long when there is reason to doubt it. */
const CHECK_EVERY = 4000
const SILENT_FOR = 20_000
const DOUBT_FOR = 4000
/** How long a new connection has to say hello. */
const HELLO_BY = 10_000
/** How long moving to another campus may take before we say it didn't work. */
const MOVE_BY = 12_000
/** How long to leave a server that speaks another version, or a page that can't connect at all. */
const MUCH_LATER = 300_000
/** How long to stay away when told that too many are arriving from here. The server counts by the minute. */
const BUSY_FOR = 60_000
/** A campus that said no may have room again after this. */
const REFUSED_FOR = 120_000
/** After this many refusals in a row the lobby isn't helping. */
const ENOUGH = 4
const PROBES = 5
const PROBE_AGAIN = 300_000
const NEWS_GAP = 25_000
const NEWS_GAP_BUSY = 60_000
const TOP_FRESH = 5000

const ARRIVALS = [
  (name: string) => `${name} just walked in`,
  (name: string) => `${name} is here. no id card`,
  (name: string) => `${name} turned up. better late`,
]
const BESTS: Record<Board, (name: string, value: number) => string> = {
  attendance: (name, value) => `${name} got to every class in ${(value / 1000).toFixed(1)}s. fastest today`,
  cricket: (name, value) => `${name} made ${value} off an over. best today`,
  football: (name, value) => `${name} is top of the football board with ${value}`,
  coffee: (name, value) => `${name} is on coffee number ${value}. nobody has had more today`,
}

type Other = Profile & { remote: Remote; track: Track; emote: number; member: Member }

/**
 * Runs after this long, not counting time the page spends stuck: on a slow phone the answer may already be here,
 * waiting for its turn behind us. Gives back a way to call it off.
 */
function patiently(ms: number, run: () => void) {
  const step = 500
  let left = ms
  let timer: ReturnType<typeof setTimeout>
  const wait = () => {
    left -= step
    timer = setTimeout(left > 0 ? wait : run, step)
  }
  wait()
  return () => clearTimeout(timer)
}

/** One per tab, so two windows are two people, but a reload is still you. */
function visitorKey(fresh = false) {
  const store = 'ssn-visitor'
  try {
    const kept = fresh ? null : sessionStorage.getItem(store)
    if (kept) return kept
  } catch {}
  const key = Array.from(crypto.getRandomValues(new Uint8Array(8)), byte => byte.toString(16).padStart(2, '0')).join('')
  try {
    sessionStorage.setItem(store, key)
  } catch {}
  return key
}

/** The name picked in the wardrobe, which keeps it in ssn-world/memory.ts. */
function wantedName() {
  try {
    return readName(localStorage.getItem('ssn-name'))
  } catch {
    return spare.name
  }
}

/** The one typed on the way in. It has been through the rules once already, but storage is anyone's to write in. */
function wantedCalled() {
  const text = savedCalled()
  if (text !== checked.text) checked = { text, called: readCalled(text).called }
  return checked.called
}
let checked = { text: '', called: '' }

/** The server's address, with an optional `?campus=` to land with friends. */
function readEndpoint(endpoint: string) {
  try {
    const url = new URL(endpoint)
    if (!/^(http|ws)s?:$/.test(url.protocol)) return null
    const campus = url.searchParams.get('campus') ?? ''
    const base = `${url.protocol.replace('ws', 'http')}//${url.host}${url.pathname.replace(/\/+$/, '')}`
    return { base, campus: CAMPUS_CODE.test(campus) ? campus : '' }
  } catch {
    return null
  }
}

/** Older browsers can't time a request out, so they just wait. */
const within = (ms: number) => (typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(ms) : undefined)

const isScore = (value: unknown): value is Score => {
  const score = value as Score | null
  return typeof score?.name === 'number' && typeof score.look === 'number' && typeof score.value === 'number'
}

/** Connects this visitor to everyone else. With no endpoint it does nothing and the world still works. */
export function createLive(stage: Stage, endpoint: string): Live {
  const server = readEndpoint(endpoint)
  const local = () => performance.now()
  const clock = new Clock(local, Date.now)
  if (server) stage.now = clock.now

  const { player, remotes, bus } = stage
  const others = new Map<number, Other>()
  let wish = wantedName()
  let wishAt = 0
  /** The same for what was typed. */
  let typed = wantedCalled()
  /** What the server has been asked to call us and hasn't answered yet. */
  let asking: string | null = null
  /** A little stricter than the server's, so that a name we ask for isn't lost. */
  const renames = { left: 3, at: local() }
  const me = { name: wish ?? 0, called: typed, look: 0 }
  const tops = new Map<Board, { at: number; scores: Promise<Score[]> }>()
  const waiting = new Map<Board, number>()
  /** Scores sent so recently that they may not have arrived. */
  const handed = new Map<Board, { value: number; at: number }>()
  let status: Live['status'] = server ? 'connecting' : 'off'
  let online = 1
  let campus = server?.campus ?? ''
  let invited = campus !== ''
  /** Waiting to hear whether we got to the campus we set out for. */
  let arrived: ((there: boolean) => void) | null = null
  /** The campus of the last hello. */
  let greetedOn = ''
  /** Campuses that said no, and when. */
  const refused = new Map<string, number>()
  /** How many of them in a row. */
  let refusals = 0
  /** Not before this. Coming back to the tab doesn't count as a reason. */
  let holdUntil = 0
  let key = visitorKey()
  let socket: WebSocket | null = null
  let slot = -1
  let joinedAt = 0
  let heardAt = 0
  let pingedAt = 0
  /** Since when there has been reason to think the line is dead. */
  let doubtedAt = 0
  let read = 0
  let failures = 0
  let disposed = false
  let retry: ReturnType<typeof setTimeout> | undefined
  let hiding: ReturnType<typeof setTimeout> | undefined
  let stopOpening = () => {}
  let stopDoubting = () => {}
  /** Goes up with every attempt, so answers meant for an earlier one are ignored. */
  let attempt = 0
  let newsAt = local()
  let probes = 0
  let probeAt = 0
  /** This device's clock minus the server's, plus the quickest trip here. */
  let lag = 0

  const sent = stillState()
  let sentAt = 0
  let sentAny = false
  let sentWhere = 0
  let emoteAt = -1
  const state = stillState()

  /** Someone else's trouble with a line of news shouldn't cost us the connection. */
  const tell = (text: string, own = false) => {
    try {
      if (own) bus.emit('say', { text, tone: 'good' })
      else bus.emit('news', { text })
    } catch (error) {
      console.warn(error)
    }
  }

  const send = (data: string | Uint8Array<ArrayBuffer>) => {
    if (socket?.readyState !== 1) return false
    socket.send(data)
    return true
  }

  const enter = (board: Board, value: number) => {
    const held = waiting.get(board)
    if (held === undefined || (BELIEVABLE[board].lowerWins ? value < held : value > held)) waiting.set(board, value)
  }

  // People

  const add = (arrival: Arrival, at: number, isNew: boolean) => {
    if (arrival.slot === slot) return
    const known = others.get(arrival.slot)
    if (known) remove(arrival.slot)
    const { called, look, where, closed, listening, ref, state: { emote, again } } = arrival
    const track = new Track()
    const id = arrival.name + 1
    const remote: Remote = {
      id, name: shownName(arrival.name, called), look, position: new THREE.Vector3(), yaw: 0, speed: 0, riding: null, emote: -1, emoteAt: stage.time - (isNew ? 0 : 60),
    }
    const other: Other = { remote, track, emote: emote | (again << 4), look, where, closed, listening, member: { id, called, ref, look, where, closed, listening, at: null } }
    others.set(arrival.slot, other)
    if (arrival.placed) {
      track.push(arrival.state, at - arrival.age)
      track.follow(at, 0)
      show(other)
    }
    if (!isNew || local() - newsAt < (online > 16 ? NEWS_GAP_BUSY : NEWS_GAP)) return
    newsAt = local()
    tell(ARRIVALS[id % ARRIVALS.length](remote.name))
  }

  const change = (other: Other, { look, where, closed, listening }: Profile) => {
    // Somewhere else has its own ground. They will say where they stand in a moment.
    if (where !== other.where) other.track = new Track()
    Object.assign(other, { look, where, closed, listening })
    Object.assign(other.member, { look, where, closed, listening, at: other.track.placed ? other.track.now : null })
    other.remote.look = look
    show(other)
  }

  /** Copies where someone has got to into what the rest of the world reads. */
  const show = (other: Other) => {
    const { remote, track } = other
    other.member.at = track.placed ? track.now : null
    if (track.lost || !track.placed || other.where !== company.where || other.where === MY_ROOM || company.isMuted(other.member.ref)) return void remotes.delete(remote.id)
    const { x, z, yaw, speed, lift, ride, emote, again } = track.now
    if (!remotes.has(remote.id)) remotes.set(remote.id, remote)
    remote.position.set(x, stage.ground.heightAt(x, z) + lift, z)
    remote.yaw = yaw
    remote.speed = speed
    remote.riding = RIDES[ride] as Remote['riding']
    remote.emote = emote - 1
    const mark = emote | (again << 4)
    if (mark !== other.emote) remote.emoteAt = stage.time
    other.emote = mark
  }

  const remove = (gone: number) => {
    const other = others.get(gone)
    if (!other) return
    if (remotes.get(other.remote.id) === other.remote) remotes.delete(other.remote.id)
    others.delete(gone)
  }

  const removeAll = () => {
    for (const gone of [...others.keys()]) remove(gone)
    online = 1
  }

  /** Says so when we aren't called what we asked for, or not any more. */
  const answered = (called: string, before: string) => {
    const [asked, name] = [asking, shownName(me.name, called)]
    asking = null
    if (asked === null && before && !called) {
      // Not to be brought back by the next visit.
      saveCalled((typed = ''))
      return tell(`a few people reported you, so you are ${name} again`, true)
    }
    if (!asked || called === asked) return
    const first = called.replace(/ \d+$/, '')
    tell(first !== called && asked.startsWith(first) ? `there is a ${asked} here already, so you are ${name}` : `that name didn't go through, so you are ${name} for now`, true)
  }

  const rename = (who: number, name: number, called: string) => {
    const other = others.get(who)
    if (who === slot) {
      const before = me.called
      Object.assign(me, { name, called })
      company.renamedMe()
      return answered(called, before)
    }
    if (!other) return
    const { remote } = other
    if (remotes.get(remote.id) === remote) remotes.delete(remote.id)
    other.remote = { ...remote, id: name + 1, name: shownName(name, called) }
    Object.assign(other.member, { id: name + 1, called })
    company.renamed(other.member)
    if (other.track.placed) show(other)
  }

  const ask = (name: number, called: string) => {
    asking = called
    send(encodeName(name, called))
  }

  /** Asks for a new name if another has been picked or typed. */
  const askForName = (atOnce = false) => {
    if (!atOnce && local() < wishAt) return
    wishAt = local() + 1000
    const [wanted, called] = [wantedName() ?? wish, wantedCalled()]
    if ((wanted === wish && called === typed) || (slot >= 0 && !take(renames, local(), 0.045, 3))) return
    // The one we wished for may have been taken, and we have got used to another.
    const name = wanted === wish || wanted === null ? me.name : wanted
    wish = wanted
    typed = called
    if (slot >= 0) return ask(name, called)
    Object.assign(me, { name, called })
    company.renamedMe()
  }

  const hear = (message: FromServer) => {
    if (message.type !== 'hello' && ++read % SEEN_EVERY === 0) send(encodeSeen(read))
    if (company.hear(message)) return
    switch (message.type) {
      case 'hello':
        stopOpening()
        removeAll()
        slot = message.slot
        read = 0
        me.name = message.name
        me.look = message.look
        online = message.online
        lag = heardAt - message.now
        joinedAt = heardAt
        status = 'on'
        sentAny = false
        refusals = 0
        holdUntil = 0
        invited = false
        probes = 0
        probeAt = 0
        clock.restart()
        // Before anything that would show us to the others.
        renames.left = 3
        asking = null
        me.called = typed = wantedCalled()
        if (typed && take(renames, local(), 0.045, 3)) ask(me.name, typed)
        else if (!typed && savedCalled()) {
          // They walked in before the page had its rules, and it wouldn't have passed.
          saveCalled('')
          tell(`that name didn't go through, so you are ${nameOf(me.name)} for now`, true)
        }
        company.greeted(message, campus === greetedOn)
        greetedOn = campus
        for (const person of message.people) add(person, message.now, false)
        arrived?.(true)
        company.peopleChanged()
        break
      case 'tick': {
        const trip = heardAt - message.now
        if (Math.abs(trip - lag) > 3000) {
          // The server's clock was put right, or this page was asleep. Start measuring again.
          lag = trip
          probes = 0
          probeAt = 0
          clock.restart()
        }
        lag = trip < lag ? trip : lag + (trip - lag) * 0.02
        online = message.online
        message.left.forEach(remove)
        for (const person of message.arrived) add(person, message.now, true)
        for (const profile of message.changed) {
          const other = others.get(profile.slot)
          if (other) change(other, profile)
        }
        for (const { slot: who, state: next, age } of message.moved) others.get(who)?.track.push(next, message.now - age)
        if (message.left.length + message.arrived.length + message.changed.length) company.peopleChanged()
        break
      }
      case 'clock':
        // Only the low 32 bits come back; the trip is far shorter than the 49 days they cover.
        clock.heard(message.now, heardAt - ((Math.round(heardAt) - message.stamp) >>> 0))
        break
      case 'best':
        tops.delete(message.board)
        if (message.slot === slot) tell('best on campus today', true)
        else tell(BESTS[message.board](shownName(message.name, message.called), message.value))
        break
      case 'renamed':
        rename(message.slot, message.name, message.called)
        break
      case 'bye':
        ended(message.code)
    }
  }

  // Connection

  const hidden = () => typeof document !== 'undefined' && document.hidden

  const drop = (next: Live['status']) => {
    attempt++
    clearTimeout(retry)
    stopOpening()
    stopDoubting()
    // Hand in again anything that may have been lost with the line. The boards don't mind hearing twice.
    for (const [board, { value, at }] of handed) if (local() - at < SILENT_FOR) enter(board, value)
    handed.clear()
    const old = socket
    socket = null
    slot = -1
    status = next
    removeAll()
    try {
      old?.close(1000)
    } catch {}
  }

  const tryAgain = (wait: number) => {
    drop('lost')
    // The page says when it is visible again. It also says when it is back online, but isn't always right.
    if (disposed || hidden()) return
    retry = setTimeout(connect, navigator.onLine === false ? Math.max(wait, 30_000) : wait)
  }

  /** Waits longer each time, and a different length for everyone, so a restart isn't met by a stampede. */
  const backOff = () => tryAgain(Math.min(60_000, 2000 * 2 ** Math.min(failures++, 6)) * (0.3 + Math.random() * 0.7))

  /** Told that too many are arriving from here: anyone in a hostel, on a bad evening. Asking again soon only makes it last. */
  const standBack = () => {
    const wait = BUSY_FOR * (0.5 + Math.random())
    holdUntil = local() + wait
    tryAgain(wait)
  }

  const isRefused = (code: string) => {
    for (const [each, at] of refused) if (local() - at > REFUSED_FOR) refused.delete(each)
    return refused.has(code)
  }

  /** Where to go, or null when told to wait. */
  const findCampus = async () => {
    if (!server) return ''
    // Forgets the old ones too.
    isRefused('')
    if (refusals < ENOUGH) try {
      const response = await fetch(`${server.base}/campus${refused.size ? `?not=${[...refused.keys()].join()}` : ''}`, { signal: within(2000) })
      if (response.status === 429) return null
      const { campus: found } = (await response.json()) as { campus?: unknown }
      if (typeof found === 'string' && CAMPUS_CODE.test(found) && !isRefused(found)) return found
    } catch {}
    let spare = spareCampus(failures)
    for (let tries = 0; isRefused(spare) && tries < 20; tries++) spare = spareCampus(failures + tries)
    return spare
  }

  const connect = async () => {
    if (!server) return
    const mine = ++attempt
    clearTimeout(retry)
    if (status !== 'lost') status = 'connecting'
    if (!campus) {
      const found = await findCampus()
      if (mine !== attempt || disposed) return
      if (found === null) return standBack()
      campus = found
    }
    // Going back to people who know us by a name, which may not be the one we first asked for.
    const asked = campus === greetedOn ? me.name : wish
    let current: WebSocket
    try {
      current = new WebSocket(`${server.base.replace(/^http/, 'ws')}/campus/${campus}?v=${VERSION}&voice=1&me=${key}${asked === null ? '' : `&name=${asked}`}`)
    } catch {
      // For example a plain address from a secure page.
      return tryAgain(MUCH_LATER)
    }
    socket = current
    heardAt = pingedAt = local()
    doubtedAt = 0
    stopOpening = patiently(HELLO_BY, () => socket === current && ended(0))
    current.binaryType = 'arraybuffer'
    current.onmessage = event => {
      if (socket !== current) return
      heardAt = local()
      // Null is a message from a newer server, or damaged. Either way there is nothing to do with it.
      const message = event.data instanceof ArrayBuffer && readServer(event.data)
      if (!message) return
      try {
        hear(message)
      } catch {
        ended(0)
      }
    }
    current.onclose = event => {
      if (socket === current) ended(event.code)
    }
  }

  const ended = (code: number) => {
    if (slot >= 0 && local() - joinedAt > 20_000) failures = 0
    if (code === CLOSE.replaced) key = visitorKey(true)
    if (code === CLOSE.version) return tryAgain(MUCH_LATER * (0.5 + Math.random()))
    if (code === CLOSE.busy) return standBack()
    if (code === CLOSE.full) {
      arrived?.(false)
      if (invited) tell(isParty(campus) ? 'the party is full. you are among strangers for now' : 'that campus is full. found you another')
      invited = false
      refused.delete(campus)
      refused.set(campus, local())
      if (refused.size > AVOID_MOST) refused.delete(refused.keys().next().value ?? '')
      refusals++
      campus = ''
      failures++
      return tryAgain(100 + Math.random() * 400 * failures)
    }
    // Go back to the same people, unless that campus seems to be the problem.
    if (failures >= 2 && !isParty(campus)) campus = ''
    backOff()
  }

  const ping = () => {
    pingedAt = local()
    send('ping')
  }

  const checkLine = () => {
    if (!socket || slot < 0) return
    if (socket.readyState > 1) return ended(0)
    if (doubtedAt > heardAt) return
    if (local() - heardAt > SILENT_FOR) return doubt()
    if (local() - pingedAt >= PING_EVERY - CHECK_EVERY / 2) ping()
  }
  const beat = server ? setInterval(checkLine, CHECK_EVERY) : undefined

  /** After a change of network or a nap, find out quickly whether anyone is still there. */
  const doubt = () => {
    doubtedAt = local()
    ping()
    stopDoubting()
    stopDoubting = patiently(DOUBT_FOR, () => doubtedAt > heardAt && ended(0))
  }

  /** Sets off for another campus. The rest of the world carries on meanwhile. */
  const move = (to: string) => {
    if (!server) return Promise.resolve(false)
    arrived?.(false)
    return new Promise<boolean>(resolve => {
      const stopWaiting = patiently(MOVE_BY, () => {
        arrived?.(false)
        // Someone who was told it didn't work shouldn't find themselves there later.
        campus = ''
        failures = 0
        backOff()
      })
      arrived = there => {
        stopWaiting()
        arrived = null
        resolve(there)
      }
      drop('lost')
      campus = to === 'party' ? campusCode(Math.random, 9) : to
      refused.delete(campus)
      invited = false
      failures = refusals = 0
      void connect()
    })
  }

  const company = createCompany({
    send, now: () => (server ? clock.now() : Date.now()), together: () => slot >= 0, name: () => me.name, called: () => me.called, position: () => player.position, place: () => placeOf(indoors.id), locate(afresh) {
      if (afresh) sentAny = false
      share(true)
    },
    doubt: () => doubt(),
    campus: () => (slot >= 0 ? campus : ''), move,
    *members() {
      for (const { member } of others.values()) yield member
    },
  })

  // Sending

  const transmit = (next: State) => {
    send(encodeState(next))
    Object.assign(sent, next)
    sentAt = local()
    sentAny = true
    sentWhere = company.where
  }

  /** Stand still for everyone else before going quiet. */
  const rest = () => {
    if (sentAny && slot >= 0 && sent.speed > 0 && sentWhere === company.where) transmit({ ...sent, speed: 0, lift: 0 })
  }

  const share = (atOnce = false) => {
    if (!atOnce && local() - sentAt < SEND_EVERY) return
    if (company.where === MY_ROOM) {
      // Whatever we do in there is our own business. Start afresh on the way out.
      sentAny = false
      return
    }
    if (!player.enabled) return rest()
    // Whatever was typed on the way in, before anyone sees us.
    if (!sentAny) askForName(true)
    if (player.emote >= 0 && player.emoteAt !== emoteAt) {
      emoteAt = player.emoteAt
      state.again = (state.again + 1) & 15
    }
    state.x = player.position.x
    state.z = player.position.z
    state.yaw = player.yaw
    state.speed = player.speed < 0.3 ? 0 : player.speed
    state.lift = player.lift
    state.ride = Math.max(0, RIDES.indexOf(player.riding))
    state.emote = player.emote + 1
    // Anywhere new, the others don't know where we stand until we say so.
    const changed = !sentAny || sentWhere !== company.where || Math.abs(state.x - sent.x) + Math.abs(state.z - sent.z) > 0.05 || Math.abs(state.yaw - sent.yaw) > 0.06 ||
      (state.speed === 0) !== (sent.speed === 0) || Math.abs(state.speed - sent.speed) > 1 || Math.abs(state.lift - sent.lift) > 0.08 ||
      state.ride !== sent.ride || state.emote !== sent.emote || state.again !== sent.again
    if (changed) transmit(state)
  }

  const askTheTime = () => {
    if (local() < probeAt) return
    probeAt = local() + (++probes < PROBES ? 350 : PROBE_AGAIN)
    send(encodeProbe(Math.round(local())))
  }

  const handIn = () => {
    if (!waiting.size || local() - joinedAt < SETTLE + 1500) return
    for (const [board, value] of waiting) {
      send(encodeScore(board, value))
      handed.set(board, { value, at: local() })
    }
    waiting.clear()
  }

  const readTop = async (board: Board): Promise<Score[]> => {
    if (!server) return []
    try {
      const response = await fetch(`${server.base}/boards/${board}`, { signal: within(4000) })
      const rows: unknown = response.ok ? await response.json() : []
      return Array.isArray(rows) ? rows.filter(isScore) : []
    } catch {
      return []
    }
  }

  // The page going away and coming back

  const wake = () => {
    clearTimeout(hiding)
    if (!server || disposed || hidden()) return
    if (socket) return doubt()
    failures = 0
    clearTimeout(retry)
    if (local() < holdUntil) retry = setTimeout(connect, holdUntil - local())
    else void connect()
  }
  const onVisibility = () => {
    if (!hidden()) return wake()
    rest()
    clearTimeout(hiding)
    hiding = setTimeout(onHidden, hiddenFor())
  }
  /** Somebody who is only listening to their friends is still here. */
  const onHidden = () => {
    if (company.talking) hiding = setTimeout(onHidden, hiddenFor())
    else onLeave()
  }
  const onLeave = () => server && drop('lost')
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility)
  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', onLeave)
    window.addEventListener('pageshow', wake)
    window.addEventListener('online', wake)
  }
  if (!hidden()) void connect()

  return {
    get online() {
      return online
    },
    get status() {
      return status
    },
    get campus() {
      return slot >= 0 ? campus : ''
    },
    me,
    social: company.social,
    submit(board, value) {
      const whole = Math.round(value)
      if (believable(board, whole)) enter(board, whole)
    },
    top(board) {
      const kept = tops.get(board)
      if (kept && local() - kept.at < TOP_FRESH) return kept.scores
      const scores = readTop(board)
      tops.set(board, { at: local(), scores })
      return scores
    },
    update(delta) {
      clock.update(delta)
      company.update()
      askForName()
      if (slot < 0) return
      // Whatever goes wrong here, the visitor keeps their campus and only loses the company.
      try {
        share()
        askTheTime()
        handIn()
        const at = local() - lag - BEHIND
        // The way here is known from the clock, and the way there takes about as long. In between it waits for the server's next round.
        const old = (BEHIND + TICK_EVERY / 2 + 2 * Math.max(0, Math.min(250, clock.now() - local() + lag))) / 1000
        for (const other of others.values()) {
          other.track.follow(at, delta)
          show(other)
          if (remotes.has(other.remote.id)) stage.foresee?.(other.remote, old, delta)
        }
      } catch {
        ended(0)
      }
    },
    dispose() {
      disposed = true
      arrived?.(false)
      clearInterval(beat)
      clearTimeout(hiding)
      drop('off')
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility)
      if (typeof window === 'undefined') return
      window.removeEventListener('pagehide', onLeave)
      window.removeEventListener('pageshow', wake)
      window.removeEventListener('online', wake)
    },
  }
}
