/** The daily rhythm, run without a screen: who is where at what hour, on a working day, a Sunday and in exam week. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import * as THREE from 'three'
import { createFigure, Figures, POSE } from '../../lib/ssn-world/figure'
import { bounds, inside } from '../../lib/ssn-world/geo'
import { ACT } from '../../lib/ssn-world/people-acts'
import { createCrowd, type Around, type CrowdSite } from '../../lib/ssn-world/people-crowd'
import { dayKind, dayPlan, WANTS, type DayKind } from '../../lib/ssn-world/people-day'
import { billed, BILLS, TURNS } from '../../lib/ssn-world/people-rhythm'
import { everyLine, halves, REMARKS, smallTalk, type Mood } from '../../lib/ssn-world/people-talk'
import { STONE_SEATS } from '../../lib/ssn-world/seats'
import type { Campus } from '../../lib/ssn-world/types'

const campus = JSON.parse(readFileSync(new URL('../../public/ssn/campus.json', import.meta.url), 'utf8')) as Campus
const walls = campus.buildings.map(building => ({ ring: building.outer, box: bounds(building.outer) }))
const solid = (x: number, z: number) => walls.some(({ ring, box }) => x >= box.x0 && x <= box.x1 && z >= box.z0 && z <= box.z1 && inside([x, z], ring))
const site = (tier: CrowdSite['tier']): CrowdSite => ({ campus, solid, blocked: solid, height: () => 0, tier })
const around = (hour: number, time: number, at: [number, number], kind: DayKind, gesture = 0): Around =>
  ({ time, hour, rain: 0, px: at[0], pz: at[1], playerOn: true, ex: at[0], ez: at[1] + 40, hazards: [], kind, gesture })
const CSE: [number, number] = [53, 173]
const YARD: [number, number] = [-150, 140]

/** Runs a crowd for a while at one hour and place, and says which set pieces came on. */
const run = (tier: CrowdSite['tier'], hour: number, at: [number, number], kind: DayKind, seconds = 40) => {
  const crowd = createCrowd(site(tier), STONE_SEATS)
  for (let tick = 0; tick < seconds * 10; tick++) crowd.step(0.1, around(hour, tick * 0.1, at, kind))
  return crowd
}
const on = (crowd: ReturnType<typeof run>) => crowd.turns().map(turn => turn.turn)

test('the calendar says what kind of day it is', () => {
  assert.equal(dayKind(2), 'working')
  assert.equal(dayKind(0), 'holiday')
  assert.equal(dayKind(6), 'holiday')
  assert.equal(dayKind(3, true), 'exam')
  assert.equal(dayKind(6, true), 'exam')
  assert.equal(dayKind(0, true), 'holiday')
})

test('a Sunday has no morning rush and nobody goes to class', () => {
  assert.ok(dayPlan(8.2, 0, 'holiday').busy < dayPlan(8.2).busy / 4)
  for (let hour = 0; hour < 24; hour += 0.25) {
    const plan = dayPlan(hour, 0, 'holiday')
    assert.equal(plan.to.class, 0, `class at ${hour} on a sunday`)
    assert.equal(plan.to.bus, 0)
    assert.ok(WANTS.some(want => plan.to[want] > 0) && WANTS.some(want => plan.from[want] > 0), `somewhere to go at ${hour}`)
  }
  assert.ok(dayPlan(17.5, 0, 'holiday').to.grounds >= dayPlan(17.5, 0, 'holiday').to.tower)
  assert.ok(dayPlan(15, 0, 'holiday').busy < 0.2, 'the afternoon is asleep')
})

test('exam week: one rush in, silence, one rush out, and late nights', () => {
  const exam = (hour: number) => dayPlan(hour, 0, 'exam')
  assert.equal(exam(9.2).busy, 1)
  assert.ok(exam(9.5).hurry > exam(9).hurry)
  assert.ok(exam(9.2).books > 0.4, 'books open on the way in')
  assert.ok(exam(11).busy < 0.1, 'everyone is inside')
  assert.equal(exam(12.8).busy, 1)
  assert.equal(exam(12.8).books, 0)
  assert.ok(exam(1.5).busy > 0 && dayPlan(1.5).busy === 0, 'somebody is still up at half past one')
  assert.equal(exam(3).busy, 0)
  for (let hour = 0; hour < 24; hour += 0.25) assert.ok(WANTS.some(want => exam(hour).to[want] > 0) && WANTS.some(want => exam(hour).from[want] > 0))
})

test('after dinner a few go out for tea, and by two everyone is in', () => {
  assert.ok(dayPlan(22).busy > 0.1 && dayPlan(22).to.food > 0)
  assert.ok(dayPlan(0.5).busy > 0 && dayPlan(0.5).busy < dayPlan(22).busy)
  assert.equal(dayPlan(2).busy, 0)
  assert.equal(dayPlan(5).busy, 0)
})

