import type { Social } from '../ssn-live/social'
import { isBot } from './games-round'
import { ACT, type Stunt } from './people-acts'
import type { Stage, System, Tag } from './stage'

/**
 * Punching and kicking a friend, the way a cartoon does it: they reel back, land on their behind, and get up again.
 * Whoever swings leaves a note on a shared shelf saying who it was meant for. Every page shows it, and only the page of whoever was hit moves them.
 */
export type Blow = 'punch' | 'kick'

/** The shelf the notes go on. The common room has 0 to 4, the games 8 to 14 and the festival 15. */
export const BLOW_SHELF = 5
const VERSION = 1
/** `lands` and `rest` are seconds from the start; `push` is metres a second, most of it gone in a quarter of a second. */
const BLOWS = {
  punch: { act: ACT.punch, reach: 2, lasts: 0.5, lands: 0.14, rest: 0.6, push: 6, floor: false, word: 'pow', did: 'punched' },
  kick: { act: ACT.kick, reach: 2.3, lasts: 0.65, lands: 0.2, rest: 1, push: 9.5, floor: true, word: 'oof', did: 'kicked' },
} as const
const KINDS = ['punch', 'kick'] as const
/** Others are seen a moment late, so somebody who was close enough on their own page may look further off on ours. */
const DOUBT = 2.5
/** Nobody is kept from walking away: after a hit this long passes before the next one moves them. */
const MERCY = 1.6
const ON_THE_FLOOR = 1.4
const SIT = 2
const FLINCH = 0.7

const pack = (kind: Blow, to: number, count: number) => new Uint8Array([VERSION, KINDS.indexOf(kind), to >> 8, to & 255, count & 255])
const unpack = (bytes: Uint8Array) => {
  const kind = KINDS[bytes[1]]
  return bytes.length === 5 && bytes[0] === VERSION && kind ? { kind, to: (bytes[2] << 8) | bytes[3] } : null
}

type Landing = { kind: Blow; from: number; to: number; at: number }
export type Blows = System & {
  /** Whoever is close enough and in front of you, or null. */
  readonly near: { readonly id: number; readonly name: string } | null
  hit: (kind: Blow) => void
}
export type BlowOptions = {
  social: () => Social | null
  /** In the middle of a game or a match: neither hitting nor being hit. */
  busy?: () => boolean
}

