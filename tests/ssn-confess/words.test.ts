/** What may be pinned up, and the ready-made halves. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BRANCHES, FIRSTS, SECONDS, SIGNERS } from '../../lib/ssn-live/confession-words'
import { joined, LONGEST_SLIP, objection, readConfessMode, signed } from '../../lib/ssn-live/confessions'
import { hide, isRude, reveal } from '../../lib/ssn-live/manners'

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