test('every set piece has its hours, and none of them is on at four in the morning but the two who can\'t sleep', () => {
  for (const turn of TURNS) {
    assert.ok(Object.keys(BILLS[turn].days).length > 0, turn)
    for (const kind of ['working', 'holiday', 'exam'] as const) assert.equal(billed(turn, 4, kind), turn === 'late', `${turn} at four`)
  }
  assert.ok(billed('copy', 8.5, 'working') && !billed('copy', 8.5, 'holiday') && !billed('copy', 10, 'working'))
  assert.ok(billed('bunk', 10.5, 'working') && !billed('bunk', 13, 'working') && !billed('bunk', 10.5, 'exam'))
  assert.ok(billed('cram', 9, 'exam') && billed('after', 13, 'exam') && !billed('cram', 9, 'working'))
  assert.ok(billed('tea', 22.5, 'working') && billed('tea', 1.5, 'exam') && !billed('tea', 1.5, 'working'))
  assert.ok(billed('lazy', 11, 'holiday') && !billed('lazy', 11, 'working'))
})

test('who is where: records copied before the bell, coats before a lab, the queue at lunch', () => {
  assert.ok(on(run('high', 8.4, CSE, 'working')).includes('copy'), 'copying outside a department at 8:24')
  assert.ok(!on(run('high', 8.4, CSE, 'holiday')).includes('copy'), 'nobody copies on a sunday')
  assert.ok(!on(run('high', 9.5, CSE, 'working')).includes('copy'), 'the bell has gone')
  assert.ok(on(run('high', 9, CSE, 'exam')).includes('cram'), 'last pages outside the hall')
  assert.ok(on(run('high', 13, CSE, 'exam')).includes('after'), 'and the post-mortem')
  assert.ok(on(run('high', 11, YARD, 'holiday')).includes('lazy'), 'a sunday on the lawn')
  assert.ok(on(run('high', 22.5, YARD, 'working')).includes('tea'), 'tea at half past ten')
  assert.deepEqual(on(run('high', 3, YARD, 'working')), [])
})

test('a set piece is made of people who are really there, in its own mood, and not in a wall', () => {
  const crowd = run('high', 8.4, CSE, 'working')
  const copying = crowd.agents.filter(one => one.here && one.mood === 'copy')
  assert.ok(copying.length >= 3, `${copying.length} copying`)
  assert.ok(copying.filter(one => one.posture !== 0).length >= 2, 'two of them sitting')
  assert.ok(copying.some(one => one.rest === ACT.read))
  for (const one of copying) assert.ok(!solid(one.x, one.z), 'inside a wall')
  assert.equal(crowd.census().walled, 0)
})

test('a phone gets the same rhythm from fewer people, and they go home when the hour is over', () => {
  const crowd = createCrowd(site('low'), STONE_SEATS)
  assert.equal(crowd.agents.length, 31)
  for (let tick = 0; tick < 300; tick++) crowd.step(0.1, around(8.4, tick * 0.1, CSE, 'working'))
  assert.ok(crowd.turns().length >= 1 && crowd.turns().every(turn => turn.size <= 3))
  assert.ok(crowd.census().out <= 31)
  for (let tick = 300; tick < 400; tick++) crowd.step(0.1, around(9.5, tick * 0.1, CSE, 'working'))
  assert.ok(!crowd.turns().some(turn => turn.turn === 'copy'))
  assert.equal(crowd.agents.filter(one => one.here && one.mood === 'copy').length, 0)
})

test('walk up to the ones missing class and they think you are sir', () => {
  const crowd = createCrowd(site('high'), STONE_SEATS)
  const far: [number, number] = [171, 150]
  for (let tick = 0; tick < 100; tick++) crowd.step(0.1, around(10.5, tick * 0.1, far, 'working'))
  const bunk = crowd.turns().find(turn => turn.turn === 'bunk')
  if (!bunk) return
  let heard = ''
  for (let tick = 100; tick < 200; tick++) {
    crowd.step(0.1, around(10.5, tick * 0.1, [bunk.x + 2, bunk.z + 2], 'working'))
    heard += (crowd.cue()?.text ?? '') + '|'
  }
  assert.ok(heard.includes('is that sir') && heard.includes('false alarm. deal'), heard.replace(/\|+/g, '|'))
})

