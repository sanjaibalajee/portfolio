import assert from 'node:assert/strict'
import test, { beforeEach } from 'node:test'
import { AVATAR_PARTS, packAvatar, randomAvatar, unpackAvatar, type AvatarPart } from '../../lib/ssn-live/avatar'
import { NAMES } from '../../lib/ssn-live/protocol'
import {
  cleanNote, clockText, dress, EMPTY_ROOM, lookCode, lookOf, nameIndex, nameParts, openWardrobe, pinUp, plantHealth, pleasant, POSTER_NAMES, readLook, READY_MADE,
  saveAvatar, savedAvatar, savedName, savedRoom, saveName, saveRoom, stepGrid, surprise, takeDown, undo, WALL_SLOTS, wear, weatherText,
} from '../../lib/ssn-world/dressing-store'

const store = new Map<string, string>()
let refuse = false
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (key: string) => {
      if (refuse) throw new Error('no storage here')
      return store.get(key) ?? null
    },
    setItem: (key: string, value: string) => {
      if (refuse) throw new Error('no storage here')
      store.set(key, value)
    },
  },
})
beforeEach(() => {
  store.clear()
  refuse = false
})

/** The same numbers every run. */
const dice = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0
  return seed / 2 ** 32
}
const valid = (avatar: Record<string, number>) => {
  for (const part of Object.keys(AVATAR_PARTS) as AvatarPart[]) {
    assert.ok(Number.isInteger(avatar[part]) && avatar[part] >= 0 && avatar[part] < AVATAR_PARTS[part].length, `${part} is ${avatar[part]}`)
  }
}

test('a first visit makes someone up, keeps them, and says so once', () => {
  const first = savedAvatar(dice(7))
  assert.equal(first.fresh, true)
  valid(first.avatar)
  assert.equal(first.avatar.costume, 0)
  assert.equal(store.get('ssn-avatar'), String(packAvatar(first.avatar)))
  const again = savedAvatar(dice(99))
  assert.equal(again.fresh, false)
  assert.deepEqual(again.avatar, first.avatar)
})

test('the look is kept as the packed number', () => {
  const avatar = lookOf(READY_MADE[2].look)
  saveAvatar(avatar)
  assert.equal(JSON.parse(store.get('ssn-avatar')!), packAvatar(avatar))
  assert.deepEqual(savedAvatar().avatar, avatar)
})

test('rubbish in storage is replaced by someone valid', () => {
  for (const junk of ['"hello"', '-4', '1.5', '1e300', '{"skin":99}', '[1,2]', 'not json', 'null', 'true']) {
    store.set('ssn-avatar', junk)
    const { avatar, fresh } = savedAvatar(dice(3))
    assert.equal(fresh, true, junk)
    valid(avatar)
  }
})

test('storage that refuses still gives an avatar, a name and a room', () => {
  refuse = true
  valid(savedAvatar(dice(1)).avatar)
  const name = savedName(dice(1))
  assert.ok(name >= 0 && name < NAMES)
  assert.deepEqual(savedRoom(), EMPTY_ROOM)
  saveAvatar(pleasant(dice(2)))
  saveRoom(EMPTY_ROOM)
  saveName(3)
})

test('names are two words from the lists and survive a reload', () => {
  const name = savedName(dice(5))
  assert.equal(savedName(dice(6)), name)
  for (let first = 0; first < 20; first++) {
    for (let second = 0; second < 20; second++) assert.deepEqual(nameParts(nameIndex(first, second)), { first, second })
  }
  saveName(nameIndex(0, 10))
  assert.equal(savedName(), 200)
  store.set('ssn-name', '400')
  assert.ok(savedName(dice(1)) < NAMES)
  saveName(-1)
  assert.equal(store.get('ssn-name'), '0')
})

