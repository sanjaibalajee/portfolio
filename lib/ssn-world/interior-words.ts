/** Everything the library says. All of it is made up: the titles, the notices and the notes are nobody's real words. */

export type Title = { id: string; name: string; shelf: string; flag: number; pages: string[] }

/** Books you can find, borrow and read. `flag` is the rack subject in FLAGS. */
export const TITLES: Title[] = [
  {
    id: 'pointers', name: 'pointers, and other things that point nowhere', shelf: '005.1', flag: 0,
    pages: [
      'chapter 1. a pointer holds an address. so does the hostel register. only one of them is checked.',
      'chapter 2. a null pointer points at nothing. it has still attended more classes than some people.',
      'chapter 3. segmentation fault. the book offers no advice here, only sympathy.',
    ],
  },
  {
    id: 'os', name: 'operating systems: the dinosaur is optional', shelf: '005.4', flag: 0,
    pages: [
      'a process waits. a thread waits. the reader, by page forty, also waits.',
      'deadlock needs four conditions. a group project meets all four in the first week.',
      'starvation: a low priority process may never run. see also, the mess queue at 1 pm.',
    ],
  },
  {
    id: 'networks', name: 'computer networks, seventh layer first', shelf: '004.6', flag: 0,
    pages: [
      'the physical layer carries bits. the hostel wifi carries hope.',
      'tcp guarantees delivery. it says nothing about when.',
      'a packet may take many routes. so may an attendance shortage letter. both arrive.',
    ],
  },
  {
    id: 'machines', name: 'electrical machines, volume 2 of an unknown number', shelf: '621.3', flag: 1,
    pages: [
      'a transformer changes voltage and nothing else. admire its focus.',
      'the induction motor slips. this is by design, which is more than most of us can say.',
      'worked example 4.2. the answer is in the back. the back is missing.',
    ],
  },
  {
    id: 'signals', name: 'signals and systems, mostly signals', shelf: '621.38', flag: 2,
    pages: [
      'any signal is a sum of sines. any semester is a sum of assignments. neither helps you sleep.',
      'convolution: flip, shift, multiply, add, regret.',
      'the system is linear and time invariant. the timetable is neither.',
    ],
  },
  {
    id: 'thermo', name: 'thermodynamics for the already tired', shelf: '536.7', flag: 3,
    pages: [
      'first law: you cannot win. second law: you cannot break even. third law: there is a lab record due.',
      'entropy always increases. open any hostel cupboard for the proof.',
      'the steam tables begin on the next page and do not end.',
    ],
  },
  {
    id: 'maths', name: 'engineering mathematics, with solved and unsolvable problems', shelf: '510', flag: 4,
    pages: [
      'let x be the unknown. it will stay that way for some time.',
      'the laplace transform turns a hard problem into a different hard problem.',
      'exercise 7. show that the series converges. show it to someone who cares.',
    ],
  },
  {
    id: 'concrete', name: 'reinforced concrete: a slow read', shelf: '624.1', flag: 5,
    pages: [
      'concrete is strong in compression and weak in tension. so is everyone in exam week.',
      'curing takes twenty eight days. the book suggests patience and a hose.',
      'a beam fails with warning. a column does not. choose your friends like beams.',
    ],
  },
  {
    id: 'physics', name: 'engineering physics, first year, both semesters, one book', shelf: '530', flag: 6,
    pages: [
      'light is a wave. light is also a particle. the question paper will want one of them.',
      'the pendulum experiment: count twenty swings. lose count at fourteen. start again.',
      'error analysis. write the answer you expected, then find the errors that lead to it.',
    ],
  },
  {
    id: 'english', name: 'technical english: letters nobody will post', shelf: '428', flag: 8,
    pages: [
      'write a letter to the municipal commissioner about a street light. he has received four thousand.',
      'a paragraph has a topic sentence. this one is it. there are no others.',
      'group discussion. speak first, speak last, or nod with great meaning.',
    ],
  },
]

/** In the catalogue, never on a shelf. */
export const GHOSTS: { name: string; shelf: string; status: string }[] = [
  { name: 'data structures, the copy everyone wants', shelf: '005.7', status: 'issued. due back in 2019' },
  { name: 'previous year question papers, bound', shelf: '378.1', status: 'reference only. also missing' },
  { name: 'compiler design, with the dragon', shelf: '005.4', status: 'on the librarian\'s table, permanently' },
  { name: 'a first course in probability', shelf: '519.2', status: 'probably on the shelf' },
  { name: 'gate, solved, 2009 to 2014', shelf: '620', status: 'issued to the same person six times' },
  { name: 'strength of materials', shelf: '620.1', status: 'being rebound. since march' },
  { name: 'digital logic design', shelf: '621.39', status: 'on shelf. the shelf is not specified' },
  { name: 'engineering graphics, with drawing sheets', shelf: '604.2', status: 'issued without the sheets' },
  { name: 'environmental science', shelf: '363.7', status: 'forty copies. nobody has asked before' },
  { name: 'principles of management', shelf: '658', status: 'withdrawn. managed poorly' },
]