export function createBlows(stage: Stage, { social, busy = () => false }: BlowOptions): Blows {
  const { player, remotes, bus } = stage
  const stunts = (stage.stunts = new Map<number, Stunt>())
  let attached: Social | null = null
  let stops: (() => void)[] = []
  let me = 0
  /** Those who are not to be hit: they asked to be left alone, or we have muted them. */
  const spared = new Set<number>()
  /** We asked to be left alone ourselves. */
  let alone = false
  let near: Blows['near'] = null
  let rested = 0
  let count = 0
  let safe = 0
  /** When they get up by themselves, and which sitting down that belongs to. */
  let floor = { down: 0, up: 0, sat: -1 }
  const landings: Landing[] = []
  const words: { tag: Tag; until: number }[] = []

  const learn = () => {
    spared.clear()
    me = 0
    alone = false
    for (const person of attached?.people() ?? []) {
      if (person.me) [me, alone] = [person.id, person.closed]
      if (person.closed || attached?.isMuted(person.ref)) spared.add(person.id)
    }
  }
  const attach = () => {
    const next = social()
    if (next === attached) return
    for (const stop of stops) stop()
    attached = next
    stops = next ? [next.onPeople(learn), next.onShelf(hear)] : []
    learn()
  }
  const hear = (key: number, bytes: Uint8Array, from: number) => {
    // What was there before we came is somebody else's old quarrel.
    if (key !== BLOW_SHELF || from <= 0) return
    const note = unpack(bytes)
    if (!note || attached?.isMuted(attached.people().find(({ id }) => id === from)?.ref)) return
    strike(note.kind, from, note.to)
  }

  /** The swing, on whichever body it is. `from` is 0 for our own. */
  const strike = (kind: Blow, from: number, to: number) => {
    const { act, lasts, lands } = BLOWS[kind]
    stunts.set(from, { act, at: stage.time, lasts })
    if (to) landings.push({ kind, from, to, at: stage.time + lands })
  }
  const placeOf = (id: number) => (id === 0 ? player.position : remotes.get(id)?.position ?? null)
  const nameOf = (id: number) => remotes.get(id)?.name ?? 'somebody'
  const able = () => player.enabled && !player.riding && !player.seated && !busy()

  const land = ({ kind, from, to }: Landing) => {
    const blow = BLOWS[kind]
    const mine = to === me
    const [victim, other] = [placeOf(mine ? 0 : to), placeOf(from)]
    if (!victim || !other) return
    const [dx, dz] = [victim.x - other.x, victim.z - other.z]
    const away = Math.hypot(dx, dz)
    if (away > blow.reach + DOUBT) return
    if (mine) {
      if (!able() || alone || stage.time < safe) return
      safe = stage.time + MERCY
      const push = blow.push / (away || 1)
      player.shove?.(dx * push, dz * push)
      if (blow.floor) floor = { down: stage.time + 0.3, up: 0, sat: -1 }
      bus.emit('say', { text: `${nameOf(from)} ${blow.did} you` })
    }
    stunts.set(mine ? 0 : to, { act: ACT.ouch, at: stage.time, lasts: FLINCH })
    const at = victim.clone()
    at.y += 2.05
    words.push({ tag: { text: blow.word, at, kind: 'goal', reach: 30 }, until: stage.time + 0.8 })
    bus.emit('hit', { at: at.clone(), kind })
  }

  const look = () => {
    near = null
    if (!able() || player.lift > 0.3) return
    const [fx, fz] = [-Math.sin(player.yaw), -Math.cos(player.yaw)]
    let least: number = BLOWS.kick.reach
    for (const { id, name, position, riding } of remotes.values()) {
      if (riding || stage.passengers?.has(id) || isBot(id) || spared.has(id)) continue
      const [dx, dz] = [position.x - player.position.x, position.z - player.position.z]
      const away = Math.hypot(dx, dz)
      // Right on top of each other there is no in front.
      if (away >= least || Math.abs(position.y - player.position.y) > 1.2 || (away > 0.5 && (dx * fx + dz * fz) / away < 0.3)) continue
      least = away
      near = { id, name }
    }
  }

  const getUp = () => {
    const { time } = stage
    if (floor.down && time >= floor.down) {
      floor.down = 0
      if (!able()) return
      player.emote = SIT
      player.emoteAt = floor.sat = time
      floor.up = time + ON_THE_FLOOR
    }
    if (!floor.up || time < floor.up) return
    if (player.emote === SIT && player.emoteAt === floor.sat) player.emote = -1
    floor.up = 0
  }

  return {
    get near() {
      return near
    },
    hit(kind) {
      const { time } = stage
      if (time < rested) return
      if (!able()) return void (player.riding && bus.emit('say', { text: 'both hands on the handlebars' }))
      const blow = BLOWS[kind]
      rested = time + blow.rest
      look()
      const to = near
      const at = to && remotes.get(to.id)?.position
      if (at) player.faceTo?.(Math.atan2(player.position.x - at.x, player.position.z - at.z))
      if (player.emote >= 0) player.emote = -1
      player.shove?.(-Math.sin(player.yaw) * 1.6, -Math.cos(player.yaw) * 1.6)
      strike(kind, 0, to?.id ?? 0)
      if (attached?.together) attached.setShelf(BLOW_SHELF, pack(kind, to?.id ?? 0, ++count))
      if (to) bus.emit('say', { text: `you ${blow.did} ${to.name}` })
    },
    update() {
      attach()
      const { time } = stage
      look()
      for (let i = landings.length - 1; i >= 0; i--) if (time >= landings[i].at) land(...(landings.splice(i, 1) as [Landing]))
      getUp()
      for (const [id, { at, lasts }] of stunts) if (time > at + lasts) stunts.delete(id)
      for (let i = words.length - 1; i >= 0; i--) {
        if (time > words[i].until) words.splice(i, 1)
        else {
          words[i].tag.at.y += 0.008
          stage.tags.push(words[i].tag)
        }
      }
    },
    dispose() {
      for (const stop of stops) stop()
      delete stage.stunts
    },
  }
}