test('every ready-made character uses names that exist', () => {
  assert.equal(READY_MADE.length, 10)
  for (const { name, look } of READY_MADE) {
    for (const [part, choice] of Object.entries(look)) {
      assert.ok((AVATAR_PARTS[part as AvatarPart] as readonly string[]).includes(choice), `${name}: no ${part} called ${choice}`)
    }
    const avatar = lookOf(look)
    valid(avatar)
    assert.equal(avatar.costume, 0)
  }
  assert.equal(new Set(READY_MADE.map(({ look }) => packAvatar(lookOf(look)))).size, 10)
})

test('made-up students are valid and never in costume', () => {
  const random = dice(11)
  for (let i = 0; i < 5000; i++) {
    const avatar = pleasant(random)
    valid(avatar)
    assert.equal(avatar.costume, 0)
    assert.deepEqual(unpackAvatar(packAvatar(avatar)), avatar)
  }
})

test('a look code comes back as the same look', () => {
  const random = dice(21)
  for (let i = 0; i < 20000; i++) {
    const avatar = randomAvatar(random)
    avatar.costume = i % AVATAR_PARTS.costume.length
    const code = lookCode(avatar)
    assert.match(code, /^[2-9bcdfghjkmnpqrstvwxz]{4}-[2-9bcdfghjkmnpqrstvwxz]{4}-[2-9bcdfghjkmnpqrstvwxz]{4}$/)
    assert.deepEqual(readLook(code), avatar)
  }
  const last: Record<string, number> = {}
  for (const part of Object.keys(AVATAR_PARTS) as AvatarPart[]) last[part] = AVATAR_PARTS[part].length - 1
  assert.deepEqual(readLook(lookCode(last as never)), last)
})

test('a code is read however it was pasted', () => {
  const avatar = lookOf(READY_MADE[4].look)
  const code = lookCode(avatar)
  const bare = code.replace(/-/g, '')
  for (const pasted of [code.toUpperCase(), `  ${code}\n`, bare, bare.replace(/(.{3})/g, '$1 '), `https://example.test/ssn?campus=bcdfg&look=${code}`, `/ssn?look=${bare}#x`]) {
    assert.deepEqual(readLook(pasted), avatar, pasted)
  }
})

test('one wrong letter is never another look', () => {
  const letters = '23456789bcdfghjkmnpqrstvwxz'
  const random = dice(31)
  for (let round = 0; round < 300; round++) {
    const code = lookCode(randomAvatar(random)).replace(/-/g, '')
    for (let at = 0; at < code.length; at++) {
      for (const letter of letters) {
        if (letter === code[at]) continue
        assert.equal(readLook(code.slice(0, at) + letter + code.slice(at + 1)), null)
      }
    }
  }
})

test('things that are not codes are turned away quietly', () => {
  const junk = ['', 'hello', 'aaaa-eeee-iiii', '2222-2222-222', '2222-2222-22222', 'zzzz-zzzz-zzzz', '<script>alert(1)</script>', '😀'.repeat(12), 'x'.repeat(5000), '0000-0000-0000']
  for (const text of junk) assert.equal(readLook(text), null, text)
  for (const other of [null, undefined, 12, {}, []]) assert.equal(readLook(other as never), null)
})

test('trying things on can always be undone, step by step', () => {
  const start = openWardrobe(lookOf(READY_MADE[0].look))
  let wardrobe = start
  const random = dice(41)
  const seen = [packAvatar(wardrobe.avatar)]
  for (let i = 0; i < 12; i++) {
    wardrobe = i % 3 === 0 ? surprise(wardrobe, random) : wear(wardrobe, 'hair', (wardrobe.avatar.hair + 1) % AVATAR_PARTS.hair.length)
    valid(wardrobe.avatar)
    seen.push(packAvatar(wardrobe.avatar))
  }
  assert.equal(new Set(seen.map((code, i) => `${i}:${code}`)).size, seen.length)
  for (let i = seen.length - 2; i >= 0; i--) {
    wardrobe = undo(wardrobe)
    assert.equal(packAvatar(wardrobe.avatar), seen[i])
  }
  assert.equal(undo(wardrobe), wardrobe)
  assert.equal(wardrobe.past.length, 0)
})

