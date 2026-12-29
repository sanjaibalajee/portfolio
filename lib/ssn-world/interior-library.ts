import * as THREE from 'three'
import { ACT, blankDraw, Figures, SEAT } from './figure'
import { random } from './geo'
import { interiorOf, type Fittings, type Tools } from './interior'
import { buildLibrary, type Scenery } from './interior-library-build'
import { dateText, dayOf, daysLate, dueDate, loadCard, saveCard, search, titleOf } from './interior-library-card'
import { setBrightness } from './interior-library-glass'
import { across, AISLE, ARRIVE, DEPART, DOORS, FLAGS, HALL, NOTE_SPOTS, PLAN, RACKS, SCREENS as SCREEN_SEATS, SEAT_TOP, STACKS, standingRoom, TERMINALS } from './interior-library-plan'
import { createPanel } from './interior-panel'
import { someone } from './people-looks'
import {
  ARRIVALS, BAGS, BANISHED, clockTime, COOLER, COPIER, GATE, JOURNALS, KIOSK, NAPS, NO_ID, NOTES, NOTICES, outlook, RULES_TEXT, SCREENS, SHUSH, SIGN_FIRST, SLEEPERS, TITLES, TROLLEY, UNLIT,
} from './interior-words'
import type { Stage, System } from './stage'

/** Something to do at a spot of the plan. `text` returning null means there is nothing to offer just now. */
type Thing = { x: number; z: number; reach: number; /** Wins over a chair beside it. */ first?: boolean; text: () => string | null; run: () => void }
/** Someone in the room, where they are on the campus. `look` is their row in the table of looks; `nod` is how far their head is down. */
type Reader = { x: number; y: number; z: number; yaw: number; look: number; seed: number; act: number; chair: number; remark: number; nod: number }

const CROWD = { low: 7, mid: 13, high: 18 }
const LIBRARIAN = ['"yes?" you have no question. you nod and go.', 'she is covering a book in brown paper, with great care.', '"closing time is when i say it is."', '"the book you want is issued. it is always issued."']
const short = (name: string) => name.split(/[,:]/)[0]

/** The library opens at 8 and shuts at half past eight in the evening. */
const isOpen = (hour: number) => hour >= 8 && hour < 20.5
/** How many of the seats are taken at a given hour: fullest after classes, one person who has not been noticed after closing. */
function attendance(hour: number) {
  if (!isOpen(hour)) return 0.08
  if (hour < 9.5) return 0.4
  return hour > 15.5 && hour < 19.5 ? 1 : 0.7
}

