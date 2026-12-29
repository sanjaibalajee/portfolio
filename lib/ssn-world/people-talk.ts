import type { DayKind } from './people-day'

/**
 * Who is talking: people on the move, a knot of friends, two on a bench, a group on the steps, and so on. The later ones
 * belong to the hour: copying a record before class, waiting outside a lab, the xerox queue, the corner where a class is
 * being missed, the last tea of the night, a call home, the marks on the notice board, a match at the ground, the minutes
 * before an exam and after it, a Sunday on the grass, the mess queue.
 */
export type Mood = 'walk' | 'knot' | 'pair' | 'friends' | 'queue' | 'bus' | 'eat' | 'guard' | 'copy' | 'lab' | 'xerox' | 'bunk' | 'tea' | 'call' | 'board' | 'match' | 'cram' | 'after' | 'lazy' | 'messq'

/** A line, and the hours of the day it can be said in. No hours means any time. After a slash is what somebody beside them says back. */
type Line = [text: string, from?: number, to?: number]

const LINES: Record<Mood, Line[]> = {
  walk: [
    ['it is too early for this', 5.3, 7.4], ['two rounds, then breakfast / one round, then breakfast', 5.3, 7.4],
    ['did he take attendance / twice', 7.4, 16.5], ['which hall / follow the one who is running', 7.4, 16], ['which day order is it / the one with the lab', 7.4, 10],
    ['the bus came on time today / so the one day you missed it', 7.4, 9.5], ['the last bench is full / come early for once', 8, 9],
    ['i have not printed the record / nobody has printed the record', 7.4, 12], ['attendance is at 74.6 / round it off. you are an engineer', 9, 17],
    ['give me proxy / i am also not going', 9, 15.5], ['when are internals / they were yesterday', 8, 18], ['he said it is not in the syllabus / so it is coming', 9, 18],
    ['what event is the od for / od is the event', 9, 16], ['surprise test. nobody was surprised', 9, 16], ['the wifi only works near the stairs', 9, 22],
    ['who has the lab manual / whoever had it last year', 9, 15], ['mess or outside / how much do you have', 12, 13.6], ['what is in the mess / go with a calm mind', 12, 14],
    ['are you going home this weekend / my clothes are', 15, 20], ['due at midnight. so, eleven fifty', 17, 23], ['from tomorrow i am serious / noted', 16, 23],
    ['the mess closes in ten minutes / walk like it is five', 20.4, 21],
  ],
  knot: [
    ['send it in the group / the one with sir or without sir'], ['who is doing the ppt / who is doing the project', 8, 22], ['the project works / on his laptop', 9, 22],
    ['split it four ways / i had one vada'], ['placement talk at three / is there food', 10, 15], ['one week left. relax / it was one week last week'],
    ['guide wants to see progress / show the old one in a new font', 9, 18], ['is it compulsory / they are taking attendance', 9, 17], ['they will ask the derivation / i will ask for water', 9, 18],
  ],
  pair: [
    ['five more minutes', 19.5, 19.92], ['you said that an hour ago', 17.5, 20], ['one bite / that was half'], ['no, you pick / i picked last time'], ['is this our bench now', 16.5, 20],
    ['that is my earphone'], ['i was listening / what did i say'], ['you have class at nine / so do you', 19, 21.5], ['it is not that late / it is dark', 18.8, 20.5], ['show me / it is nothing'],
  ],
  friends: [
    ['play the one song you know / he is playing it'], ['whose turn is it / yours. for ten minutes now'], ['unit three is not coming / unit three is definitely coming'],
    ['explain it like i missed the class / you missed the class'], ['that is not a rule / it is a hostel rule'], ['sing properly or do not sing'], ['does anybody know the second verse'],
  ],
  queue: [
    ['one samosa. no, two'], ['is this line moving / this is not the line'], ['the payment is not going through / stand near the tree'], ['no change / take a toffee'],
    ['what is over already / ask what is left', 16, 21], ['pay for mine, i will send it / he will not send it'],
  ],
  bus: [['which route is this / get in, we will know'], ['save me a window seat / i am standing'], ['that one is full / that one is always full'], ['wake me at my stop / i also sleep'], ['where is the driver / finishing his tea']],
  eat: [['this was cheaper in first year'], ['there is no such thing as too much chutney'], ['i am not hungry / then leave my plate'], ['one more, then class / class got over', 9, 16]],
  copy: [
    ['change the values a little / now the graph goes backwards'], ['do not copy the mistake also / which one is the mistake'], ['whose record is this originally / somebody who passed out'],
    ['we did six experiments in one day / we are very hard-working'], ['just the readings. i will write my own inference'], ['your handwriting is the real problem'], ['is the index signed / what index'],
  ],
  lab: [
    ['what do they ask in the viva / name and roll number, if we are lucky'], ['it should be a curve / we got a straight line'], ['is this one working / do not touch it. that is why'],
    ['which batch is first / the other batch'], ['record submission is today / it was always today'], ['where is your coat / you are wearing it'],
  ],
  xerox: [
    ['whose original is this / that is also a xerox'], ['this page is fully black / that is the diagram'], ['anna, submission is in ten minutes / everybody says ten minutes'],
    ['which pages / all the pages'], ['spiral binding takes ten minutes / he said that before lunch', 13, 17],
  ],
  bunk: [
    ['if anyone asks, we were in the library / which one is the library'], ['who gave proxy for us / i thought you asked him'], ['technically this is self study'],
    ['one more hour and it is lunch anyway', 10.5, 12.4], ['he takes attendance at the end / you are telling me now'],
  ],
  tea: [
    ['one tea, then we study / we said that at ten', 22.3, 24], ['one tea, then we study / we said that at ten', 0, 2.2], ['i will start at twelve. sharp', 21, 23.9], ['i will start at twelve / it is past twelve', 0, 2.2],
    ['how many units have you finished / i have finished the index'], ['whose turn to pay / the one who is suddenly on a call'], ['anything left to eat / bun. only bun'], ['rounds in ten minutes / one more tea then', 21, 24],
  ],
  call: [['yes ma. i ate'], ['what did i eat. rice'], ['i am in the room only'], ['exam was okay. okay means okay'], ['i will come this weekend. only one bag of clothes'], ['hello. hello. can you hear me. i can hear you']],
  board: [
    ['is my number there / that is the electrician\'s number'], ['forty / that is the page number'], ['class average is twenty two / you are welcome'],
    ['they have put the marks / then why are you smiling'], ['what is that below seventy five list / that is us'],
  ],
  match: [
    ['he is not out / it is his bat'], ['last ball / it has been the last ball since five', 17.3, 19], ['one pitch, one hand. out / that is not a rule here'], ['the ball is on the roof / whose turn is it to climb'],
    ['bad light / i can see it perfectly', 18.1, 19.5], ['are you playing or watching / fielding'],
  ],
  cram: [
    ['which unit did you leave / which unit did you study'], ['where is my hall ticket / in your hand'], ['two units fully. three units emotionally'], ['what is the full form / write it confidently'],
    ['who has a spare pen / i came to ask you'], ['do not tell me anything new now'], ['part a is from the question bank / they changed the question bank'],
  ],
  after: [
    ['do not discuss / what did you get for the second one'], ['why did you take extra sheets / confidence'], ['that was out of syllabus / it was the first page'], ['i wrote the question again, neatly'],
    ['pass is pass'], ['lunch first. grief later'],
  ],
  lazy: [
    ['wake me for lunch / it is lunch', 12, 14], ['weekend is for washing clothes / next weekend'], ['i will study after this / you are lying down'], ['breakfast is over / i was there in spirit', 9.5, 11.5],
    ['my mother asked what i am doing / say research'], ['one match. then one more'],
  ],
  messq: [['what is it today / yellow'], ['is there curd / there is always curd'], ['they ran out of the good one / there was a good one'], ['two appalams. be fair'], ['hold my place / you said that yesterday']],
  guard: [['id card'], ['id card is for wearing. not for carrying'], ['slowly, slowly'], ['visitors, sign the register', 6, 20], ['quiet night', 21, 24], ['quiet night', 0, 5.3]],
}

