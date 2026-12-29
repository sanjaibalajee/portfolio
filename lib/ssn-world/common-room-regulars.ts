import { CARROM_SEATS, CHESS_SEATS, REST_SEATS } from './common-room-plan'

/** The people who are always in the common room, and what they have to say. No three.js, no DOM. */

export type Doing = 'play' | 'phone' | 'sleep' | 'read' | 'sip' | 'chat' | 'strum' | 'look'
export type Post = { x: number; z: number; yaw: number; seated: boolean; doing: Doing }
export type Regular = {
  role: 'chess' | 'carrom' | 'rest'
  /** Which student they are, for their clothes. */
  who: number
  /** Where they would like to be, best first. They always make way for people. */
  posts: Post[]
  /** What they come out with when nobody asked. */
  lines: string[]
}

const seat = ({ x, z, yaw }: { x: number; z: number; yaw: number }, doing: Doing): Post => ({ x, z, yaw, seated: true, doing })
const stand = (x: number, z: number, yaw: number, doing: Doing): Post => ({ x, z, yaw, seated: false, doing })

/** In order of how much they are missed when there isn't room for everyone. */
export const REGULARS: Regular[] = [
  {
    role: 'chess', who: 412, posts: [seat(CHESS_SEATS[1], 'play'), seat(CHESS_SEATS[0], 'play'), stand(-182.05, 177.5, 0.2, 'look')],
    lines: ['anyone for chess. i\'m quite bad', 'the horse thing moves in an l. i checked', 'i once drew with a tenth grader', 'your move. oh, nobody\'s there'],
  },
  {
    role: 'carrom', who: 87, posts: [seat(CARROM_SEATS[1], 'play'), seat(CARROM_SEATS[0], 'play'), stand(-175.6, 177.6, 1.2, 'look')],
    lines: ['one game. just one', 'who has the queen', 'the powder is finished. we use hope', 'physics lab, but fun'],
  },
  {
    role: 'rest', who: 233, posts: [seat(REST_SEATS[0], 'sleep'), seat(REST_SEATS[4], 'sleep')],
    lines: ['mm. present', 'five more minutes, sir', 'is it four thirty', 'i\'m listening. eyes closed'],
  },
  {
    role: 'rest', who: 159, posts: [seat(REST_SEATS[6], 'phone'), seat(REST_SEATS[3], 'phone'), stand(-181, 176.9, 0.6, 'phone')],
    lines: ['no signal in the best seat. always', 'he has typed for ten minutes', 'forwarded many times. must be true', 'the group has two hundred messages. all say ok'],
  },
  {
    role: 'rest', who: 305, posts: [stand(-177.05, 176.2, 0.5, 'sip'), stand(-175.6, 176.4, 0.9, 'sip')],
    lines: ['the water is cold. write that down', 'the tumbler is on a chain. there\'s a story', 'who put a tie on the dog', 'they said this was a store room'],
  },
  {
    role: 'rest', who: 516, posts: [seat(REST_SEATS[3], 'read'), seat(REST_SEATS[2], 'read')],
    lines: ['page four since lunch', 'this book was overdue in 2009', 'the hero is also late for a bus', 'unit five is not a unit. it\'s a threat'],
  },
  {
    role: 'rest', who: 78, posts: [stand(-175.7, 180.75, 2.75, 'look'), stand(-176.5, 180.85, 3.1, 'look')],
    lines: ['somebody pinned over my notice', 'cycle for sale. i know that cycle', 'this board is my newspaper'],
  },
  {
    role: 'rest', who: 641, posts: [stand(-177, 180.95, -2.8, 'chat'), stand(-174.6, 175.65, 2.2, 'chat')],
    lines: ['no, you hang up the notice', 'table tennis is just fast chess', 'the clock is right. everything else is late'],
  },
]

/** What a regular says back to somebody who is otherwise alone. Keys are the ready-made phrases. */
const ANSWERS: Record<string, string[]> = {
  hi: ['hi', 'ah, a person', 'sit, sit'],
  'attendance?': ['marked. for all of us', 'seventy four point nine'],
  'what is in the mess': ['yesterday', 'something yellow', 'hope, and curd rice'],
  'bus at 4:30': ['it\'s always 4:30 in here', 'run, then'],
  'rishabs?': ['if you\'re paying', 'get me one samosa'],
  'chai?': ['always', 'there\'s half a glass on the table. don\'t'],
  'come to the common room': ['we live here', 'where do you think this is'],
  'which class now': ['this one', 'free hour. every hour'],
  'bunk?': ['from what', 'we\'re already bunking'],
  'one game of carrom': ['sit. i\'ll go easy', 'board\'s ready'],
  'wait for me': ['nobody\'s going anywhere', 'take your time. we have'],
  nice: ['i know', 'say it louder'],
  lol: ['it wasn\'t a joke', 'finally'],
  sorry: ['for what', 'too late. forgiven'],
  bye: ['you\'ll be back', 'shut the door. it doesn\'t shut', 'leave the slippers'],
}
const SHRUGS = ['true', 'hm', 'say that to the board', 'i was asleep', 'big if true', 'write it on the notice board. oh wait']

export const answerTo = (text: string, random: () => number = Math.random) => {
  // What was said is anybody's words: 'constructor' must not find something on every object.
  const list = Object.hasOwn(ANSWERS, text) ? ANSWERS[text] : SHRUGS
  return list[Math.floor(random() * list.length)]
}

export const COOLER_LINES = ['cold. the only thing here that works as promised', 'the chain is short. you bow to the cooler', 'you drink. the tumbler remembers everyone', 'three degrees colder than the lab']
export const DOG_LINES = ['one ear moves. that\'s a yes', 'he has better attendance than you', 'he sighs like a final year', 'the tail goes twice. high praise']
export const GUITAR_LINES = ['two strings. one song. you know the one', 'it\'s in tune with itself, at least', 'someone in the room asks for anything else']
export const HALLO = ['shoes off, if you like', 'someone has kept the sofa warm', 'it smells of tea and carrom powder', 'nobody looks up. that\'s a welcome']
