import { unpackAvatar } from '../../lib/ssn-live/avatar'
import type { Line, Person, Social } from '../../lib/ssn-live/social'

/** A pretend server: everyone it hands out a `Social` to is on the same campus. */
export function pretendCampus() {
  type Seat = { person: Person; heard: Set<(line: Line) => void>; shelved: Set<(key: number, bytes: Uint8Array, from: number) => void> }
  const seats = new Map<number, Seat>()
  const shelf = new Map<number, Uint8Array>()
  const lines: Line[] = []
  /** Nothing like an id, so that one taken for the other shows. */
  const refOf = (id: number) => id * 1000
  const join = (id: number, name: string): Social & { person: Person; leave: () => void } => {
    const seat: Seat = { person: { id, ref: refOf(id), name, avatar: unpackAvatar(1), at: { x: 1, z: 1 }, where: 'campus', me: false, closed: false }, heard: new Set(), shelved: new Set() }
    seats.set(id, seat)
    const muted = new Map<number, string>()
    const none = () => () => {}
    return {
      person: seat.person, leave: () => void seats.delete(id),
      together: true, chat: 'on', now: Date.now,
      people: () => [...seats.values()].map(({ person }) => ({ ...person, me: person.id === id })),
      onPeople: none, setAvatar() {}, setClosed(closed) { seat.person.closed = closed },
      setWhere(where) {
        seat.person.where = where
        if (where === 'common room') for (const [key, bytes] of shelf) seat.shelved.forEach(listener => listener(key, bytes, 0))
      },
      say(text, reach) {
        const line = { id: lines.length + 1, from: id, ref: refOf(id), name, text, reach, at: Date.now() }
        lines.push(line)
        for (const { heard, person } of seats.values()) heard.forEach(listener => listener({ ...line, mine: person.id === id }))
        return 'sent'
      },
      lines: () => lines, onLine: listener => (seat.heard.add(listener), () => void seat.heard.delete(listener)),
      mute: ref => void muted.set(ref, [...seats.values()].find(({ person }) => person.ref === ref)?.person.name ?? ''), isMuted: ref => ref !== undefined && muted.has(ref), muted: () => [...muted.values()], report: () => 'sent', reportName: () => 'sent', jukebox: () => ({ playing: null, queue: [], skips: 0, skipsNeeded: 1 }), onJukebox: none,
      addSong: () => 'sent', voteSong: () => 'sent', voteSkip: () => 'sent', removeSong: () => 'sent', setListening() {},
      party: () => ({ code: '', link: '', private: false }), startParty: async () => '', leaveParty() {},
      nudge: () => 'sent', onNudge: none,
      shelf: key => shelf.get(key) ?? null,
      setShelf(key, bytes) {
        shelf.set(key, bytes)
        for (const [other, { shelved, person }] of seats) if (other !== id && person.where === 'common room') shelved.forEach(listener => listener(key, bytes, id))
        return 'sent'
      },
      onShelf: listener => (seat.shelved.add(listener), () => void seat.shelved.delete(listener)),
      voice: { talkers: null, visit: 0, onChange: none, set() {}, mic() {}, onPass: none, signal() {}, onSignal: none },
      games: () => [], onGames: none, openGame: () => 'sent', joinGame: () => 'sent', leaveGame() {}, startGame: () => 'sent', tellGame: () => 'sent', onGameTold: none, finishGame: () => 'sent',
    }
  }
  return { join, shelf }
}