test('choosing what you already wear, or something that does not exist, changes nothing', () => {
  const wardrobe = openWardrobe(lookOf(READY_MADE[1].look))
  assert.equal(wear(wardrobe, 'top', wardrobe.avatar.top).past.length, 0)
  for (const choice of [-1, 99, 1.5, NaN]) assert.equal(wear(wardrobe, 'hair', choice), wardrobe)
  assert.equal(dress(wardrobe, { ...wardrobe.avatar }), wardrobe)
})

test('a costume comes off when you pick clothes, and stays on for hats', () => {
  let wardrobe = wear(openWardrobe(lookOf({})), 'costume', 2)
  assert.equal(wardrobe.avatar.costume, 2)
  wardrobe = wear(wardrobe, 'wear', 3)
  assert.equal(wardrobe.avatar.costume, 2)
  wardrobe = wear(wardrobe, 'top', 3)
  assert.equal(wardrobe.avatar.costume, 0)
})

test('undo only remembers so far back', () => {
  let wardrobe = openWardrobe(lookOf({}))
  for (let i = 0; i < 100; i++) wardrobe = wear(wardrobe, 'topColour', (i + 1) % 16)
  assert.equal(wardrobe.past.length, 40)
})

test('surprise me now and then hands out a costume', () => {
  let wardrobe = openWardrobe(lookOf({}))
  const random = dice(51)
  let costumes = 0
  for (let i = 0; i < 600; i++) {
    const next = surprise(wardrobe, random)
    assert.notEqual(packAvatar(next.avatar), packAvatar(wardrobe.avatar))
    if (next.avatar.costume) costumes++
    wardrobe = { ...next, past: [] }
  }
  assert.ok(costumes > 15 && costumes < 120, String(costumes))
})

test('arrow keys move through a grid of choices and stop at the edges', () => {
  // 10 choices, 4 across: rows of 4, 4, 2.
  assert.equal(stepGrid(0, 'ArrowRight', 4, 10), 1)
  assert.equal(stepGrid(0, 'ArrowLeft', 4, 10), 0)
  assert.equal(stepGrid(9, 'ArrowRight', 4, 10), 9)
  assert.equal(stepGrid(1, 'ArrowDown', 4, 10), 5)
  assert.equal(stepGrid(5, 'ArrowDown', 4, 10), 9)
  assert.equal(stepGrid(7, 'ArrowDown', 4, 10), 9)
  assert.equal(stepGrid(9, 'ArrowDown', 4, 10), 9)
  assert.equal(stepGrid(9, 'ArrowUp', 4, 10), 5)
  assert.equal(stepGrid(2, 'ArrowUp', 4, 10), 2)
  assert.equal(stepGrid(6, 'Home', 4, 10), 0)
  assert.equal(stepGrid(6, 'End', 4, 10), 9)
  assert.equal(stepGrid(6, 'KeyQ', 4, 10), 6)
  assert.equal(stepGrid(0, 'ArrowDown', 0, 3), 1)
  assert.equal(stepGrid(3, 'ArrowRight', 4, 0), 0)
  // Every choice can be reached from the first with arrows alone, whatever the width.
  for (const [columns, count] of [[4, 16], [5, 12], [3, 8], [6, 10], [1, 6]]) {
    const reached = new Set([0])
    for (let grew = true; grew;) {
      grew = false
      for (const at of [...reached]) {
        for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']) {
          const next = stepGrid(at, key, columns, count)
          assert.ok(next >= 0 && next < count)
          if (!reached.has(next)) grew = reached.add(next).size > 0
        }
      }
    }
    assert.equal(reached.size, count, `${columns} across, ${count} choices`)
  }
})

