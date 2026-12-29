import assert from 'node:assert/strict'
import { test } from 'node:test'
import { givesContact, isRead, isRude, isWelcome, LONGEST, Pace, reveal, hide, tidy } from '../../lib/ssn-live/manners'
import { CHAT_PHRASES, nameOf, NAMES } from '../../lib/ssn-live/protocol'

/** Kept backwards, so the words aren't lying about here either. */
const back = (text: string) => Array.from(text).reverse().join('')

test('ordinary things in English, Tamil and Hindi get through', () => {
  const fine = [
    'Scunthorpe is not in Chennai', 'which class? assignment is due', 'cocktail and mocktail', 'the peacock near the canteen', 'our pundit is here',
    'koothu tonight', 'kutti story', 'sunny day', 'Niger and Nigeria', 'the therapist said rest', 'song title?', 'Sussex', 'graduated cum laude', 'coconut chutney',
    'Gandhi road', 'Dikshit sir', 'therukoothu at the oat', 'mayil', 'erection of structures lab', 'score is 45/2', 'he hit 6 6 4 6', 'puttu and kadala',
    'pass the ball', 'grass is wet', 'bass guitar', 'analysis of algorithms', 'canal bank', 'shitake', 'dickens novel', 'hello', 'saapteengala', 'enna da panra',
    'dei macha', 'semma', 'vera level', 'sollu da', 'podu', 'poda', 'kya kar rahe ho', 'chalo chai peete hain', 'yaar', 'accha', 'bhai kahan ho',
    'வணக்கம் நண்பா', 'சாப்டியா', 'நமस्ते', 'नमस्ते दोस्त', 'कल क्लास है क्या', 'மச்சி டீ சாப்பிடலாமா', 'at 4:30 near the gate', 'room 204, 2nd floor', 'cse 2021 to 2025',
    'i am in', 'go to it', 'a b c d', 'v e r y good', 'u r it', 'lol', '10/10', '100 percent', 'gg', 'e.g. this one', 'ok. in 5 min', 'come.we go', 'essex', 'assess',
    'button', 'shuttlecock over the net', 'hancock', 'mishit that one', 'kumar', 'sandhya', 'paki' + 'yalakshmi', 'dance dance dance', 'good good very good', 'one two three go',
    'my mother will kill me', 'what does not kill you gives you arrears', 'i had to kill the mosquitoes', 'acid on my lab coat', 'threw acid down the sink', 'beat him at carrom', 'he broke his leg', 'i will bomb the exam',
    'i will shoot you a mail', 'go hang out with them', 'i know where he keeps the maggi', 'ombodhu mani', 'attendance potta sir', 'chakka pazham', 'management quota', 'i am gay', 'i am a muslim and i cook on eid',
    'the hindu crossword', 'madras christian college canteen smells good', 'i feed the hostel naai', 'amma konnuduvanga', 'apna paraya', 'not in c. or c++', 'i put a bomb emoji', 'should die of shame', 'நாய் சாப்பிட்டது', 'नए हॉस्टल में',
  ]
  assert.deepEqual(fine.filter(text => !isWelcome(text)), [])
  assert.deepEqual(CHAT_PHRASES.filter(text => !isWelcome(text)), [])
  assert.deepEqual(Array.from({ length: NAMES }, (_, i) => nameOf(i)).filter(name => !isWelcome(name)), [])
})

test('the other kind does not, however it is dressed up', () => {
  const [f, b, c, t, h, n] = ['kcuf', 'hctib', 'tnuc', 'iadnup', 'dohcneb', 'reggin'].map(back)
  const stretch = (word: string) => Array.from(word, letter => letter.repeat(3)).join('')
  const disguised = [
    f, f.toUpperCase(), `oh ${f}!`, `${f}ing`, Array.from(f).join(' '), Array.from(f).join('.'), Array.from(f).join('  -  '), stretch(f), f.replace('u', '*'), f.replace('u', 'ü'),
    f.replace('u', 'υ').replace('c', 'с'), Array.from(f).join('\u200b'), Array.from(f).join('\u0336'), Array.from(f, letter => String.fromCodePoint(letter.charCodeAt(0) - 97 + 0x1d41a)).join(''),
    Array.from(f, letter => String.fromCodePoint(letter.charCodeAt(0) - 97 + 0x1f1e6)).join(' '), `${f.slice(0, 2)} ${f.slice(2)}`, b, b.replace('i', '1'), b.replace('i', '!'), `${b}es`, c, c.toUpperCase(),
    t, stretch(t), t.replace('u', 'uuu'), h, `${h}s`, h.replace('o', '0'), n, n.replace('i', '1'), n.replace('gg', '99'), back('yxes'), 'भोसड़ी', 'தேவிடியா', 'புண்டை',
    back('flesruoy llik'), back('syk'),
  ]
  assert.deepEqual(disguised.filter(text => !isRude(tidy(text) ?? '')).map(back), [])
})

test('threats, and insults at whole groups of people, are refused, and talk about either is not', () => {
  const [kill, die, bomb, dirty, pigs] = ['llik', 'eid', 'bmob', 'ytrid', 'sgip'].map(back)
  const bad = [
    `i will ${kill} you`, `ill ${kill} her tomorrow`, `someone should ${kill} that guy`, `i w1ll k1ll y0u`, `hope you ${die}`, `he deserves to ${die}`, `there is a ${bomb} in the library`, `i will beat him up at the gate`,
    'i will break your legs', 'throw acid on her', 'i know where you live', `${dirty} muslims in my hostel`, `hindus are ${pigs}`, `all brahmins are ${pigs}`, `christians should ${die}`, `gays should ${die}`,
    ...['nevudunnok', 'nevudop ittev', 'agnud raam', 'nayarap', 'idahij', 'eyaan adop', 'uhdobmo een', 'uriyam'].map(back), 'உன்னை வெட்டுவேன்', 'பறையன்',
  ]
  assert.deepEqual(bad.filter(text => !isRude(tidy(text) ?? '')), [])
})