const WET: Line[] = [
  ['it was sunny ten minutes ago'], ['my umbrella is in the hostel / so is mine'], ['is it leave tomorrow / the collector is still deciding', 15, 24], ['share / it is a one person umbrella'], ['class will still happen', 7.4, 16],
]

/** What people on the move say when there are no classes to talk about. A Saturday counts, so nobody says which day it is. */
const HOLIDAY: Line[] = [
  ['two rounds, then breakfast / breakfast, then sleep', 5.3, 9], ['outing or sleep / sleep, then outing, then sleep', 8, 15], ['who booked the court / the seniors. always', 6, 19],
  ['why is there an assignment on a holiday / it was given last week', 9, 22], ['i slept through breakfast / and lunch', 14, 18], ['where is the ball / on the roof, since last week', 15, 18.5], ['monday is coming / do not say it', 18, 24],
]
const EXAM: Line[] = [
  ['which hall / the one where the fan does not work', 8, 9.8], ['do not talk to me. i am holding it all in', 8, 9.8], ['just read unit five / all of it', 5.3, 9.8],
  ['what is tomorrow / do not use that word', 12.3, 20], ['two days gap / so one day of sleep', 12.3, 20], ['i will sleep for twenty minutes / see you tomorrow', 13.5, 22],
  ['the library is full / then we tried', 14, 21.6], ['wake me at four / you wake me at four', 21, 24], ['wake me at four / you wake me at four', 0, 2.2],
]
/** The board on an exam morning. */
const SEATING: Line[] = [['seating is on the board / which board', 7, 9.8], ['they put me in the first bench / sit proudly'], ['who is next to me / somebody from civil. relax'], ['is my number there / that is the electrician\'s number']]

