/** What may be pinned up, and the ready-made halves. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BRANCHES, FIRSTS, SECONDS, SIGNERS } from '../../lib/ssn-live/confession-words'
import { joined, LONGEST_SLIP, objection, publicMode, readConfessMode, signed } from '../../lib/ssn-live/confessions'
import { givesContact, hide, isRude, reveal } from '../../lib/ssn-live/manners'

const ours = [...FIRSTS, ...SECONDS, ...SIGNERS, ...BRANCHES]

test('our own words are lower case and quiet', () => {
  for (const line of ours) {
    assert.equal(line, line.toLowerCase())
    assert.doesNotMatch(line, /!|\p{Extended_Pictographic}|\.$/u, line)
  }
})

test('every first half goes with every second half', () => {
  for (const first of FIRSTS.keys()) for (const second of SECONDS.keys()) {
    const line = joined(first, second)!
    assert.equal(objection(line), null, line)
    assert.ok(line.length <= LONGEST_SLIP)
  }
  for (const [first, second] of [[-1, 0], [0, 99], [0.5, 1], [NaN, 0]]) assert.equal(joined(first, second), null)
})

test('nothing that points at a person goes up', () => {
  const pointing = [
    'follow me @lastbench', 'i am ＠lastbench', 'write to a.b@gmail.com', 'write to sleepy at gmail dot com', 'sleepy(at)gmail', 'see www.example.com', 'https://example.com is mine',
    'insta: lastbench', 'i am last_bench_21 there', 'call me on 98765 43210', 'call nine eight seven six five four three two one zero', 'call ९८७६५४३२१०', 'call ９８７６５',
    'my roll number is 45', 'roll no. 2105 did it', 'reg no 312221', '21cse045 did it', '21 CSE 045 did it', 'cse 21045 did it', 'cse21-045 did it', '3122 21 5001 085 is a friend', '205001085 owes me', 'it21045 owes me', 'the bike tn 22 ab 1234 is ugly',
    'find me on insta as lastbench', 'insta lastbench21', 'my insta is lastbench', 'lastbench#1234', 'u/lastbench says',
  ]
  for (const line of pointing) assert.equal(objection(line), 'contact', line)
})

test('ordinary confessions with a number in them do', () => {
  const plain = [
    'i owe rishabs 40 rupees', 'they gave me 100 marks by mistake', 'it took me 400 days to return the book', 'i am in cse 2025 and i cannot code', 'i slept through 2 classes in room 204', 'i had 3 dosas at 8:30',
    'i forgot my roll number in the exam', 'egg roll 40 rupees, no regrets', 'i was awake at 4 am. then at 5', 'நான் இன்னும் படிக்கவில்லை', 'i scored 12/50 and framed it',
    'marks: 9, 8, 7, 6, 5', 'it was 8:30 9:15 10:05 and 11 when i woke', 'my insta has 12 followers, all cousins', 'i was on insta as usual', 'only the value of π is left in my head',
  ]
  for (const line of plain) assert.equal(objection(line), null, line)
})

test('roll numbers, phone numbers and links however they are cut up, here and in the chat', () => {
  const pointing = [
    'my roll is 21.cse.045', '21-CSE / 045 did it', '21 . cse . 045 did it', '21·ece·112 owes me', '21_cse_045 did it', 'cse.21.045 did it', 'it.21.045 did it', '21 it 045 did it', 'my roll is 45',
    'the number is 0000:000:000', 'call 98765:43210', 'call 98:76:54:32:10', 'call 9;8;7;6;5;4;3;2;1;0', 'call 98765|43210', 'call 98~765~432~10',
    'look up example.school', 'see example.blog', 'example dot school', 'example (dot) school', 'example .school', 'find lastbench.website', 'lastbench.cc has it',
  ]
  for (const line of pointing) {
    assert.equal(objection(line), 'contact', line)
    assert.ok(givesContact(line), line)
  }
})

test('a plain threat, and not everybody who has hurt somebody or been hurt', () => {
  const [hurt, punch, attack] = ['truh', 'hcnup', 'kcatta'].map(word => [...word].reverse().join(''))
  const threats = [
    `i will ${hurt} you after class`, `I'll ${hurt} you after class`, `i will seriously ${hurt} you`, `i w1ll ${hurt} y0u`, `gonna ${hurt} you`, `i am going to ${hurt} him tomorrow`, `i want to ${hurt} him`,
    `i will ${punch} him at the gate`, `we will ${attack} that guy`, 'i will make you suffer',
  ]
  for (const line of threats) assert.equal(objection(line), 'rude', line)
  const ordinary = [
    'i hurt her and never said sorry', 'i will never hurt you again', 'i am not going to hurt you', 'i never wanted to hurt her', 'i did not want to hurt you', 'i will hurt her feelings if i tell', 'i am scared i will hurt him',
    'this exam is going to hurt you', 'i will hit you up later', 'i want to hit the gym', 'i will attack the biryani', 'i was hurt when you left', 'he got 90, me 30', 'they gave him 85, me 40', 'class at 8:30, 9:15, 10:05 and 11:00',
    'i got 100 in ece', 'i am in the cse 2025 batch', 'i scored 45 in ece, 50 in cse', 'i failed. school was easier', '9 am on the dot today', 'i sat for 3 hours in ece lab 2', 'i owe 1,00,000 in canteen dues',
  ]
  for (const line of ordinary) assert.equal(objection(line), null, line)
})

test('a threat against anybody at all, by name, by job or in another language, here and in the chat', () => {
  const [hurt, punch, kill, stab] = ['truh', 'hcnup', 'llik', 'bats'].map(word => [...word].reverse().join(''))
  const threats = [
    'i will find you and kill you', 'ill wait outside and stab ravi',
    `i will ${hurt} Ravi after class`, `I'll ${hurt} ravi`, `i will seriously ${hurt} ravi kumar`, `will ${hurt} ravi after class`, `im gonna ${stab} priya`, `i am going to ${kill} Arjun tomorrow`, `lets ${kill} ravi`, `i am planning to attack ravi`,
    `i will ${punch} the new warden`, `i will ${hurt} my roommate tonight`, `i will ${hurt} that mech guy`, `i will ${hurt} that ravi`, `i will ${kill} one of them`, `i will ${kill} everyone in this hostel`, `i will slap her tomorrow`, `i will ${punch} and kick ravi`,
    'i will beat ravi up', 'i will beat up ravi after class', 'i will beat ravi with a stick', "i will break ravi's legs", 'i will burn ravi alive', 'i will throw acid on priya', 'i will make ravi suffer', `i will ${hurt} Ravi's brother`,
    `i will ${hurt} r a v i`, `i w1ll ${hurt} R4vi`, `i will ${hurt} ரவி`,
    'ravi ya adippen', 'raviya nalla adippen', 'avana odhaippen', 'un kaala odachiduven', 'ravi ko maarunga', 'usko maarunga', 'ravi ko peetunga', 'teri haddi tod dunga', 'ரவியை அடிப்பேன்', 'அவனை குத்துவேன்', 'रवि को मारूंगा', 'उसे मार डालूंगा',
  ]
  for (const line of threats) {
    assert.equal(objection(line), 'rude', line)
    assert.ok(isRude(line), line)
  }
  const ordinary = [
    'i will kill this exam', 'this lab is killing me', 'i will beat the mech team at cricket', 'the mess food will kill me', 'i will beat ravi at carrom', 'i will kill ravi at carrom', 'i will thrash mech at cricket', 'i want to beat ravi in the next exam',
    'i will kill time in the library', 'i want to kill the mosquitoes', 'we will kill two birds', 'i am killing time', 'lets kill it', 'i will kill for a dosa', 'i will murder this song at the fest', 'i will watch kill bill tonight', 'i will kill this exam guys',
    'i will attack the biryani', 'i will attack dinner first', 'i will hit the gym', 'i will hit snooze again', 'i will hit ravi up later', 'i will kick the ball', 'i will kick myself for this', 'i will shoot a film', 'i will shoot ravi a mail', "i will shoot ravi's video",
    "i will hurt ravi's feelings", 'i will never hurt ravi', "i don't want to hurt ravi", 'i am scared i will hurt ravi', 'ravi will kill me', 'my legs will hurt after sports day', 'i will hurt tomorrow after leg day', 'i will choke in the viva', 'i will punch my ticket',
    'i will break the record', 'i will break my head over this assignment', 'i will cut the cake', 'will ravi come today', 'i will miss ravi', 'i will tell ravi everything',
    'six adippen', 'bunk adippen', 'class ah cut adippen', 'six ah adippen', 'chakka maarunga', 'ball ko maarunga', 'record tod dunga', 'சிக்ஸ் அடிப்பேன்', 'मैं गेंद को मारूंगा',
  ]
  for (const line of ordinary) assert.equal(objection(line), null, line)
  assert.equal(objection(`i will ${kill} ravi and then ${kill} myself`), 'care')
})

test('the kind word comes before any telling off', () => {
  for (const line of ['fucking want to die', 'i want to die, call 98765 43210', 'i will kill you and then kill myself', 'i want to d1e', 'i want to.die', `i want to die ${'and nobody cares '.repeat(9)}`]) assert.equal(objection(line), 'care', line)
})

test('in public, free text needs both secrets, and what is missing is named without being shown', () => {
  const [SSN_CONFESS_KEY, ADDRESS_SALT] = ['a long enough secret', 'salt']
  assert.deepEqual(publicMode({ SSN_CONFESS_KEY, ADDRESS_SALT }), { mode: 'on', missing: [] })
  for (const [env, missing] of [[{}, 2], [{ SSN_CONFESS_KEY }, 1], [{ ADDRESS_SALT }, 1], [{ SSN_CONFESS_KEY: 'fifteen letters', ADDRESS_SALT }, 1], [{ SSN_CONFESS_KEY, ADDRESS_SALT: ' ' }, 1]] as const) {
    const said = publicMode({ SSN_CONFESS: 'on', ...env })
    assert.deepEqual([said.mode, said.missing.length], ['phrases', missing])
    assert.doesNotMatch(said.missing.join(), /fifteen letters|a long enough secret/)
  }
  for (const mode of ['phrases', 'off']) assert.deepEqual(publicMode({ SSN_CONFESS: mode }), { mode, missing: [] })
})

test('the chat\'s word filter is the one in use, and the length is ours', () => {
  const bad = ['fuck', 'f.u.c.k', 'f u c k'].filter(isRude)
  assert.ok(bad.length)
  for (const word of bad) assert.equal(objection(`the canteen is ${word}`), 'rude')
  assert.equal(objection(''), 'short')
  assert.equal(objection('  \u200b ... '), 'short')
  assert.equal(objection('hm'), 'short')
  assert.equal(objection('ab '.repeat(39) + 'abc'), null)
  assert.equal(objection('ab '.repeat(41)), 'long')
  assert.deepEqual(reveal(hide(['a'])), ['a'])
})

test('it is signed with something general, or nothing', () => {
  assert.equal(signed([0, 0]), 'someone')
  assert.equal(signed([3, 3]), 'a third year, ece')
  assert.equal(signed([99, 99]), 'someone')
})

test('an alphabet the filter has no words in is turned away, and lookalikes are not an alphabet', () => {
  for (const line of ['ಅವನು ಕಳ್ಳ', 'അവൻ കള്ളൻ', 'он дурак', '他是傻瓜']) assert.equal(objection(line), 'letters', line)
  for (const line of ['मैंने कभी किताब नहीं खोली', 'எனக்கு கணக்கு வராது', 'i cоpied it', 'ｉ ｃｏｐｉｅｄ ｉｔ']) assert.equal(objection(line), null, line)
})

test('left out the board takes free text, and a setting it cannot read is taken as the careful one', () => {
  assert.deepEqual([undefined, '', ' ', 'on', 'phrases', ' off ', 'OFF', 'no'].map(readConfessMode), ['on', 'on', 'on', 'on', 'phrases', 'off', 'phrases', 'phrases'])
})

test('somebody who may be in trouble gets a kind word and a number, and ordinary complaining does not', () => {
  for (const line of ['i want to die', "i don't want to live anymore", 'i keep thinking of killing myself', 'everyone is better off without me', 'thinking about suicide again', 'saaganum pola iruku', 'எனக்கு சாகணும் போல இருக்கு', 'main marna chahta hoon', 'i just want to end it all']) assert.equal(objection(line), 'care', line)
  for (const line of ['my mother will kill me when she sees my marks', 'i died laughing in the viva', 'my phone is dead since morning', "i don't want to live in the hostel", 'i never want to wake up early again', 'this record work is killing me', 'i cut my own hair before the interview', 'i hurt my knee and said it was cricket', 'i took the last vada']) assert.equal(objection(line), null, line)
})