test('wave and the nearest few wave back', () => {
  const crowd = createCrowd(site('high'), STONE_SEATS)
  for (let tick = 0; tick < 300; tick++) crowd.step(0.1, around(8.4, tick * 0.1, CSE, 'working'))
  const one = crowd.agents.find(each => each.here && each.mood === 'copy')!
  const at: [number, number] = [one.x + 2.5, one.z + 2.5]
  for (let tick = 300; tick < 330; tick++) crowd.step(0.1, { ...around(8.4, tick * 0.1, at, 'working', ACT.wave), ex: at[0], ez: at[1] })
  assert.ok(crowd.agents.some(each => each.here && each.act === ACT.wave), 'nobody waved back')
})

test('the new lines are small too, and belong to their hour', () => {
  for (const text of everyLine()) {
    assert.equal(text, text.toLowerCase())
    assert.ok(text.length <= 60 && !/[!\u{1F300}-\u{1FAFF}]/u.test(text), text)
  }
  const moods: [Mood, number][] = [['copy', 13], ['lab', 13], ['xerox', 13], ['bunk', 13], ['tea', 22.5], ['cram', 9], ['after', 13], ['lazy', 13], ['messq', 13], ['board', 13], ['match', 17.5], ['call', 21]]
  for (const [mood, hour] of moods) for (let i = 0; i < 20; i++) assert.ok(smallTalk(mood, hour, 0, i / 20).length > 0, mood)
  const sunday = new Set(Array.from({ length: 300 }, (_, i) => smallTalk('walk', 10, 0, i / 300, 'holiday')))
  assert.ok(![...sunday].some(text => text.startsWith('did he take attendance')) && [...sunday].some(text => text.startsWith('outing or sleep')))
  const exam = new Set(Array.from({ length: 300 }, (_, i) => smallTalk('walk', 9, 0, i / 300, 'exam')))
  assert.ok([...exam].some(text => text.startsWith('which hall')) && ![...exam].some(text => text.startsWith('give me proxy')))
})

test('nothing is said twice in a visit, and somebody alone is not left waiting for an answer', () => {
  const said = new Set<string>()
  for (let i = 0; i < 400; i++) {
    const text = smallTalk('walk', 9.2, 0, (i * 0.618) % 1, 'working', said)
    assert.ok(!said.has(text), text)
    if (text) said.add(text)
  }
  assert.ok(said.size >= 12, `${said.size} things to say on the way to class`)
  assert.equal(smallTalk('walk', 9.2, 0, 0.5, 'working', said), '')
  for (let i = 0; i < 60; i++) assert.equal(halves(smallTalk('copy', 8.5, 0, i / 60, 'working', undefined, true)).length, 1)
  for (const remark of Object.values(REMARKS)) assert.ok(halves(remark).length <= 2)
})

test('arrive at the clock tower at any waking hour and there are people in front of you', () => {
  const [at, look]: [number, number][] = [[-1.5, -10.7], [-0.98, -0.2]]
  for (const tier of ['low', 'high'] as const) for (const [hour, kind] of [[8.4, 'working'], [13, 'working'], [17.4, 'working'], [17.4, 'holiday'], [9, 'exam']] as const) {
    const crowd = createCrowd(site(tier), STONE_SEATS)
    let seen = 0
    for (let tick = 0; tick < 300; tick++) {
      crowd.step(0.1, { ...around(hour, tick * 0.1, at, kind), ez: at[1], fx: look[0], fz: look[1] })
      if (tick % 10 === 0) seen += crowd.agents.filter(one => one.here && Math.hypot(one.x - at[0], one.z - at[1]) < 45 && (one.x - at[0]) * look[0] + (one.z - at[1]) * look[1] > 0).length
    }
    assert.ok(seen / 30 >= 3, `${tier}, ${hour} on a ${kind} day: ${(seen / 30).toFixed(1)} people in front of you`)
  }
})

test('put down somewhere else on the campus, you find it already busy', () => {
  for (const tier of ['low', 'high'] as const) {
    const crowd = createCrowd(site(tier), STONE_SEATS)
    // A while outside a hostel first, then set down at the tower, looking straight at the steps.
    for (let tick = 0; tick < 100; tick++) crowd.step(0.1, { ...around(17.4, tick * 0.1, [318, 172], 'working'), ez: 172, fx: -0.88, fz: -0.47 })
    for (let tick = 100; tick < 110; tick++) crowd.step(0.1, { ...around(17.4, tick * 0.1, [-1.5, -10.7], 'working'), ez: -10.7, fx: -0.98, fz: -0.2 })
    const song = crowd.turns().find(show => show.turn === 'song')
    assert.ok(song && Math.hypot(song.x + 1.5, song.z + 10.7) < 24, `${tier}: nobody is singing on the steps`)
  }
})