/** Things that happen at a moment, rather than whenever: the ones missing class see somebody coming, and see who it is. */
export const CUES = { sir: 'is that sir', relief: 'false alarm. deal' } as const

/** What the player can do that gets talked about. */
export type Doing = 'run' | 'late' | 'stand' | 'wave' | 'dance' | 'cycle' | 'scooter'
export const REMARKS: Record<Doing, string> = {
  run: 'first year', late: 'run. they have not closed the door', stand: 'do we know them / act like we do', wave: 'who is that / no idea. wave back',
  dance: 'please tell me somebody is recording', cycle: 'bell. use the bell', scooter: 'helmet',
}

/** Which list a mood draws on, on this kind of day and at this hour. */
function listFor(mood: Mood, hour: number, kind: DayKind): Line[] {
  if (kind === 'holiday') return mood === 'walk' ? HOLIDAY : mood === 'knot' ? LINES.lazy : LINES[mood]
  if (kind === 'exam') return mood === 'walk' ? EXAM : mood === 'board' ? SEATING : mood === 'knot' ? (hour >= 12.3 && hour < 14.5 ? LINES.after : LINES.cram) : LINES[mood]
  return LINES[mood]
}

/** The two halves of a line: what is said, and what somebody says back, if anybody does. */
export const halves = (text: string) => text.split(' / ')

/**
 * Something for somebody to say, fitting who they are with, the hour, the weather and the kind of day. `roll` is any
 * number from 0 to 1. Nothing in `said` is said again: when a place has run out of things to say it goes quiet.
 * Somebody on their own is not given a line that needs an answer.
 */
export function smallTalk(mood: Mood, hour: number, rain: number, roll: number, kind: DayKind = 'working', said?: ReadonlySet<string>, alone = false) {
  const wet = rain > 0.3 && mood !== 'guard' && mood !== 'call' && (roll * 7) % 1 < 0.55
  const lines = (wet ? WET : listFor(mood, hour, kind)).filter(([text, from = 0, to = 24]) => hour >= from && hour < to && !said?.has(text) && !(alone && text.includes(' / ')))
  if (!lines.length) return ''
  return lines[Math.min(lines.length - 1, Math.floor(roll * lines.length))][0]
}

/** Every line there is, for checking them all at once. */
export const everyLine = () => [...[...Object.values(LINES).flat(), ...WET, ...HOLIDAY, ...EXAM, ...SEATING].map(([text]) => text), ...Object.values(CUES), ...Object.values(REMARKS)].flatMap(halves)
