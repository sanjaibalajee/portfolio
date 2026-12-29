import assert from 'node:assert/strict'
import { test } from 'node:test'
import { likeness, MOST_LETTERS, readCalled, tellApart, type Flaw } from '../../lib/ssn-live/names'
import { CALLED_BYTES } from '../../lib/ssn-live/protocol'

const flawOf = (text: string) => readCalled(text).flaw
const all = (flaw: Flaw | null, names: string[]) => names.forEach(name => assert.equal(flawOf(name), flaw, JSON.stringify(name)))

test('ordinary names go through as they were typed', () => {
  for (const name of ['Ravi', 'Priya S.', "D'Souza", 'Anne-Marie', 'José', 'கார்த்திக்', 'ஸ்ரீ', 'प्रिया', 'Ravi 2', 'Sanjai', 'Karthik', 'Rosalind', 'Aishwarya', 'Mod Zahid'.slice(4)]) {
    assert.deepEqual(readCalled(name), { called: name, flaw: null })
  }
})

test('nothing typed is not a mistake', () => {
  for (const text of ['', '   ', '\n']) assert.deepEqual(readCalled(text), { called: '', flaw: null })
})

test('untidy ones are tidied, and tidying twice changes nothing', () => {
  assert.equal(readCalled('  ravi   kumar ').called, 'ravi kumar')
  assert.equal(readCalled('D\u2019Souza').called, "D'Souza")
  assert.equal(readCalled('Anne\u2013Marie').called, 'Anne-Marie')
  for (const text of ['  ravi   kumar ', 'D\u2019Souza', 'ravi...', '- ravi -', 'priya s.']) {
    const { called } = readCalled(text)
    assert.equal(readCalled(called).called, called)
  }
})

test('two to twenty letters, counted the way they look', () => {
  all('short', ['r', 'க', 'கா'])
  all(null, ['ra', 'a'.padEnd(MOST_LETTERS, 'bcdefg'), 'கார்த்திகேயன் ராமசுப்பிர'])
  all('long', ['a'.padEnd(MOST_LETTERS + 1, 'bcdefg'), 'abcdefg '.repeat(5000)])
})

test('only alphabets the filter can read, and no tricks with marks', () => {
  all('letters', ['Иван', '王伟', 'ravi😀', '<b>ravi</b>', 'ravi & co', '1234', 'r\u0336a\u0336v\u0336i\u0336', 'ravi\u0301\u0302\u0303\u0304', 'கா\u0bbe\u0bbe\u0bbe\u0bbe'])
  for (const text of ['ra\u202evi', 'ra\u200bvi', '\u2066ravi\u2069', 'ravi\u0000', 'ravi\u00ad']) {
    const { called } = readCalled(text)
    assert.doesNotMatch(called, /[\p{C}]/u, JSON.stringify(text))
  }
})

test('rude ones and ways to get in touch are refused', () => {
  all('rude', ['fuck', 'f.u.c.k', 'fuuuck', 'b1tch'])
  for (const text of ['9876543210', 'ravi 9876543210', 'ravi@gmail.com', 'ravi.com', 'insta ravi_k']) assert.ok(flawOf(text), text)
})

test('nobody poses as staff, as the page or as nobody', () => {
  all('staff', ['admin', 'Admin', 'ADM1N', 'admin 1', 'a d m i n', 'the admin', 'moderator', 'm0derator', 'ssn', 'SSN Official', 'principal', 'Principa1', 'principal sir', 'you', 'You', 'system', 'warden', 'hod', 'அட்மின்', 'एडमिन', 'everyone', 'anonymous'])
  all(null, ['Modi', 'Badminton', 'Amod', 'Hodge', 'Youssef', 'Stafford', 'Sysha'])
})

test('nor with the title run together, and real names with a title inside them are left alone', () => {
  all('staff', ['HostelWarden', 'HostelAdmin', 'DeputyRegistrar', 'StudentSupport', 'hostelwarden', 'hosteladmin', 'deputyregistrar', 'studentsupport', 'HOSTELWARDEN', 'H0stelW4rden', 'HostelWarden2', 'MessWarden', 'CollegeAdmin', 'csehod', 'ViceChancellor', 'DeputyDean', 'AdminOffice', 'WardenSir', 'RaviAdmin', 'HostelWarden Ravi'])
  all(null, ['Dean', 'Dean Thomas', 'DeanThomas', 'James Dean', 'Deanna', 'Wardah', 'Edward Enoch', 'EdwardEnoch', 'Hayward Ena', 'Padmini', 'Badminton', 'Pramod', 'Mahmood', 'Messi', 'Steward', 'RaviKumar', 'Supporto', 'Vardaan', 'Student', 'Mech Ravi'])
})

test('nobody is taken for somebody else', () => {
  assert.equal(likeness('Ravi'), likeness('r.a-v i'))
  assert.equal(likeness('Bill'), likeness('bi11'))
  assert.notEqual(likeness('ravi'), likeness('ravi 2'))
  const taken = new Set<string>()
  const given = ['ravi', 'Ravi', 'RAVI.', 'ravi'].map(name => {
    const called = tellApart(name, taken)
    taken.add(likeness(called))
    return called
  })
  assert.deepEqual(given, ['ravi', 'Ravi 2', 'RAVI. 3', 'ravi 4'])
  const long = 'a'.padEnd(MOST_LETTERS, 'bcdefg')
  const second = tellApart(long, new Set([likeness(long)]))
  assert.equal(second.length, MOST_LETTERS)
  assert.match(second, / 2$/)
  assert.equal(readCalled(second).called, second)
})

test('whatever goes in, what comes out is short, readable and stays the same', () => {
  const bits = ['ra', 'vi', 'கா', 'ர்', 'त्', 'ा', ' ', '.', '-', "'", '7', '\u200d', '\u202e', '\u0301', '😀', 'ﷺ', 'Z']
  for (let i = 0; i < 4000; i++) {
    const text = Array.from({ length: 1 + (i % 30) }, () => bits[Math.floor(Math.random() * bits.length)]).join('')
    const { called, flaw } = readCalled(text)
    if (flaw) assert.equal(called, '')
    assert.ok(new TextEncoder().encode(called).length <= CALLED_BYTES)
    assert.equal(readCalled(called).called, called, JSON.stringify(text))
  }
})
