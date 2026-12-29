/** Shared by the browser, the local server and the Cloudflare worker. No imports, no DOM. */

/**
 * Goes up whenever the bytes in wire.ts change. A page and a server that disagree leave each other alone.
 * Not for something new that a page says it knows when it connects, is only sent if it does, and only uses once the server has offered it, as with voice.
 */
export const VERSION = 6

/** Emotes are indexes into this list; there is room for 15 in wire.ts. The only free text anywhere is chat and the names people type, and that goes through manners.ts. */
export const EMOTES = ['wave', 'dance', 'sit', 'clap', 'point', 'cry', 'laugh', 'facepalm', 'high five', 'sleep', 'shuffle', 'kuthu'] as const

/**
 * Everyone has a made-up name, an index into these lists, and nobody else on the campus has the same one: that number is who they are to
 * everything else. Whatever they type for themselves is a label beside it, and is shown instead; see names.ts.
 */
export const NAME_FIRST = [
  'sleepy', 'late', 'lost', 'caffeinated', 'proxy', 'backlog', 'topper', 'lastbench', 'hungry', 'debugging',
  'monsoon', 'sunburnt', 'placed', 'bunking', 'overslept', 'wandering', 'curious', 'quiet', 'dancing', 'cycling',
] as const
export const NAME_SECOND = [
  'fresher', 'senior', 'alum', 'crow', 'egret', 'squirrel', 'coder', 'goalie', 'spinner', 'librarian',
  'dosa', 'samosa', 'chai', 'tumbler', 'peacock', 'mongoose', 'bassist', 'debater', 'robot', 'poet',
] as const
export const LOOKS = 24

export const nameOf = (index: number) =>
  `${NAME_FIRST[index % NAME_FIRST.length]} ${NAME_SECOND[Math.floor(index / NAME_FIRST.length) % NAME_SECOND.length]}`
/** What to call someone: what they typed, or failing that the made-up name. */
export const shownName = (index: number, called = '') => called || nameOf(index)
/** The most a typed name can take up: twenty letters with three marks on each, in a script of three bytes a letter. */
export const CALLED_BYTES = 240
export const NAMES = NAME_FIRST.length * NAME_SECOND.length
/** A name someone would like, from an address or from storage. Null for anything that isn't in the lists. */
export const readName = (text: string | null | undefined) => (text && /^\d{1,3}$/.test(text) && Number(text) < NAMES ? Number(text) : null)

/** Ready-made lines, which work even when free chat is switched off. Only add to the end of any list here. */
export const CHAT_PHRASES = [
  'hi', 'attendance?', 'what is in the mess', 'bus at 4:30', 'rishabs?', 'chai?', 'come to the common room', 'which class now', 'bunk?',
  'one game of carrom', 'wait for me', 'nice', 'lol', 'sorry', 'bye',
] as const

export const NUDGES = ['wave back', 'clink', 'play together', 'race me', 'sit with me', 'high five', 'follow me'] as const

/**
 * Games for two to eight. `longest` is in milliseconds; a `timed` result is the milliseconds taken, checked against the
 * server's clock, and anything else is points.
 */
export const GAMES: readonly { name: string; fewest: number; most: number; longest: number; lowest: number; highest: number; timed: boolean; lowerWins: boolean }[] = [
  { name: 'tag', fewest: 2, most: 8, longest: 180_000, lowest: 0, highest: 180_000, timed: false, lowerWins: true },
  { name: 'foot race', fewest: 2, most: 8, longest: 240_000, lowest: 5000, highest: 240_000, timed: true, lowerWins: true },
  { name: 'cycle race', fewest: 2, most: 8, longest: 240_000, lowest: 5000, highest: 240_000, timed: true, lowerWins: true },
  { name: 'buggy race', fewest: 2, most: 8, longest: 240_000, lowest: 5000, highest: 240_000, timed: true, lowerWins: true },
  { name: 'hide and seek', fewest: 2, most: 8, longest: 300_000, lowest: 0, highest: 300_000, timed: false, lowerWins: false },
  { name: 'treasure hunt', fewest: 1, most: 8, longest: 600_000, lowest: 0, highest: 100, timed: false, lowerWins: false },
  { name: 'dance off', fewest: 2, most: 8, longest: 120_000, lowest: 0, highest: 1000, timed: false, lowerWins: false },
]

/** Where someone can be. People only see those in the same place; nobody is told anything about your own room. */
export const PLACES_TO_BE = ['campus', 'library', 'common room', 'my room'] as const
export const COMMON_ROOM = 2
export const MY_ROOM = 3
/** How far an ordinary voice carries, in metres. */
export const EARSHOT = 25

export const SHELVES = 16
export const SHELF_SIZE = 64
/** The shelves that stay in the common room: only written by people there, and only sent to them. */
export const COMMON_SHELVES = 5
/** Shelves 0 to 2: chess, carrom and table tennis. */
export const TABLES = 3

export const CHAT_MODES = ['on', 'phrases', 'off'] as const
export type ChatMode = (typeof CHAT_MODES)[number]
/** The SSN_CHAT setting. Anything unclear means the fallback, which should be the careful one wherever strangers are. */
export const readChatMode = (value: string | undefined, fallback: ChatMode): ChatMode => CHAT_MODES.find(mode => mode === value?.trim()) ?? fallback