/** Slips of paper left between the books. */
export const NOTES = [
  'if you are reading this, you are also not studying.',
  'the answer to 5b is not in this book. i checked. go home.',
  'whoever borrowed my pen in this aisle in the third semester: i know.',
  'to the next reader: skip chapter six. sir did.',
  'day 3 of study leave. i have organised my pens by colour. the syllabus is untouched.',
]

/** Stuck on the glass doors to the stacks. */
export const NOTICES = [
  'notice: silence is requested. it has been requested since the building opened.',
  'notice: books are issued for fourteen days. the date stamp is not a suggestion.',
  'notice: mobile phones to be kept in silent mode. owners also.',
  'notice: this door is glass. kindly read the notice before finding out.',
  'notice: the xerox machine is under repair. kindly do not ask.',
  'notice: lost, one blue id card. finder may keep the photo.',
  'notice: sleeping in the reading hall is not allowed. kindly sleep quietly.',
]

/** The board on the notice wall. What it asks is roughly what the real one asks; the wording is ours. */
export const RULES_TEXT = [
  'id card on. yes, now.',
  'silence. the fans are exempt.',
  'phones on silent. no calls, no games, no music.',
  'no photos, no video.',
  'laptops and loose sheets, yes. your own books, no.',
  'five subject books and one for the soul.',
  'two weeks. renew it, or 10 rupees a day.',
  'journals and reference books live here.',
  'the gate knows.',
]

export const ARRIVALS = [
  'new arrivals. the newest is from four years ago and still in its plastic.',
  'new arrivals: a book on a programming language that has since been replaced twice.',
  'new arrivals. somebody has already underlined the first page and stopped.',
]

export const JOURNALS = [
  'a journal of structural engineering. the photographs are all of the same bridge.',
  'this month\'s magazine is last year\'s. the crossword is done, in pen, wrongly.',
  'a thick annual review. you put it back with respect and no intention.',
]

export const SHUSH = ['"shh."', '"this is a library."', 'the librarian looks at you over her glasses. it is enough.']
export const BANISHED = 'the librarian points at the door. you find yourself outside it.'

export const SLEEPERS = [
  'asleep on a record notebook. the experiment was "to find the value of g". still finding.',
  'two juniors, whispering about tomorrow\'s viva. neither knows the answer. both are confident.',
  'this one has read the same page since morning. it is the contents page.',
  'headphones in, book open, eyes shut. a complete study setup.',
]

export const NAPS = [
  'you rest your eyes for a moment. it is {time}. the notebook has printed its spiral on your cheek.',
  'you wake at {time}. nobody noticed. three other people at this table are doing the same.',
  'a short nap. it is {time}, and you remember nothing you read before it.',
]

export const SCREENS = [
  'the computer is on. the browser opens a page asking you to update the browser.',
  'this one says "no signal". it has said so for years and nobody has argued.',
  'a login screen. username: student. password: also student. it does not work.',
  'the computer is free. the mouse is missing. the two facts are related.',
]

export const BAGS = [
  'you have no bag. you leave your worries on the rack instead. they do not fit in one pigeonhole.',
  'your own books stay out here with the bag. they have been told it is not personal.',
  'the rack is full of identical black backpacks. each owner is certain they will know theirs.',
]

export const COOLER = 'one steel tumbler, on a chain. you drink without it touching your lips, as taught.'
export const COPIER = 'the xerox machine, in the dark. a rupee a page, when it works. the sign on it is older than you.'
export const KIOSK = 'the kiosk issues books by itself. it reads your card, thinks, and asks you to see the counter.'
export const GATE = '"beep." the gate knows about "{title}". the counter can explain it to the gate.'
export const UNLIT = 'nobody has put the light on in here. the books do not seem to mind.'
export const TROLLEY = 'a trolley of books to be put back. it has been here long enough to be catalogued itself.'
export const NO_ID = '"id card?" you check every pocket twice. it is in the other bag. it is always in the other bag.'
export const SIGN_FIRST = '"no id, no entry." a pause. "sign the register."'

const pad = (value: number) => String(value).padStart(2, '0')

/** A clock time the way the register would have it. */
export function clockTime(hour: number) {
  const whole = Math.floor(((hour % 24) + 24) % 24)
  const minute = Math.floor((hour - Math.floor(hour)) * 60)
  return `${whole % 12 || 12}.${pad(minute)} ${whole < 12 ? 'am' : 'pm'}`
}

/** What you see from the window, from what the sky is doing. */
export function outlook(hour: number, night: number, rain: number, cloud: number) {
  const time = clockTime(hour)
  if (rain > 0.5) return `${time}. it is pouring. everyone outside is running; everyone inside feels wise.`
  if (rain > 0.08) return `${time}. light rain on the lawn. nobody out there has an umbrella. nobody ever does.`
  if (night > 0.7) return `${time}. dark outside. the path lamps are on and the lawn has gone home.`
  if (hour < 8) return `${time}. early. the hedges are wet and the campus is still deciding.`
  if (hour > 16.5) return `${time}. the light is going gold. good time to leave. you will not.`
  if (cloud > 0.75) return `${time}. a grey sky, thinking about rain.`
  return hour > 11 && hour < 15 ? `${time}. white sun on the lawn. it looks hot. it is good in here.` : `${time}. bright outside, palms not moving. a normal day.`
}