test('six things fit on the wall and the seventh is refused', () => {
  let pins: ReturnType<typeof takeDown> = []
  for (let i = 0; i < WALL_SLOTS; i++) {
    const next = pinUp(pins, i % 2 ? { text: `note ${i}` } : { art: i })
    assert.ok(next)
    pins = next
  }
  assert.deepEqual(pins.map(pin => pin.slot), [0, 1, 2, 3, 4, 5])
  assert.equal(pinUp(pins, { art: 0 }), null)
  pins = takeDown(pins, 2)
  assert.equal(pinUp(pins, { text: 'back' })?.at(-1)?.slot, 2)
  assert.equal(pinUp([], { text: '   ' }), null)
  assert.equal(pinUp([], { art: POSTER_NAMES.length }), null)
  assert.equal(pinUp([], { art: -1 }), null)
})

test('notes are one clean line of limited length', () => {
  assert.equal(cleanNote('  internals \n on\tmonday  '), 'internals on monday')
  assert.equal(cleanNote('a\u202eb\u0000c\u200bd'), 'a b c d')
  assert.equal(cleanNote('x'.repeat(500)).length, 60)
  assert.equal(cleanNote('<b>hi</b>'), '<b>hi</b>')
})

test('the room comes back as it was left', () => {
  assert.deepEqual(savedRoom(), EMPTY_ROOM)
  const room = { fan: false, light: false, lamp: true, fairy: false, watered: 1234, pins: [{ slot: 0, text: 'buy soap' }, { slot: 5, art: 2 }] }
  saveRoom(room)
  assert.deepEqual(savedRoom(), room)
  assert.notEqual(savedRoom().pins, EMPTY_ROOM.pins)
})

test('a damaged room is mended, not thrown away', () => {
  store.set('ssn-room', JSON.stringify({
    fan: 'yes', light: false, watered: -5, extra: { deep: true },
    pins: [{ slot: 0, art: 2 }, { slot: 0, art: 3 }, { slot: 9, art: 1 }, { slot: 1, text: 'x'.repeat(61) }, { slot: 2, text: 'ok\nno' }, { slot: 3, text: 'fine' }, { slot: 4, art: 1.5 }, 'pin', null],
  }))
  assert.deepEqual(savedRoom(), { fan: true, light: false, lamp: false, fairy: true, watered: 0, pins: [{ slot: 0, art: 2 }, { slot: 3, text: 'fine' }] })
  for (const junk of ['[]', '"room"', '7', '{"pins":"all of them"}', '{']) {
    store.set('ssn-room', junk)
    const room = savedRoom()
    assert.equal(typeof room.fan, 'boolean')
    assert.ok(Array.isArray(room.pins))
  }
  store.set('ssn-room', JSON.stringify({ pins: Array.from({ length: 5000 }, () => ({ slot: 0, art: 0 })) }))
  assert.equal(savedRoom().pins.length, 1)
})

test('the plant droops over two days and never past the floor', () => {
  const day = 86_400_000
  assert.equal(plantHealth(1000, 1000), 1)
  assert.equal(plantHealth(1000, 1000 + day), 0.5)
  assert.equal(plantHealth(1000, 1000 + 9 * day), 0)
  assert.equal(plantHealth(5000, 1000), 1)
  assert.equal(plantHealth(0, 1000), 0.25)
})

test('the window tells the campus time the way people say it', () => {
  assert.equal(clockText(0), '12:00 am')
  assert.equal(clockText(7.0834), '7:05 am')
  assert.equal(clockText(12.5), '12:30 pm')
  assert.equal(clockText(23.999), '11:59 pm')
  assert.equal(clockText(24), '12:00 am')
  assert.equal(clockText(-1), '11:00 pm')
  const air = { hour: 16.2, rain: 0, cloud: 0.2, mist: 0, night: 0 }
  assert.equal(weatherText(air), '4:12 pm on campus. clear.')
  assert.match(weatherText({ ...air, rain: 0.9 }), /pouring/)
  for (const text of [weatherText(air), weatherText({ ...air, rain: 0.3 }), weatherText({ ...air, night: 1 }), weatherText({ ...air, mist: 1 }), weatherText({ ...air, hour: 13 })]) {
    assert.equal(text, text.toLowerCase())
    assert.doesNotMatch(text, /!/)
  }
})
