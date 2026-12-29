import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { overlap, placeNames, TALL, type Box, type Dot, type Name } from '../../app/ssn/map-names'
import { directory } from '../../lib/ssn-world/directory'
import type { Campus } from '../../lib/ssn-world/types'

const spots = directory(JSON.parse(readFileSync(new URL('../../public/ssn/campus.json', import.meta.url), 'utf8')) as Campus)
const boxOf = ({ x, y, radius }: Dot): Box => ({ left: x - radius, top: y - radius, width: radius * 2, height: radius * 2 })

/** The real places, at one width, zoom and middle of the map. */
function chart(width: number, height: number, scale: number, [x, z]: [number, number], strong = -1) {
  const seen = spots.map((spot, i) => ({ x: width / 2 + (spot.middle[0] - x) * scale, y: height / 2 + (spot.middle[1] - z) * scale, width: spot.label.length * 6 + 8, strong: i === strong }))
    .filter(each => each.x >= 0 && each.y >= 0 && each.x <= width && each.y <= height)
  return { names: seen as Name[], dots: seen.map((each): Dot => ({ x: each.x, y: each.y, radius: 5.5 })) }
}

test('no name lies on a dot, on another name, on the buttons or off the map, at any zoom', () => {
  let shown = 0
  for (const [width, height] of [[326, 328], [580, 165], [780, 328]]) {
    for (const scale of [0.44, 0.8, 1.4, 2.4, 3.4]) {
      for (const at of [[0, 0], [-300, 60], [300, 20], [60, 120]] as [number, number][]) {
        const { names, dots } = chart(width, height, scale, at)
        const buttons: Box = { left: width - 164, top: 0, width: 164, height: 58 }
        const you: Box = { left: width / 2 - 12, top: height / 2 - 12, width: 24, height: 24 }
        const placed = placeNames(names, dots, [buttons, you], { width, height }).filter(box => box !== null)
        shown += placed.length
        placed.forEach((box, i) => {
          assert.ok([...dots.map(boxOf), buttons, you].every(other => !overlap(box, other)), `${JSON.stringify(box)} is on something`)
          assert.ok(placed.every((other, j) => i === j || !overlap(box, other)))
          assert.ok(box.left >= 0 && box.top >= 0 && box.left + box.width <= width && box.top + box.height <= height)
        })
      }
    }
  }
  assert.ok(shown > 200, `only ${shown} names in all`)
})

test('a name with a dot under it goes over its own instead', () => {
  const [name, below]: [Name, Dot] = [{ x: 100, y: 100, width: 60, strong: false }, { x: 100, y: 114, radius: 5 }]
  const [box] = placeNames([name], [{ x: 100, y: 100, radius: 5 }, below], [], { width: 300, height: 300 })
  assert.ok(box && box.top + TALL <= 95)
})

test('the one that was picked is always named, and the others make room for it', () => {
  const names: Name[] = [{ x: 100, y: 100, width: 60, strong: false }, { x: 104, y: 102, width: 60, strong: true }]
  const everywhere: Box = { left: 0, top: 0, width: 300, height: 300 }
  assert.ok(placeNames(names, [], [everywhere], { width: 300, height: 300 })[1])
  const [other, picked] = placeNames(names, [], [], { width: 300, height: 300 })
  assert.ok(picked && (!other || !overlap(other, picked)))
})
