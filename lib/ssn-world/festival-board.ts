import * as THREE from 'three'
import { clockWords, dayOf, eventsAt, festivalOn, isExamWeek, MINUTE, nextFew, whenWords, WORDS } from './festival-calendar'
import { awayFrom, chance, createBin, painted, taking, type Kit, type Maker, type Show } from './festival-kit'
import { wantCalendar } from './festival-tell'
import { clearNear } from './footing'
import { matter, Mould } from './landmark-kit'
import { AVENUE_TURN } from './landmark-terrace'
import { ACT } from './people-acts'
import { PLACES, TOWER } from './places'

const [WIDE, TALL] = [640, 512]
const FACE = 'ui-rounded, "Trebuchet MS", sans-serif'

/** What is on, chalked up beside the tower steps. Rubbed out and written again once a minute. */
export function createBoard({ stage }: Kit): Show {
  const bin = createBin(stage)
  const [x, z] = clearNear(stage, TOWER[0] + Math.cos(AVENUE_TURN - 0.17) * 31.7, TOWER[1] + Math.sin(AVENUE_TURN - 0.17) * 31.7)
  const y = stage.ground.heightAt(x, z)
  const facing = PLACES.find(({ id }) => id === 'tower')!.at
  const turn = Math.atan2(facing[0] - x, facing[1] - z)
  const m = new Mould()
  for (const side of [-0.78, 0.78]) m.bar([side, 0, 0], [side, 2.02, 0], 0.07, '#6e4a2c')
  m.box(0, 0.78, 0, 1.6, 1.24, 0.05, '#6e4a2c')
  m.box(0, 2.02, 0.02, 1.76, 0.07, 0.24, '#8b3a2f')
  m.box(0, 0.74, 0.07, 1.4, 0.03, 0.09, '#8a6238')
  m.box(0.4, 0.77, 0.08, 0.09, 0.02, 0.025, '#f4f0e2')
  const stand = bin.add(new THREE.Mesh(m.geometry(), matter()), 'board')
  const slate = painted(WIDE, TALL, () => {})
  const face = bin.add(new THREE.Mesh(new THREE.PlaneGeometry(1.46, 1.168), new THREE.MeshLambertMaterial({ map: slate, emissiveMap: slate, emissive: '#ffffff', emissiveIntensity: 0.1 })), 'board-face')
  stand.position.set(x, y, z)
  stand.rotation.y = face.rotation.y = turn
  face.position.set(x + Math.sin(turn) * 0.028, y + 1.4, z + Math.cos(turn) * 0.028)
  stand.castShadow = stage.tier !== 'low'
  bin.fix()

  const write = (now: number) => {
    const brush = (slate.image as HTMLCanvasElement).getContext('2d')
    if (!brush) return
    brush.fillStyle = '#23342c'
    brush.fillRect(0, 0, WIDE, TALL)
    brush.fillStyle = 'rgb(255 255 255 / .03)'
    for (let i = 0; i < 26; i++) brush.fillRect(chance(i) * WIDE - 60, chance(i * 2.7) * TALL, 120 + chance(i * 3) * 220, 10)
    brush.textBaseline = 'alphabetic'
    brush.textAlign = 'left'
    brush.fillStyle = '#f4f0e2'
    brush.font = `700 46px ${FACE}`
    brush.fillText("what's on", 34, 64)
    brush.textAlign = 'right'
    brush.font = `500 26px ${FACE}`
    brush.fillStyle = '#d9d3bf'
    brush.fillText(clockWords(now), WIDE - 34, 60)
    const today = dayOf(now)
    const lines = [...eventsAt(now), ...nextFew(now, 5)].slice(0, 5)
    lines.forEach((event, i) => {
      const top = 126 + i * 66
      brush.textAlign = 'left'
      brush.font = `600 32px ${FACE}`
      brush.fillStyle = i ? '#f4f0e2' : '#ffd66b'
      brush.fillText(WORDS[event.kind](event).name, 34, top, 330)
      brush.font = `500 21px ${FACE}`
      brush.fillStyle = '#b9c2b2'
      brush.fillText(event.where, 34, top + 25, 420)
      brush.textAlign = 'right'
      brush.font = `600 26px ${FACE}`
      brush.fillStyle = '#f4f0e2'
      brush.fillText(whenWords(event, now).replace('some time ', ''), WIDE - 34, top, 270)
    })
    brush.textAlign = 'left'
    brush.font = `500 22px ${FACE}`
    brush.fillStyle = '#ffd66b'
    const feast = festivalOn(today)
    brush.fillText(isExamWeek(today) ? 'exam week. whisper.' : feast ? `the campus is dressed for ${feast.name}` : 'subject to weather and attendance', 34, TALL - 26)
    slate.needsUpdate = true
  }
  const look = () => {
    wantCalendar()
    window.dispatchEvent(new CustomEvent('ssn-open', { detail: 'games' }))
  }
  let written = -1
  return {
    update() {
      face.material.emissiveIntensity = 0.1 + stage.air.night * 0.55
      const now = stage.now()
      const minute = Math.floor(now / MINUTE)
      if (minute !== written) {
        written = minute
        write(now)
      }
      const away = awayFrom(stage, x, z)
      if (away < 2.8 && stage.player.enabled) stage.offer({ text: 'see what is on', distance: away, run: look })
    },
    dispose: () => bin.empty(matter()),
  }
}

