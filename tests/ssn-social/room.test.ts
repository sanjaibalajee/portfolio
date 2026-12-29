import assert from 'node:assert/strict'
import { test } from 'node:test'
import { FIRST_PINS } from '../../lib/ssn-world/common-room-pins'
import { ARRIVE, BOARD, CARROM_SEATS, CHESS_SEATS, COOLER, DOOR, isInRoom, PONG_ENDS, REST_SEATS, ROOM, SOUTH, SPEAKER, SWITCHES } from '../../lib/ssn-world/common-room-plan'
import { answerTo, REGULARS } from '../../lib/ssn-world/common-room-regulars'
import { CHAT_PHRASES } from '../../lib/ssn-live/protocol'
import { Solids } from '../../lib/ssn-world/walk-ground'

const FOOT = 0.38
const solids = new Solids({ blocked: (x: number, z: number, width = 0) => ROOM.blocked(x, z, width) })

/** Every spot on a fine grid that can be walked to from the door. */
function walkable() {
  const step = 0.1
  const key = (i: number, j: number) => i * 10000 + j
  const seen = new Set<number>()
  const queue: [number, number][] = [[0, 0]]
  const spots: [number, number][] = []
  seen.add(key(0, 0))
  while (queue.length) {
    const [i, j] = queue.pop()!
    const [x, z] = [ARRIVE.at[0] + i * step, ARRIVE.at[1] + j * step]
    if (solids.touches(x, z, FOOT - 0.03)) continue
    spots.push([x, z])
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!seen.has(key(i + a, j + b)) && Math.abs(i + a) < 200 && Math.abs(j + b) < 200) {
      seen.add(key(i + a, j + b))
      queue.push([i + a, j + b])
    }
  }
  return spots
}
const spots = walkable()
const reach = (x: number, z: number) => Math.min(...spots.map(([a, b]) => Math.hypot(a - x, b - z)))

test('the way in is clear and nobody can walk out through a wall', () => {
  assert.ok(spots.length > 400, `only ${spots.length} spots to stand on`)
  for (const [x, z] of spots) assert.ok(isInRoom(x, z), `outside at ${x}, ${z}`)
})

test('everything in the room can be walked up to', () => {
  const list: [string, number, number, number][] = [
    ['door', DOOR[0], DOOR[1] + 0.75, 1.1], ['board', BOARD.x, SOUTH - 0.75, 1.3], ['switches', SWITCHES[0], SWITCHES[1] + 0.4, 0.95], ['cooler', COOLER[0], COOLER[1] + 0.6, 0.7],
    ['speaker', SPEAKER[0], SPEAKER[1] + 0.6, 0.85],
    ...PONG_ENDS.map((end, i): [string, number, number, number] => [`tennis ${i}`, end.x, end.z, 0.3]),
    ...REST_SEATS.map((seat, i): [string, number, number, number] => [`seat ${i}`, seat.x, seat.z, 1.12]),
    ...[...CHESS_SEATS, ...CARROM_SEATS].map((seat, i): [string, number, number, number] => [`game seat ${i}`, seat.x, seat.z, 0.95]),
  ]
  for (const [name, x, z, near] of list) assert.ok(reach(x, z) < near, `${name} is ${reach(x, z).toFixed(2)} m from anywhere you can stand`)
})

test('the regulars stand where a person could', () => {
  for (const { posts, who } of REGULARS) for (const { x, z, seated } of posts) if (!seated) assert.ok(!ROOM.blocked(x, z, 0.2) && isInRoom(x, z), `regular ${who} is inside something at ${x}, ${z}`)
  assert.equal(new Set(REGULARS.map(({ who }) => who)).size, REGULARS.length)
})

test('there is an answer to every ready-made phrase, and to anything else', () => {
  const shrugs = new Set(Array.from({ length: 200 }, () => answerTo('something nobody planned for')))
  for (const phrase of CHAT_PHRASES) assert.ok(!shrugs.has(answerTo(phrase, () => 0)), phrase)
  for (const { lines } of REGULARS) for (const line of lines) assert.ok(line.length <= 60 && line === line.toLowerCase() && !/[!\u{1f000}-\u{1ffff}]/u.test(line), line)
  assert.ok(FIRST_PINS.pins.length > 3)
})