/** The Central Library: what you can do inside it. The room itself is drawn by interior-library-build.ts. */
export function createLibrary(stage: Stage): System {
  const { player, bus, air } = stage
  const host = interiorOf(stage)
  const room = standingRoom()
  /** The player on the plan, which is what everything below is measured on. */
  const here = () => across(player.position.x, player.position.z)
  const card = loadCard()
  const panel = createPanel(stage.renderer.domElement.parentElement)
  const next = random(Math.floor(stage.now() / 3600000))
  const pick = <T>(list: readonly T[]) => list[Math.floor(next() * list.length)]
  const say = (text: string, tone: 'good' | 'bad' | 'plain' = 'plain') => bus.emit('say', { text, tone })
  const sound = (kind: 'paper' | 'clink' | 'sip') => bus.emit('sound', { kind, at: player.position })
  const today = () => dayOf(stage.now())
  const inside = () => host.inside === 'library'

  /** A book looked up and not yet fetched, and one taken off the shelf and not yet issued. */
  let wanted: string | null = null
  let inHand: string | null = null
  let noise = 0
  let strikes = 0
  let hushed = -10
  let asked = false
  let beeped = false
  let pending: { at: number; text: string } | null = null
  let page = 0
  let notice = 0
  let openedAt: { x: number; z: number } | null = null
  const remarked = new Set<number>()
  const goal = { text: '', at: new THREE.Vector3(), kind: 'goal' as const, reach: 70 }

  const rackFor = (flag: number) => PLAN.stacks.find(rack => rack.flag === flag) ?? PLAN.stacks[0]
  const show = (view: Parameters<typeof panel.show>[0]) => {
    const [x, z] = here()
    openedAt = { x, z }
    panel.show(view)
  }

  const read = (id: string) => {
    const title = titleOf(id) ?? TITLES[0]
    const turn = () => {
      page = (page + 1) % title.pages.length
      sound('paper')
      open()
    }
    const open = () => show({
      title: title.name, lines: [title.pages[page], `page ${page + 1} of ${title.pages.length}`],
      choices: [{ text: 'turn the page', run: turn }, { text: 'close the book', run: panel.close }],
    })
    open()
  }

  const nap = () => {
    panel.close()
    host.blink(() => {}, stage.still ? 0.8 : 2.4)
    pending = { at: stage.time + 2.6, text: pick(NAPS).replace('{time}', clockTime(air.hour)) }
  }

  const atTable = (seat: number) => {
    const screen = seat >= PLAN.chairs.length - SCREEN_SEATS.length
    const terminal = !screen && seat >= PLAN.chairs.length - SCREEN_SEATS.length - TERMINALS.length
    const mine = card.loan?.id ?? inHand
    const left = TITLES[seat % TITLES.length]
    const chair = PLAN.chairs[seat]
    const view = views.find(each => Math.hypot(each.x - chair.x, each.z - chair.z) < 1.4)
    show({
      title: screen ? 'at the computer' : terminal ? 'at the catalogue' : 'at the table',
      choices: [
        ...(screen ? [{ text: 'use the computer', run: () => (panel.close(), say(pick(SCREENS))) }] : []),
        ...(terminal ? [{ text: 'search the catalogue', run: catalogue }] : []),
        ...(mine ? [{ text: `read "${short(titleOf(mine)!.name)}"`, note: 'your book', run: () => read(mine) }] : []),
        ...(screen || terminal ? [] : [{ text: `read "${short(left.name)}"`, note: 'someone left it here', run: () => read(left.id) }]),
        ...(view ? [{ text: 'look out of the window', run: () => (panel.close(), view.run()) }] : []),
        { text: 'put your head down', note: 'five minutes', run: nap },
        { text: 'get up', run: () => (panel.close(), (player.seated = false)) },
      ],
    })
  }

  const catalogue = () => show({
    title: 'catalogue',
    search: {
      hint: 'title or subject',
      find: query => search(query, card.loan?.id ?? null).map(({ name, shelf, status, title }) => ({
        text: name, note: `${shelf} · ${status}`,
        run() {
          panel.close()
          if (!title) return say(`${short(name)}: ${status}.`)
          if (card.loan?.id === title.id) return say('you already have it. it is in your hand, or should be.')
          wanted = title.id
          say(`${title.shelf}, the rack marked ${FLAGS[title.flag]}. on shelf, the screen claims.`)
        },
      })),
    },
  })

  const signIn = () => {
    card.visits++
    card.signed = today()
    saveCard(card)
    sound('paper')
    say(asked
      ? `you sign the "forgot id" register at ${clockTime(air.hour)}. it is thicker than the other one.`
      : `you sign in at ${clockTime(air.hour)}. visit ${card.visits}, in handwriting that is not improving.`)
  }

  const desk = () => {
    if (inHand) {
      if (card.signed !== today()) return say('"register." she does not look up.')
      if (card.loan) return say('"five are allowed. you have not finished the first one. bring it back."')
      card.loan = { id: inHand, due: dueDate(stage.now()) }
      inHand = null
      saveCard(card)
      sound('clink')
      return say(`stamped. due back on ${dateText(card.loan.due)}. "after that it is ten rupees a day."`, 'good')
    }
    if (!card.loan) return say(pick(LIBRARIAN))
    const late = daysLate(card.loan.due, stage.now())
    card.loan = null
    saveCard(card)
    sound('clink')
    say(late
      ? `${late} ${late === 1 ? 'day' : 'days'} late. the fine is ₹${late * 10}. she writes it down, looks at you, and lets it go. this once.`
      : 'returned on time. the librarian looks faintly surprised.', late ? 'bad' : 'good')
  }

  const browse = (flag: number) => {
    const title = wanted && titleOf(wanted)?.flag === flag ? titleOf(wanted) : null
    if (title) {
      wanted = null
      inHand = title.id
      sound('paper')
      return say(`"${short(title.name)}". it was where the catalogue said. mark the date.`, 'good')
    }
    const here = TITLES.filter(each => each.flag === flag && each.id !== inHand && each.id !== card.loan?.id)
    if (!here.length || inHand) return say('rows of spines. none of them is the one on the syllabus.')
    inHand = pick(here).id
    sound('paper')
    say(`you pull out "${short(titleOf(inHand)!.name)}". take it to the issue desk, or carry it about looking busy.`)
  }

  const rules = () => show({ title: 'central library rules', lines: RULES_TEXT.map((rule, i) => `${i + 1}. ${rule}`), choices: [{ text: 'follow them', note: 'from tomorrow', run: panel.close }] })

  /** Windows low enough to look out of. Filled in once the room is built. */
  const views: Thing[] = []
  const things: Thing[] = [
    { x: -67.1, z: 202.7, reach: 1.3, text: () => (card.signed === today() ? null : asked ? 'sign the other register' : 'sign the register'), run: signIn },
    { x: -72.1, z: 202.5, reach: 1.3, text: () => 'leave your bag', run: () => say(pick(BAGS)) },
    { x: -69.7, z: 204.6, reach: 1.7, text: () => (inHand ? `issue "${short(titleOf(inHand)!.name)}"` : card.loan ? 'return your book' : 'talk to the librarian'), run: desk },
    { x: -66.4, z: 204.5, reach: 1, text: () => 'try the self issue kiosk', run: () => (sound('clink'), say(KIOSK)) },
    { x: -73.7, z: 210.4, reach: 1.5, first: true, text: () => 'search the catalogue', run: catalogue },
    { x: -59.1, z: HALL.z1 - 0.9, reach: 1.2, text: () => 'read the rules', run: rules },
    { x: -80.8, z: 203.6, reach: 1.5, text: () => 'pick up a journal', run: () => (sound('paper'), say(pick(JOURNALS))) },
    { x: -80.8, z: 206.6, reach: 1.5, text: () => 'pick up a journal', run: () => (sound('paper'), say(pick(JOURNALS))) },
    { x: -79.6, z: 202.6, reach: 1.2, text: () => 'look at the new arrivals', run: () => say(pick(ARRIVALS)) },
    { x: -76.3, z: 202.7, reach: 1.3, text: () => 'drink some water', run: () => (sound('sip'), say(COOLER)) },
    { x: -48.1, z: 210, reach: 1.3, text: () => 'look at the xerox machine', run: () => say(COPIER) },
    { x: -47.2, z: 212.6, reach: 1.6, text: () => 'look into the glass cases', run: () => say(UNLIT) },
    { x: -53.8, z: 217.5, reach: 1.2, text: () => 'look at the trolley', run: () => say(TROLLEY) },
  ]
  for (const { x0, x1 } of DOORS) things.push({ x: (x0 + x1) / 2, z: HALL.z1 - 0.7, reach: 1, text: () => 'read the notice on the door', run: () => say(NOTICES[notice++ % NOTICES.length]) })
  for (const rack of PLAN.stacks) {
    things.push({
      x: (rack.x0 + rack.x1) / 2, z: rack.north ? AISLE.z0 + 0.5 : AISLE.z1 - 0.5, reach: RACKS.pitch / 2,
      text: () => (wanted && rackFor(titleOf(wanted)!.flag) === rack ? `take "${short(titleOf(wanted)!.name)}"` : `browse ${FLAGS[rack.flag]}`),
      run: () => browse(rack.flag),
    })
  }
  NOTE_SPOTS.forEach((row, i) => things.push({
    x: RACKS.from + (row + 0.5) * RACKS.pitch, z: 226.4, reach: 0.75,
    text: () => (card.notes.includes(i) ? 'read the slip again' : 'pull out the slip of paper'),
    run() {
      sound('paper')
      if (!card.notes.includes(i)) {
        card.notes.push(i)
        saveCard(card)
      }
      say(`"${NOTES[i]}" (${card.notes.length} of ${NOTES.length} found)`, 'good')
    },
  }))

  function* build(group: THREE.Group, tools: Tools): Generator<unknown, Fittings> {
    const [left, back] = across(0, 0)
    group.position.set(left, 0, back)
    group.rotation.y = Math.PI
    const scenery: Scenery = yield* buildLibrary(group, tools.windows, stage.tier)
    yield
    const before = new Set(stage.scene.children)
    const figures = new Figures(stage.scene, 26, stage.tier)
    const drawn = stage.scene.children.filter(child => !before.has(child))
    for (const window of scenery.windows) {
      const [x, z] = [window.x - window.out[0] * 0.75, window.z - window.out[1] * 0.75]
      const [outX, outZ] = across(window.x + window.out[0] * 0.9, window.z + window.out[1] * 0.9)
      const from = new THREE.Vector3(outX, 1.7, outZ)
      const to = new THREE.Vector3(outX - window.out[0] * 60, from.y - 5, outZ - window.out[1] * 60)
      views.push({
        x, z, reach: 1.25, text: () => 'look out of the window',
        run() {
          host.peek(from, to, stage.still ? 3 : 4.5)
          say(outlook(air.hour, air.night, air.rain, air.cloud))
        },
      })
    }
    things.push(...views)
    yield

    // Who is reading where. The same people each visit; how many of them have turned up depends on the hour.
    const seeded = random(4127)
    // The first table, by the glass and facing the notice wall, is kept free: it is the one in the photograph.
    const order = PLAN.chairs.map((_, i) => i).slice(6).sort(() => seeded() - 0.5)
    const stand = <T extends Reader>(reader: T): T => {
      const [x, z] = across(reader.x, reader.z)
      return { ...reader, x, z, yaw: reader.yaw + Math.PI }
    }
    const readers: Reader[] = order.slice(0, CROWD[stage.tier]).map((chair, i) => {
      const seat = PLAN.chairs[chair]
      const remark = i % 5 === 1 ? Math.floor(i / 5) % SLEEPERS.length : -1
      figures.setLook(i, someone('student', 300 + i))
      // Readers look down at the page; the ones worth a remark have gone further.
      return stand({ x: seat.x, y: SEAT_TOP - SEAT, z: seat.z, yaw: seat.yaw, look: i, seed: seeded(), act: ACT.seat, chair, remark, nod: remark === 0 || remark === 3 ? -1 : -0.4 - seeded() * 0.2 })
    })
    const desks: Reader[] = [
      { x: -69.7, y: SEAT_TOP - SEAT, z: 206.75, yaw: 0, look: 60, seed: 0.3, act: ACT.seat, chair: -1, remark: -1, nod: -0.1 },
      { x: -69.75, y: SEAT_TOP - SEAT, z: 202.7, yaw: -Math.PI / 2, look: 61, seed: 0.7, act: ACT.seat, chair: -1, remark: -1, nod: -0.3 },
    ].map(stand)
    const sleeper = stand({ x: RACKS.from + 3.5 * RACKS.pitch, y: 0, z: 227.2, yaw: 0, look: 62, seed: 0.5, act: ACT.floor, chair: -2, remark: 2, nod: -0.5 })
    figures.setLook(60, someone('staff', 5))
    figures.setLook(61, someone('guard', 2))
    figures.setLook(62, someone('student', 77))
    let present = 0
    /** The camera on the plan. */
    const eye = new THREE.PerspectiveCamera()
    const about = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI)
    const draw = blankDraw()
    const matrix = new THREE.Matrix4()
    const turn = new THREE.Quaternion()
    const at = new THREE.Vector3()
    const size = new THREE.Vector3()
    const up = new THREE.Vector3(0, 1, 0)
    const gaze = new THREE.Vector3()
    let spin = 0

    const people = () => {
      present = Math.round(readers.length * attendance(air.hour))
      const { camera } = stage
      figures.begin(camera)
      camera.getWorldDirection(gaze)
      const add = (reader: Reader) => {
        // Nobody behind you is drawn. They cast no shadow in here that would give them away.
        if ((reader.x - camera.position.x) * gaze.x + (reader.z - camera.position.z) * gaze.z < -1.2) return
        draw.x = reader.x
        draw.y = reader.y
        draw.z = reader.z
        draw.yaw = reader.yaw
        draw.ground = 0
        draw.look = reader.look
        draw.seed = reader.seed
        draw.act = reader.act
        draw.gazePitch = reader.nod
        draw.weight = 1
        figures.add(draw)
        const { x, z } = player.position
        if (reader.remark < 0 || remarked.has(reader.chair) || Math.hypot(reader.x - x, reader.z - z) > 1.7) return
        remarked.add(reader.chair)
        say(SLEEPERS[reader.remark])
      }
      for (let i = 0; i < present; i++) if (readers[i].chair !== host.seat) add(readers[i])
      desks.forEach(add)
      // From the hall he is hidden by the racks.
      if (eye.position.z > HALL.z1) add(sleeper)
      figures.end()
    }

    /** How far each door to the stacks stands open, 0 to 1. */
    const ajar = DOORS.map(() => 0)
    const swing = (delta: number) => {
      const [x, z] = here()
      let moved = false
      DOORS.forEach(({ x0, x1 }, i) => {
        const wanted = Math.hypot((x0 + x1) / 2 - x, (HALL.z1 + STACKS.z0) / 2 - z) < 1.9 ? 1 : 0
        if (ajar[i] === wanted) return
        ajar[i] = stage.still ? wanted : THREE.MathUtils.clamp(ajar[i] + Math.sign(wanted - ajar[i]) * delta * 2.2, 0, 1)
        const angle = -1.75 * THREE.MathUtils.smoothstep(ajar[i], 0, 1)
        scenery.doors.setMatrixAt(i, matrix.compose(at.set(x0, 0, HALL.z1 + 0.12), turn.setFromAxisAngle(up, angle), size.setScalar(1)))
        moved = true
      })
      if (moved) scenery.doors.instanceMatrix.needsUpdate = true
    }

    const fittings = (delta: number) => {
      const { lamps, gain } = host.light
      spin += stage.still ? 0 : delta * 9
      const { camera } = stage
      const [x, z] = across(camera.position.x, camera.position.z)
      eye.position.set(x, camera.position.y, z)
      eye.quaternion.multiplyQuaternions(about, camera.quaternion)
      eye.fov = camera.fov
      eye.aspect = camera.aspect
      scenery.look(eye)
      if (scenery.fans.visible) {
        scenery.fanAt.forEach(([x, y, z], i) => scenery.fans.setMatrixAt(i, matrix.compose(at.set(x, y, z), turn.setFromAxisAngle(up, spin + i * 1.3), size.setScalar(1))))
        scenery.fans.instanceMatrix.needsUpdate = true
      }
      swing(delta)
      scenery.tubes.color.setScalar(gain * (0.6 + 0.9 * lamps))
      setBrightness(scenery.bright, air, host.light)
    }

    return {
      roof: scenery.roof,
      taken: seat => readers.slice(0, present).some(reader => reader.chair === seat),
      sat(seat) {
        panel.close()
        page = 0
        if (seat >= 0) say('you sit. the chair leans back slightly further than you expected.')
      },
      entered() {
        asked = false
        strikes = noise = 0
        remarked.clear()
        if (!isOpen(air.hour)) pending = { at: stage.time + 1.2, text: `it is ${clockTime(air.hour)}. the library opens at 8 and shuts at 8.30. nobody has told the lights.` }
        if (!card.loan) return
        const late = daysLate(card.loan.due, stage.now())
        const name = short(titleOf(card.loan.id)!.name)
        pending = { at: stage.time + 1.2, text: late ? `"${name}" was due on ${dateText(card.loan.due)}. the librarian has not forgotten.` : `you still have "${name}". due back on ${dateText(card.loan.due)}.` }
      },
      left() {
        panel.close()
        inHand = null
        figures.begin(stage.camera)
        figures.end()
      },
      update(delta) {
        fittings(delta)
        people()
        visit(delta)
      },
      dispose() {
        panel.close()
        figures.dispose()
        scenery.dispose()
        for (const mesh of drawn) {
          stage.scene.remove(mesh)
          if (mesh instanceof THREE.Mesh) mesh.geometry.dispose()
        }
      },
    }
  }

  /** Everything that depends on where the player is and what they are up to. */
  const visit = (delta: number) => {
    const [x, z] = here()
    if (pending && stage.time > pending.at) {
      say(pending.text)
      pending = null
    }
    if (openedAt && panel.open && Math.hypot(openedAt.x - x, openedAt.z - z) > 0.6) panel.close()
    if (!asked && z > 203.4 && card.signed !== today()) {
      asked = true
      say(NO_ID, 'bad')
      pending = { at: stage.time + 3.2, text: SIGN_FIRST }
    }
    // The gate by the door minds a book that nobody has issued.
    const atGate = z < 203.2 && x > -66 && x < -62
    if (atGate && !beeped && inHand) {
      sound('clink')
      say(GATE.replace('{title}', short(titleOf(inHand)!.name)), 'bad')
    }
    beeped = atGate
    if (wanted) {
      const rack = rackFor(titleOf(wanted)!.flag)
      goal.text = `rack: ${FLAGS[rack.flag]}`
      const [rackX, rackZ] = across((rack.x0 + rack.x1) / 2, rack.north ? rack.z1 : rack.z0)
      goal.at.set(rackX, 2.5, rackZ)
      stage.tags.push(goal)
    }
    noise = Math.max(0, noise - delta * 0.25)
    if (player.speed > 6.5) noise += delta * 1.1
    if (noise > 1.5 && stage.time - hushed > 4) {
      hushed = stage.time
      noise = 0
      if (++strikes >= 3) {
        say(BANISHED, 'bad')
        strikes = 0
        return host.leave()
      }
      say(SHUSH[strikes - 1], 'bad')
    }
    if (!player.enabled || panel.open) return
    if (host.seat >= 0) return stage.offer({ text: 'look at the table', distance: 0, run: () => atTable(host.seat) })
    for (const thing of things) {
      const away = Math.hypot(thing.x - x, thing.z - z)
      if (away > thing.reach) continue
      const text = thing.text()
      if (text) stage.offer({ text, distance: thing.first ? away * 0.3 : away, run: thing.run })
    }
  }

  const stopJump = bus.on('jump', () => {
    if (inside()) noise += 0.9
  })

  host.add({
    id: 'library', room, arrive: { at: across(...ARRIVE.at), look: across(...ARRIVE.look) }, depart: DEPART,
    door: { at: [DEPART.at[0], DEPART.at[1] - 0.6], text: 'go into the library', reach: 3 },
    exit: { at: across(ARRIVE.at[0], ARRIVE.at[1] - 0.5), text: 'leave the library', reach: 1.5 },
    light: { day: 0.6, lamps: 1.4, always: 0.7 },
    seats: PLAN.chairs.map(seat => {
      const [x, z] = across(seat.x, seat.z)
      return { x, z, yaw: seat.yaw + Math.PI, floor: 0 }
    }),
    build,
  })

  return {
    update() {},
    dispose() {
      stopJump()
      panel.dispose()
    },
  }
}