/** Exam week: a banner nobody argues with, and people walking up and down with books. */
export const quietShow: Maker = ({ stage, troupe, of }) => {
  const bin = createBin(stage)
  const spot = (out: number, side: number) => {
    const turn = AVENUE_TURN + side / out
    return [TOWER[0] + Math.cos(turn) * out, TOWER[1] + Math.sin(turn) * out] as const
  }
  const [a, b] = [spot(39.6, 3.4), spot(39.6, 8.4)]
  const m = new Mould()
  for (const [x, z] of [a, b]) m.tube([x, 0, z], [x, 3, z], 0.05, '#b9924f', 'plain', 6)
  bin.add(new THREE.Mesh(m.geometry(), matter()), 'quiet-poles')
  const cloth = painted(1024, 224, brush => {
    brush.fillStyle = '#efe9da'
    brush.fillRect(0, 0, 1024, 224)
    brush.fillStyle = '#243b66'
    brush.textAlign = 'center'
    brush.font = `700 92px ${FACE}`
    brush.fillText('quiet please', 512, 104)
    brush.font = `500 48px ${FACE}`
    brush.fillText('some people started on unit one today', 512, 178)
  }, stage.tier === 'low' ? 0.5 : 1)
  const sheet = bin.add(new THREE.Mesh(new THREE.PlaneGeometry(4.9, 1.07), new THREE.MeshLambertMaterial({ map: cloth, side: THREE.DoubleSide })), 'quiet')
  sheet.position.set((a[0] + b[0]) / 2, 2.4, (a[1] + b[1]) / 2)
  sheet.rotation.y = Math.PI / 2 - AVENUE_TURN
  bin.fix()
  const actors = troupe.hire(of(4, 7, 10), 4821)
  const books = [ACT.read]
  const beat = (i: number, at: number) => {
    const [from, to] = [spot(33 + (i % 5) * 1.5, -13 + (i % 3) * 3), spot(33 + (i % 5) * 1.5, 6 + (i % 4) * 2)]
    return Math.floor((at + i * 9) / (17 + i)) % 2 ? from : to
  }
  actors.forEach((actor, i) => {
    ;[actor.x, actor.z] = beat(i, 0)
    actor.pace = 0.75 + chance(i) * 0.3
  })
  let since = 1
  return {
    update(delta, at) {
      since += delta
      if (since < 1) return
      since = 0
      taking(actors, books, at, 0, 1)
      for (let i = 0; i < actors.length; i++) {
        const [x, z] = beat(i, at)
        actors[i].tx = x
        actors[i].tz = z
      }
    },
    dispose() {
      troupe.leave(actors)
      bin.empty(matter())
    },
  }
}