test('a figure that goes gives back the rows it was drawn from', () => {
  const scene = new THREE.Scene()
  const gone = new Set<THREE.Object3D>()
  const watch = (root: THREE.Object3D) => {
    const meshes: THREE.InstancedMesh[] = []
    root.traverse(object => {
      if (!(object instanceof THREE.InstancedMesh)) return
      meshes.push(object)
      object.addEventListener('dispose', () => gone.add(object))
    })
    return meshes
  }
  for (const tier of ['low', 'mid', 'high'] as const) {
    const figures = new Figures(scene, 20, tier)
    const meshes = watch(scene)
    assert.ok(meshes.length >= 3)
    figures.dispose()
    assert.equal(scene.children.length, 0)
    for (const mesh of meshes) assert.ok(gone.has(mesh), `${tier}: ${mesh.name} kept its rows`)
  }
  const one = createFigure(7)
  const meshes = watch(one.object)
  one.dispose()
  for (const mesh of meshes) assert.ok(gone.has(mesh), `${mesh.name} kept its rows`)
})

/**
 * The part of the figures' shader that places the legs, run as script. The arithmetic is the same in both languages; the
 * built-in functions are given the worst answer a graphics card is known to give at the edges.
 */
function legs() {
  const cut = (from: string, to: string) => {
    const [a, b] = [POSE.indexOf(from), POSE.indexOf(to)]
    assert.ok(a >= 0 && b > a, `the shader no longer has ${from}`)
    return POSE.slice(a, b)
  }
  const script = (text: string) => text.replace(/\/\/.*$/gm, '').replace(/\bfloat /g, 'let ')
  const [foot, reach] = [cut('void footfall', '// Thigh and knee'), cut('void reachLeg', 'void pose(')]
  const inner = (text: string) => script(text.slice(text.indexOf('{') + 1, text.lastIndexOf('}')))
  const main = script(cut('float run=smoothstep', 'float twist='))
    .replace(/footfall\((.*?),z([LR]),y\2,tip\2\);/g, '[z$2,y$2,tip$2]=footfall($1);').replace(/reachLeg\((.*?),th([LR]),kn\2\);/g, '[th$2,kn$2]=reachLeg($1);')
  const built = {
    min: Math.min, max: Math.max, sin: Math.sin, cos: Math.cos, sqrt: Math.sqrt, acos: Math.acos,
    fract: (a: number) => a - Math.floor(a), mix: (a: number, b: number, t: number) => a * (1 - t) + b * t, vec2: (x: number, y: number) => [x, y], length: ([x, y]: number[]) => Math.hypot(x, y),
    smoothstep: (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return a < b ? t * t * (3 - 2 * t) : NaN },
    pow: (a: number, b: number) => (a < 0 ? NaN : a ** b), atan: (y: number, x?: number) => (x === undefined ? Math.atan(y) : y === 0 ? Math.PI : Math.atan2(y, x)),
  }
  return new Function(...Object.keys(built), 'u', 'stride', 'seed', 't', `
    const footfall=(u,reach,share,shift,run)=>{let z,y,tip;${inner(foot)};return [z,y,tip]}
    const reachLeg=(z,drop)=>{let th,kn;${inner(reach)};return [th,kn]}
    ${main};return {left:[thL,knL,ftL],right:[thR,knR,ftR],rise}`).bind(null, ...Object.values(built)) as (u: number, stride: number, seed: number, t: number) => { left: number[]; right: number[]; rise: number }
}

test('somebody standing still has both feet on the floor and both legs under them', () => {
  const pose = legs()
  // Thigh and shin are each 0.4 long, and the hip is 0.8 above the ankle.
  const ankle = ([thigh, knee]: number[], rise: number) => ({ ahead: 0.4 * Math.sin(thigh) + 0.4 * Math.sin(thigh - knee), up: 0.8 + rise - 0.4 * Math.cos(thigh) - 0.4 * Math.cos(thigh - knee) })
  for (const u of [0, 0.25, 0.5, 0.731]) for (const seed of [0, 0.37, 0.9]) for (let t = 0; t < 40; t += 0.7) {
    const { left, right, rise } = pose(u, 0, seed, t)
    for (const leg of [left, right]) {
      const { ahead, up } = ankle(leg, rise)
      assert.ok(Math.abs(up) < 0.03, `an ankle ${up.toFixed(2)} off the floor at ${u}`)
      assert.ok(Math.abs(ahead) < 0.09, `a foot ${ahead.toFixed(2)} ahead of the hip at ${u}`)
      assert.ok(Math.abs(leg[0]) < 0.3 && Math.abs(leg[2]) < 0.4, `a thigh turned by ${leg[0].toFixed(2)}`)
    }
  }
  // And walking still takes the feet somewhere.
  const { left, right, rise } = pose(0.1, 1.4, 0.4, 3)
  assert.ok(Math.abs(ankle(left, rise).ahead - ankle(right, rise).ahead) > 0.3)
})