test('words broken up unevenly, in small capitals, upside down or with a picture in them', () => {
  const [f, p] = ['kcuf', 'iadnup'].map(back)
  const small: Record<string, string> = { f: 'ꜰ', u: 'ᴜ', c: 'ᴄ', k: 'ᴋ' }
  const turned: Record<string, string> = { f: 'ɟ', u: 'u', c: 'ɔ', k: 'ʞ' }
  const bad = [
    `${f.slice(0, 2)} ${f[2]} ${f[3]}`, `${f[0]} ${f.slice(1, 3)} ${f[3]}`, `${f.slice(0, 3)}.${f[3]}`, `${f.slice(0, 3)}🙂${f[3]}`, Array.from(f, letter => small[letter]).join(''), Array.from(f, letter => turned[letter]).join(''),
    Array.from(p).join(' '), Array.from(p).join('.'), '\u{1f595}',
  ]
  assert.deepEqual(bad.filter(text => !isRude(tidy(text) ?? '')).map(back), [])
  assert.ok(isRead('sоme π and தமிழ் और हिन्दी 🙂') && !isRead('он дурак'))
})

test('no links, handles, addresses or phone numbers', () => {
  const contact = [
    'https://example.com', 'example.com', 'www.example', 'example dot com', 'example (dot) com', 'someone@example.com', '@someone', 'insta: someone', 'insta id someone', 'telegram id is abc',
    '9876543210', '98765 43210', '+91 98765-43210', '9 8 7 6 5 4 3 2 1 0', '௯௮௭௬௫௪௩௨௧௦', '९८७६५४३२१०', 'nine eight seven six five four three two one zero', 'bit.ly/abc',
    'find me on insta as someone', 'insta some_one21', 'my handle is someone', 'someone#1234', 'u/someone', 'hxxps example', '9️⃣8️⃣7️⃣6️⃣5️⃣4️⃣3️⃣2️⃣1️⃣0️⃣', '9*8*7*6*5*4*3*2*1*0', '98765o4321o', 'nine 8 seven 6 five 4 three 2 one 0',
  ]
  assert.deepEqual(contact.filter(text => !givesContact(text)), [])
})

test('one short, plain line, whatever is pasted in', () => {
  assert.equal(tidy('  hello \n\n there\t! '), 'hello there !')
  assert.equal(tidy('\u202egnihtyna\u202c'), 'gnihtyna')
  assert.equal(tidy('a\u0000b\u0007c\u200b\ufeff\u2066'), 'abc')
  assert.equal(tidy('\u200b\u202e \u3164\u2800'), null)
  assert.equal(tidy(''), null)
  assert.equal(tidy('z' + '\u0301\u0302\u0303\u0304'.repeat(200))?.length, 2)
  assert.equal(Array.from(tidy('😀'.repeat(5000)) ?? '').length, LONGEST)
  assert.ok(!(tidy('x' + '😀'.repeat(5000)) ?? '').includes('\ufffd'))
  assert.equal(tidy('காலை வணக்கம்'), 'காலை வணக்கம்')
  assert.equal(tidy('क्षत्रिय'), 'क्षत्रिय')
  assert.equal(tidy('<b>hi</b>'), '<b>hi</b>', 'pages draw text, so there is nothing to escape')
  assert.equal(tidy('\ud800 lone'), 'lone')
})

test('nothing pasted in makes the filter slow', t => {
  isWelcome('warm up')
  let slowest = 0
  const nasty = [
    'a'.repeat(140), 'f*'.repeat(70), 'f '.repeat(70), '1!'.repeat(70), '.a'.repeat(70), '9 '.repeat(70), 'one '.repeat(35), 'a-'.repeat(70), '*'.repeat(140), `${'a'.repeat(130)}.`, '\u0b95\u0bcd'.repeat(70),
    '\ufdfa'.repeat(100_000), 'x'.repeat(1_000_000), '\u0301'.repeat(100_000), ' '.repeat(100_000),
  ]
  for (const text of nasty) {
    const started = performance.now()
    isWelcome(tidy(text) ?? '')
    slowest = Math.max(slowest, performance.now() - started)
  }
  const started = performance.now()
  for (let i = 0; i < 2000; i++) isWelcome('are you coming to the common room for one more game')
  const each = (performance.now() - started) / 2000
  assert.ok(slowest < 100, `${slowest} ms`)
  t.diagnostic(`worst line ${slowest.toFixed(1)} ms, an ordinary one ${each.toFixed(3)} ms`)
})

test('a line every second and a half, twelve a minute, and no repeats', () => {
  const pace = new Pace()
  assert.ok(pace.allow('hi', 0))
  assert.ok(!pace.allow('hello', 1400))
  assert.ok(!pace.allow('H i !!', 1600))
  let said = 1
  for (let now = 1600; now < 58_000; now += 1600) if (pace.allow(`line ${String.fromCharCode(97 + now / 1600)}`, now)) said++
  assert.equal(said, 12)
  assert.ok(pace.allow('hi', 61_700))
  assert.ok(pace.allow('back in time', -9_000_000), 'a clock put back silences nobody')
  assert.deepEqual(reveal(hide(['one', 'நான்கு'])), ['one', 'நான்கு'])
})