/** The run boards. Times are in milliseconds and lower is better; points are higher is better. */
export const BOARDS = ['attendance', 'cricket', 'football', 'coffee'] as const
export type Board = (typeof BOARDS)[number]
/** `look` is a packed avatar; see avatar.ts. The boards are public and last all day, so `name` is only ever the made-up one. */
export type Score = { name: number; look: number; value: number }

/**
 * What a score has to look like to be believed. Anything outside is dropped without a word.
 * A semester is scaled to 1.5 km, which takes over 100 seconds flat out in a buggy; an over is worth 36 at most,
 * five shots 10, and there are twelve coffees.
 */
export const BELIEVABLE: Record<Board, { lowest: number; highest: number; lowerWins: boolean }> = {
  attendance: { lowest: 75_000, highest: 1_800_000, lowerWins: true },
  cricket: { lowest: 1, highest: 36, lowerWins: false },
  football: { lowest: 1, highest: 10, lowerWins: false },
  coffee: { lowest: 1, highest: 12, lowerWins: false },
}
export const believable = (board: Board, value: number) =>
  Number.isInteger(value) && value >= BELIEVABLE[board].lowest && value <= BELIEVABLE[board].highest

/** The walkable world. Matches the edges in ssn-world/index.ts. */
export const EDGES = { west: -990, east: 950, north: -440, south: 560 }
/** Index 0 is on foot; the rest are what you can ride. Only add to the end, and there is no room for more than four. The top speeds are at least those in ssn-world/walker.ts. */
export const RIDES = [null, 'cycle', 'buggy', 'scooter'] as const
export const TOP_SPEED = [10.5, 13, 15, 15]

/** Most people one campus will ever hold, and how many the lobby puts there itself. The rest is room for friends. */
export const SEATS = 32
export const FILL_TO = 28
/**
 * Most people from one address on one campus, private ones aside. A hostel shares one address, and the lobby fills a campus
 * with whoever comes: anything lower turns people away from where the lobby has just sent them. The last seats stay for others.
 */
export const PER_ADDRESS = FILL_TO
/** How many campuses that said no a page may name when it asks for another. */
export const AVOID_MOST = 8

/** Milliseconds between one visitor's updates, and between the room's. */
export const SEND_EVERY = 160
export const TICK_EVERY = 125
export const PING_EVERY = 12_000
/** The room looks for people who have gone quiet this often, and drops them the second time in a row. */
export const SWEEP_EVERY = 15_000
export const QUIET_SWEEPS = 2
/** Visitors say how many messages they have read this often; one who falls this far behind isn't reading. */
export const SEEN_EVERY = 64
export const UNREAD = 1000
/**
 * Instead of a name, in front of one of the common room's shelves: the answer to a write. Every one of them gets exactly one, in
 * the order they came: the same bytes back if they were taken, and otherwise what is really there.
 */
export const TAKEN = 0xfffe
export const REFUSED = 0xffff
/** In the same place: the player opposite wouldn't have the last move, and this is the board from before it. Not an answer to anything. */
export const UNDONE = 0xfffd
/** The largest message anyone may send, in bytes. */
export const LARGEST = 640
/** The same for the messages that set up a call, which carry more than anything else here. */
export const SIGNAL_LARGEST = 8192
/** Most people in the call on one campus. Every page there may be on the line to all of the others. */
export const VOICE_SEATS = 16
/** Why somebody isn't let into the call. */
export type NoVoice = 'full' | 'muted' | 'spent' | 'later' | 'down'
/** A score only counts from someone who has been here this long. */
export const SETTLE = 15_000

export const CLOSE = { replaced: 4001, noisy: 4008, full: 4010, gone: 4011, behind: 4013, version: 4015, busy: 4029 }

/** The campuses in a request that are worth passing on. */
export const readAvoid = (text: string | null) => (text ?? '').split(',').filter(code => CAMPUS_CODE.test(code)).slice(0, AVOID_MOST)

/** No vowels, so a code can never spell anything. */
const LETTERS = '23456789bcdfghjkmnpqrstvwxz'
export const CAMPUS_CODE = /^(?:[2-9bcdfghjkmnpqrstvwxz]{5}|[2-9bcdfghjkmnpqrstvwxz]{9})$/
/** Long codes are for friends: the lobby never hears of them, and there are too many to guess. */
export const isParty = (code: string) => code.length === 9

export function campusCode(random = Math.random, length = 5) {
  let code = ''
  for (let i = 0; i < length; i++) code += LETTERS[Math.floor(random() * LETTERS.length)]
  return code
}

/**
 * Where to go when the lobby doesn't answer: a few well-known campuses at first, so people still meet,
 * and twice as many to choose from each time one turns out to be full.
 */
export function spareCampus(attempt: number, random = Math.random) {
  const n = Math.floor(random() * 4 * 2 ** Math.min(attempt, 8))
  return `zz${LETTERS[Math.floor(n / LETTERS.length ** 2) % LETTERS.length]}${LETTERS[Math.floor(n / LETTERS.length) % LETTERS.length]}${LETTERS[n % LETTERS.length]}`
}
