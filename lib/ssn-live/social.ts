import type { Avatar } from './avatar'
import type { NoVoice } from './protocol'
import type { Pass } from './wire'

/** What the page and the world can ask of the live connection beyond moving about. Implemented in client.ts. */

export type Where = 'campus' | 'library' | 'common room' | 'my room'

export type Person = {
  /** The same number as Remote.id in stage.remotes. */
  id: number
  /** What to show: the name they typed, or a made-up one. */
  name: string
  /** Theirs for as long as the campus lasts, whatever they are called. `id` can pass to somebody else. 0 for you when alone. */
  ref: number
  /** They typed it themselves, so it can be reported. */
  typed?: boolean
  avatar: Avatar
  /** Zeros for anyone in their own room, anyone you have muted, and anyone who hasn't said where they stand yet. */
  at: { x: number; z: number }
  /** Only for somebody you have muted: where they stand all the same. For the seats at the tables, which stay taken whether or not you care to see who has them. */
  stands?: { x: number; z: number }
  where: Where
  me: boolean
  /** They would rather nobody hopped over to them. */
  closed: boolean
}

export type Line = {
  id: number
  from: number
  name: string
  text: string
  /** 'near' reaches people within earshot, 'all' everyone on this campus. */
  reach: 'near' | 'all'
  /** Server clock, milliseconds. */
  at: number
  /** Person.ref of whoever said it. Missing on your own lines when alone. */
  ref?: number
  mine?: boolean
}

/** Songs travel as Apple track ids only; titles, pictures and previews are looked up by each page. */
export type Queued = { track: number; by: string; votes: number; mine: boolean; /** You have voted for it. */ voted?: boolean }
export type Jukebox = {
  playing: { track: number; by: string; startedAt: number } | null
  queue: Queued[]
  skips: number
  skipsNeeded: number
}

/** A small game between people on one campus. What the bytes in `tellGame` mean is up to the game. */
export type Game = {
  id: number
  /** Index into GAMES in protocol.ts. */
  kind: number
  /** The same number for every player, for choosing a course, who is it, or where things are hidden. */
  seed: number
  phase: 'open' | 'countdown' | 'running' | 'done'
  /** Server clock, milliseconds. 0 while open. */
  startsAt: number
  endsAt: number
  /** Whoever has been in it longest, who can start it. A Person.id. */
  host: number
  /** Best first once there are results. `away` means their connection dropped; their place is kept for 20 seconds. */
  players: { id: number; name: string; me: boolean; away: boolean; result: number | null }[]
}

export type Sent = 'sent' | 'too fast' | 'not allowed' | 'muted' | 'alone'

/** The campus's part in people talking out loud: who is in the call, and a way to reach them. The call itself is in voice.ts. */
export type VoiceLine = {
  /** Everyone in the call, by Person.ref, or null where there is no voice. */
  readonly talkers: readonly number[] | null
  /** Goes up with every new connection to a campus, which knows nothing of the last one. */
  readonly visit: number
  onChange(listener: () => void): () => void
  /** Into the call or out of it. The answer to the first is a pass, or why not. */
  set(on: boolean): void
  /** Whether our mic is on, for the meter. Only once in the call. */
  mic(on: boolean): void
  onPass(listener: (pass: Pass | null, no: NoVoice) => void): () => void
  /** To one other person in the call, by Person.ref. */
  signal(ref: number, text: string): void
  onSignal(listener: (ref: number, text: string) => void): () => void
}

export type Social = {
  /** False when playing solo. Everything below still works then, with only you in it. */
  readonly together: boolean
  /** Milliseconds on the server's clock, so that everyone hears the same moment of a song. */
  now(): number
  people(): Person[]
  onPeople(listener: () => void): () => void

  setAvatar(avatar: Avatar): void
  setWhere(where: Where): void
  setClosed(closed: boolean): void

  /** What the owner allows: free text, only the lines in CHAT_PHRASES, or nothing. */
  readonly chat: 'on' | 'phrases' | 'off'
  say(text: string, reach: Line['reach']): Sent
  lines(): readonly Line[]
  onLine(listener: (line: Line) => void): () => void
  /** Hides someone for you only, until you leave. By Person.ref, so it stays with the person, whatever they call themselves next. */
  mute(ref: number): void
  isMuted(ref: number | undefined): boolean
  /** The names of everyone you have muted, as they are now. */
  muted(): string[]
  /** Hides them, whatever happens, and says whether the report went out: 'too fast' after several in a row, 'alone' when nobody could be reached. It may be asked again. */
  report(line: Line): Sent
  readonly voice: VoiceLine
  /** The same for the name they typed, or for what they say in the call. 'not allowed' once they have left, or have neither. */
  reportName(ref: number): Sent

  jukebox(): Jukebox
  onJukebox(listener: () => void): () => void
  addSong(track: number): Sent
  voteSong(track: number): Sent
  voteSkip(): Sent
  /** Takes back a song you asked for that hasn't played yet. */
  removeSong(track: number): Sent
  /** Whether you can hear the jukebox. Only listeners count towards skipping a song. True until you say otherwise. */
  setListening(listening: boolean): void

  /** A private campus for friends: a link that puts everyone who opens it in the same place. `by` in it is your Person.id, so they can be brought to you. */
  party(): { code: string; link: string; private: boolean }
  /** Gives the link once you are there, or '' if the server can't be reached. */
  startParty(): Promise<string>
  /** Back among strangers. */
  leaveParty(): void

  /** Small shared moments: a game invitation, a clink, a wave back. Kinds are listed in protocol.ts. */
  nudge(id: number, kind: number): Sent
  onNudge(listener: (from: Person, kind: number) => void): () => void

  /**
   * Small notes everybody on this campus shares, such as a chess board. Keys 0 to 15, at most 64 bytes, last writer wins.
   * Keys 0 to 2 are the tables: the server only takes them from whoever is sitting there, and gives anyone else the true one back.
   */
  shelf(key: number): Uint8Array | null
  setShelf(key: number, bytes: Uint8Array): Sent
  /** `from` is Person.id, 0 for what was already there when you arrived, or -1 for what is really there when that isn't what you wrote. Your own writes are not echoed. */
  onShelf(listener: (key: number, bytes: Uint8Array, from: number) => void): () => void

  games(): readonly Game[]
  onGames(listener: () => void): () => void
  openGame(kind: number): Sent
  joinGame(id: number): Sent
  leaveGame(): void
  /** The host only. Everyone's countdown ends at `startsAt`. */
  startGame(): Sent
  /** 1 to 16 bytes to the other players, up to 5 a second. */
  tellGame(bytes: Uint8Array): Sent
  onGameTold(listener: (from: Person, bytes: Uint8Array) => void): () => void
  /** Your result: milliseconds for a timed game, points for the rest. One each. */
  finishGame(value: number): Sent
}
