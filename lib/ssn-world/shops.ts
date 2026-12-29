import * as THREE from 'three'
import { bitByBit } from './bit-by-bit'
import { BOARDS, LOST, XEROX } from './fun-place'
import { Kit } from './kit'
import { carriedMaterial, CARRIED, createHand, merged, tinted, type Carried } from './props'
import { purseOf } from './purse'
import { LAYOUT } from './shops-place'
import { SHOPS, type ShopId } from './shop-spots'
import { createDetail, fanShape, Sketch, TABLE_TOP, TABLES, type Spot } from './stalls'
import { boardSheet, paintBoards } from './stalls-boards'
import { lostSign, pinUp, xeroxSigns } from './stalls-notices'
import type { Stage, System, Tag } from './stage'
import type { Place, Point } from './types'

export { SHOPS }

type Item = {
  id: string
  text: string
  price: number
  /** What the menu says under it. */
  hint: string
  carry: Carried
  /** Seconds it takes to get through. */
  lasts: number
  /** How many visible bites or gulps that is. None for things that aren't eaten. */
  bites: number
  sound: 'sip' | 'crunch' | 'paper' | 'clink'
  said: string
  /** Said when the last of it has gone. */
  done?: string
}

/**
 * What each shop sells. The dishes at the two yard shops are ones seen in photos of them, listed on their boards, or remembered by people who ate there;
 * the prices are campus coins, not anybody's real prices. The stationery shop's list is made up.
 */
const MENUS: Record<ShopId, Item[]> = {
  vishwas: [
    { id: 'coffee', text: 'filter coffee', price: 4, hint: 'quicker on your feet for a while', carry: 'coffee', lasts: 24, bites: 0, sound: 'sip', said: 'filter coffee. things are about to get done' },
    { id: 'tea', text: 'tea', price: 3, hint: 'a small glass. you walk a little quicker', carry: 'tea', lasts: 22, bites: 3, sound: 'sip', said: 'tea. the afternoon may continue' },
    { id: 'samosa', text: 'samosa', price: 4, hint: 'hot. the crows will take an interest', carry: 'samosa', lasts: 30, bites: 0, sound: 'crunch', said: 'one samosa, in yesterday\'s newspaper', done: 'samosa finished. the crows have lost interest in you as a person' },
    { id: 'paper', text: 'a4 sheet', price: 1, hint: 'one sheet. it folds', carry: 'paper', lasts: 3, bites: 0, sound: 'paper', said: 'one sheet of paper. it wants to be a plane' },
    { id: 'pen', text: 'blue pen', price: 2, hint: 'will be borrowed', carry: 'pen', lasts: 75, bites: 0, sound: 'clink', said: 'a blue pen. guard it', done: 'someone borrowed your pen. that is the last you will see of it' },
  ],
  rishabs: [
    { id: 'tea', text: 'chai', price: 2, hint: 'a ribbed glass. you walk a little quicker', carry: 'tea', lasts: 24, bites: 3, sound: 'sip', said: 'chai, poured from a height. none was spilled, which is the show', done: 'glass empty. the afternoon may continue' },
    { id: 'dosa', text: 'ghee roast', price: 6, hint: 'longer than the tray it comes on', carry: 'dosa', lasts: 30, bites: 3, sound: 'crunch', said: 'ghee roast. it overhangs the tray at both ends, as is proper', done: 'only the banana leaf is left. do not eat the leaf' },
    { id: 'masaladosa', text: 'masala dosa', price: 5, hint: 'the potato is in the middle. so is the point', carry: 'masaladosa', lasts: 32, bites: 3, sound: 'crunch', said: 'masala dosa. everyone starts at the ends and saves the middle', done: 'masala dosa finished. there was, as always, too little chutney' },
    { id: 'vada', text: 'medu vada', price: 4, hint: 'two, with sambar. the crows will take an interest', carry: 'vada', lasts: 26, bites: 2, sound: 'crunch', said: 'two vadas. look up before you bite', done: 'vadas finished. the crows have lost interest in you as a person' },
    { id: 'friedrice', text: 'egg fried rice', price: 7, hint: 'a heaped plate. you will slow down', carry: 'friedrice', lasts: 32, bites: 3, sound: 'crunch', said: 'egg fried rice, heaped past what the plate was built for', done: 'plate cleared. a short nap is now the plan' },
    { id: 'c65', text: 'chicken 65', price: 8, hint: 'red. nobody knows why it is 65', carry: 'c65', lasts: 26, bites: 3, sound: 'crunch', said: 'chicken 65. nobody has ever explained the number', done: 'all gone. you are walking fast, towards water' },
    { id: 'rose', text: 'rose milk', price: 3, hint: 'pink, cold, sweeter than advertised', carry: 'rose', lasts: 20, bites: 3, sound: 'sip', said: 'rose milk. it is the colour of a highlighter and you regret nothing', done: 'rose milk gone. your teeth are filing a complaint' },
    { id: 'boost', text: 'cold boost', price: 4, hint: 'malt, milk, ice. you walk quicker for a while', carry: 'boost', lasts: 22, bites: 3, sound: 'sip', said: 'cold boost. the undissolved bit at the bottom is the best bit', done: 'cold boost gone. you got the bit at the bottom' },
    { id: 'soda', text: 'lime soda', price: 3, hint: 'fizzy. cures a heavy lunch', carry: 'soda', lasts: 18, bites: 3, sound: 'sip', said: 'lime soda. sweet or salt, he asked, and gave you both', done: 'the soda has done its work' },
    { id: 'water', text: 'water', price: 0, hint: 'free, as it should be', carry: 'water', lasts: 8, bites: 0, sound: 'sip', said: 'water from the cooler. free, as it should be' },
  ],
  snowcube: [
    { id: 'brownie', text: 'brownie with ice cream', price: 7, hint: 'hot under cold. the scoop will not wait', carry: 'brownie', lasts: 30, bites: 3, sound: 'crunch', said: 'brownie with ice cream. the scoop has started leaving already', done: 'brownie gone. the plate has been scraped, with dignity' },
    { id: 'toast', text: 'cheese corn toast', price: 5, hint: 'two triangles. the cheese stretches', carry: 'toast', lasts: 24, bites: 2, sound: 'crunch', said: 'cheese corn toast. the cheese will follow you for a while', done: 'toast finished. a string of cheese remains on your chin' },
    { id: 'lava', text: 'lava cake', price: 6, hint: 'tap it and see', carry: 'lava', lasts: 28, bites: 2, sound: 'crunch', said: 'lava cake. it looks solid. it is not', done: 'lava cake gone. the plate looks like a small crime' },
    { id: 'thick', text: 'coffee thick shake', price: 6, hint: 'thick enough to stand a straw in', carry: 'thick', lasts: 24, bites: 3, sound: 'sip', said: 'coffee thick shake. the straw is losing', done: 'the straw makes that noise. everyone looks' },
    { id: 'cone', text: 'soft serve cone', price: 4, hint: 'melts. faster at noon', carry: 'cone', lasts: 90, bites: 0, sound: 'sip', said: 'one cone. the clock has started' },
    { id: 'corn', text: 'sweet corn cup', price: 3, hint: 'hot, buttery, harmless', carry: 'corn', lasts: 24, bites: 0, sound: 'crunch', said: 'a cup of sweet corn. the one healthy decision today' },
  ],
}
/** Break times, when the queues are longer and so is the wait. */
/** Midnight to six: nobody queues, but the counter stays open for whoever turns up. */
const late = (hour: number) => hour < 6
const rush = (hour: number) => (hour > 10.5 && hour < 11) || (hour > 12.5 && hour < 13.75) || (hour > 16 && hour < 16.75)
type Shop = (typeof SHOPS)[number]

const COUNTER = 3.4
const LEAVE = 5.5
const DRAW = 190
const SOLID_PROBE: [number, number] = [0, -1.2]

export type Menu = { shop: string; title: string; items: { id: string; text: string; note: string; price: number }[] }

const CROWS = 4

function crowShape() {
  const dark = '#17171a'
  return merged([
    tinted(new THREE.SphereGeometry(0.1, 8, 6).scale(0.8, 0.8, 1.7), dark),
    tinted(new THREE.SphereGeometry(0.065, 8, 6).translate(0, 0.09, -0.17), '#3a3a40'),
    tinted(new THREE.ConeGeometry(0.02, 0.09, 5).rotateX(-Math.PI / 2).translate(0, 0.08, -0.27), '#101010'),
    tinted(new THREE.BoxGeometry(0.1, 0.012, 0.2).translate(0, 0.01, 0.24), dark),
    tinted(new THREE.BoxGeometry(0.42, 0.012, 0.2).translate(0.26, 0.03, 0), '#222226'),
    tinted(new THREE.BoxGeometry(0.42, 0.012, 0.2).translate(-0.26, 0.03, 0), '#222226'),
  ])
}

/** The shops and stalls: what they look like, what they sell, and what it does to you. Set up a little at a time. */
export function* startShops(stage: Stage) {
  const { player, bus, air, scene } = stage
  const purse = purseOf(stage)
  const light = stage.tier === 'low'
  const sketches = SHOPS.map(shop => new Sketch(shop, null, null, null, null))

  // If nobody laid the shops out with the map, build them here: you can then walk through the walls, but they are there.
  let hideKit: ((camera: THREE.Vector3) => void) | null = null
  if (!stage.ground.isSolid(...sketches[0].point(...SOLID_PROBE))) {
    const kit = new Kit({ reach: DRAW })
    for (const shop of SHOPS) LAYOUT[shop.id](new Sketch(shop, kit, null, null, null, light))
    hideKit = kit.build(scene)
  }

  const detail = createDetail()
  for (const shop of SHOPS) {
    LAYOUT[shop.id](new Sketch(shop, null, null, null, detail))
    yield
  }
  const signs = (spot: Spot) => new Sketch(spot, null, null, null, detail)
  for (const [i, spot] of BOARDS.entries()) {
    pinUp(signs(spot), i)
    yield
  }
  xeroxSigns(signs(XEROX))
  lostSign(signs(LOST))
  yield
  const titled = (id: ShopId) => ({ title: SHOPS.find(shop => shop.id === id)?.name ?? id, items: MENUS[id] })
  const boardGeometry = new THREE.BufferGeometry()
  boardGeometry.setAttribute('position', new THREE.Float32BufferAttribute(detail.position, 3))
  boardGeometry.setAttribute('uv', new THREE.Float32BufferAttribute(detail.uv, 2))
  boardGeometry.computeVertexNormals()
  // The boards glow a little after dark, as if the tubelight above each one were doing its job.
  const boardMaterial = new THREE.MeshLambertMaterial({ map: boardSheet(light ? 0.5 : 1), emissive: '#ffffff', emissiveIntensity: 0 })
  boardMaterial.emissiveMap = boardMaterial.map
  /** Lettering all of them in one go holds the page up. They are hung when the paint is dry, so nobody sees a blank one. */
  const paint = bitByBit(paintBoards(boardMaterial.map as ReturnType<typeof boardSheet>, { vishwas: titled('vishwas'), rishabs: titled('rishabs'), snowcube: titled('snowcube') }))
  const boards = new THREE.Mesh(boardGeometry, boardMaterial)
  yield
  const litMaterial = new THREE.MeshBasicMaterial({ color: '#f4f6f2', side: THREE.DoubleSide })
  const lit = new THREE.Mesh(merged(detail.lit.map(part => part.toNonIndexed())), litMaterial)
  yield
  const glass = new THREE.Mesh(
    merged(detail.glass.map(part => part.toNonIndexed())),
    new THREE.MeshLambertMaterial({ color: '#cfe3e6', transparent: true, opacity: 0.26, depthWrite: false }))
  yield
  const fans = new THREE.InstancedMesh(fanShape(), new THREE.MeshLambertMaterial({ color: '#d8d4c8' }), Math.max(1, detail.fans.length))
  fans.count = detail.fans.length
  boards.visible = false
  const parts = [boards, lit, glass, fans]
  for (const part of parts) {
    part.matrixAutoUpdate = false
    part.frustumCulled = false
    part.name = 'shops'
    scene.add(part)
  }
  boards.receiveShadow = true

  const lamps = [0, 1].map(() => {
    const lamp = new THREE.PointLight('#fff1d0', 0, 17, 1.6)
    scene.add(lamp)
    return lamp
  })
  /** Where each shop's lamp hangs: the average of its tubelights. */
  const lampAt = SHOPS.map(shop => {
    const near = detail.lamps.filter(lamp => Math.hypot(lamp.x - shop.x, lamp.z - shop.z) < 8)
    const middle = near.reduce((sum, lamp) => sum.add(lamp), new THREE.Vector3()).multiplyScalar(1 / Math.max(1, near.length))
    // A little out in front, so the counter's face and the people at it are lit too.
    return middle.add(new THREE.Vector3(Math.sin(shop.yaw) * 1.3, 0, Math.cos(shop.yaw) * 1.3))
  })
  const counters = sketches.map(sketch => sketch.point(0, 1.1))
  const tags = SHOPS.map((shop, i): Tag => ({ text: shop.name, at: new THREE.Vector3(shop.x, lampAt[i].y + 1.6, shop.z), kind: 'place', reach: 90 }))
  const order = SHOPS.map((_, i) => i)
  const away = SHOPS.map(() => 0)

  yield
  const hand = createHand(stage, carriedMaterial())
  yield
  const scoop = new THREE.Mesh(CARRIED.scoop(), hand.mesh.material)
  const strand = new THREE.Mesh(CARRIED.strand(), hand.mesh.material)
  strand.position.set(-0.04, 0.03, 0)
  strand.visible = false
  hand.mesh.add(strand)
  scoop.position.y = 0.105
  scoop.visible = false
  hand.mesh.add(scoop)

  yield
  const crows = new THREE.InstancedMesh(crowShape(), new THREE.MeshLambertMaterial({ vertexColors: true }), CROWS)
  crows.frustumCulled = false
  crows.visible = false
  crows.name = hand.mesh.name = 'shops'
  scene.add(crows)
  const flock = Array.from({ length: CROWS }, (_, i) => ({ at: new THREE.Vector3(), angle: i * 1.7 + 0.4, reach: 2.4 + i * 0.5, yaw: 0, wait: 0 }))
  let wanted = false

  let open: Shop | null = null
  let admitted = false
  let menu: Menu | null = null
  let item: Item | null = null
  let since = 0
  let bitten = 0
  let melt = 0
  let warned = false
  let tapped = false
  let shared = false
  let table = -1
  let stretch = 0
  const pace = { value: 1, left: 0, line: '' }
  let lent = 0
  const here = new THREE.Vector3()
  let token = 20 + Math.floor(Math.random() * 60)
  /** Paid for and being made. */
  let pending: { shop: Shop; item: Item; token: number; wait: number; ready: boolean; gone: number } | null = null
  const tokenTag: Tag = { text: '', at: new THREE.Vector3(), kind: 'goal', reach: 80 }
  const tables = TABLES.map(([u, v]) => {
    const [x, z] = sketches[1].point(u, v)
    return new THREE.Vector3(x, stage.ground.heightAt(x, z) + TABLE_TOP, z)
  })

  const say = (text: string, tone: 'good' | 'bad' | 'plain' = 'plain') => bus.emit('say', { text, tone })
  const sound = (kind: 'coin' | 'sip' | 'crunch' | 'paper' | 'clink' | 'shutter') => bus.emit('sound', { kind, at: here.copy(player.position) })
  const quicken = (value: number, seconds: number, line: string) => Object.assign(pace, { value, left: seconds, line })

  const drop = () => {
    item = null
    purse.holding = null
    hand.hold(null)
    scoop.visible = strand.visible = false
    table = -1
    stretch = 0
  }

  const finish = () => {
    if (!item) return
    if (item.id === 'cone') say(melt >= 1 ? 'the cone is now a drink, and you are wearing it' : 'finished before the sun got to it. well done', melt >= 1 ? 'bad' : 'good')
    else if (item.done) say(item.done)
    if (item.id === 'c65') quicken(1.2, 14, 'the chilli has passed')
    wanted = false
    drop()
  }

  const take = (shop: Shop, bought: Item) => {
    // Whatever was in your hand is put down unfinished, without ceremony.
    wanted = false
    drop()
    item = bought
    purse.holding = bought.id
    since = bitten = melt = purse.melt = 0
    warned = tapped = shared = false
    hand.hold(bought.carry)
    scoop.visible = bought.id === 'cone' || bought.id === 'brownie'
    scoop.position.y = bought.id === 'cone' ? 0.105 : 0.04
    scoop.scale.setScalar(1)
    say(bought.said, 'good')
    sound(bought.price ? 'coin' : 'clink')
    bus.emit('buy', { shop: shop.id, item: bought.id })
    if (bought.id === 'tea') quicken(1.12, 40, 'the tea has worn off')
    if (bought.id === 'boost') quicken(1.2, 45, 'the boost has worn off')
    if (bought.id === 'coffee') quicken(1.28, 50, 'the coffee has worn off. you are yourself again')
    if (bought.id === 'friedrice') quicken(0.82, 35, 'lunch has settled. normal speed resumes')
    if (bought.id === 'soda' && pace.left > 0 && pace.value < 1) quicken(1, 0.1, 'the soda has cancelled the fried rice')
    if (bought.id === 'thick') quicken(0.7, 6, 'the brain freeze has passed')
    if (bought.id === 'samosa' || bought.id === 'vada') {
      wanted = true
      flock.forEach((crow, i) => crow.at.set(player.position.x + 26 + i * 5, 11 + i, player.position.z - 22))
    }
    if (bought.id === 'pen') lent = 0
  }

  const choose = (id: string) => {
    if (!open) return false
    const shop = open
    const wantedItem = MENUS[shop.id].find(entry => entry.id === id)
    if (!wantedItem) return false
    if (pending) {
      say(`token ${pending.token} is still being made. one thing at a time`)
      return false
    }
    if (!purse.spend(wantedItem.price)) {
      say(`${wantedItem.price} coins, and you have ${purse.coins}. go and find something to do`, 'bad')
      return false
    }
    close()
    // The stationery shop hands things straight over. The yard shops give you a token and call it.
    if (shop.id === 'vishwas') return take(shop, wantedItem), true
    token = (token % 99) + 1
    pending = { shop, item: wantedItem, token, wait: 2.8 + Math.random() * 2 + (rush(air.hour) ? 4 : 0), ready: false, gone: 0 }
    sound('coin')
    say(`token ${token}. ${wantedItem.text}, coming${rush(air.hour) ? '. it is break time, so not quickly' : ''}`)
    return true
  }
  const close = () => {
    open = null
    menu = null
  }
  const look = (shop: Shop) => {
    open = shop
    menu = {
      shop: shop.id, title: shop.name,
      items: MENUS[shop.id].map(({ id, text, price, hint }) => ({ id, text, price, note: `${price ? `${price} ${price === 1 ? 'coin' : 'coins'}` : 'free'}. ${hint}` })),
    }
    sound('paper')
    if (late(air.hour) && !admitted) say('this should be shut. nobody has told him')
    admitted = true
  }
  const offers = SHOPS.map(shop => ({ text: `see what ${shop.name} has`, distance: 0, run: () => look(shop) }))
  const usual = { text: '', distance: 0, run: () => void (open && choose(MENUS[open.id][0].id)) }

  /** Calls the token when the order is up, and hands it over when you are at the counter. */
  const serve = (delta: number) => {
    if (!pending) return
    const i = SHOPS.indexOf(pending.shop)
    const reach = Math.hypot(counters[i][0] - player.position.x, counters[i][1] - player.position.z)
    if (!pending.ready) {
      pending.wait -= delta
      if (pending.wait > 0) return
      pending.ready = true
      say(`token ${pending.token}. ${pending.item.text}`, 'good')
      sound('clink')
    }
    if (reach < COUNTER + 0.6 && player.enabled && !player.riding) {
      const { shop, item: made } = pending
      pending = null
      return take(shop, made)
    }
    tokenTag.text = `token ${pending.token} is ready`
    tokenTag.at.set(counters[i][0], 2.2, counters[i][1])
    stage.tags.push(tokenTag)
    pending.gone = reach > 40 ? pending.gone + delta : 0
    if (pending.gone < 45) return
    purse.earn(pending.item.price)
    say(`token ${pending.token} went to someone hungrier. your coins came back`)
    pending = null
  }

  const bite = () => {
    if (!item) return
    bitten++
    hand.bite(bitten, tapped)
    sound(item.sound)
    if (item.id === 'toast') stretch = 1.3
    if (bitten >= item.bites) finish()
  }
  const tapPrompt = { text: 'tap the lava cake', distance: 0.2, run: () => {
    tapped = true
    hand.bite(bitten, true)
    sound('clink')
    say('it gives way. the middle was never solid, like most plans')
  } }
  let nearTable = -1
  const putPrompt = { text: 'put it on the table', distance: 0, run: () => {
    if (nearTable < 0) return
    table = nearTable
    hand.put(tables[table])
    say('down it goes. standing up to eat is the house style')
  } }
  const sharePrompt = { text: 'share it with the table', distance: 0.3, run: () => {
    let who = 'someone across the table'
    for (const other of stage.remotes.values()) if (table >= 0 && other.position.distanceTo(tables[table]) < 2.6) who = other.name
    shared = true
    say(`you push it to the middle. ${who} takes a piece and nods`, 'good')
    bite()
  } }

  const matrix = new THREE.Matrix4()
  const turn = new THREE.Quaternion()
  const size = new THREE.Vector3()
  const up = new THREE.Vector3(0, 1, 0)
  const euler = new THREE.Euler()

  const eat = (delta: number) => {
    if (!item) return
    since += delta
    if (item.id === 'cone' || item.id === 'brownie') {
      const noon = THREE.MathUtils.clamp(1 - Math.abs(air.hour - 13) / 4.5, 0, 1) * (1 - 0.7 * air.rain) * (1 - 0.5 * air.cloud)
      const before = melt
      melt = Math.min(1, melt + (delta / 58) * (1 + 2.6 * noon))
      purse.melt = melt
      scoop.scale.set(1 + melt * 0.5, 1 - melt * 0.88, 1 + melt * 0.5)
      if (melt > 0.55 && !warned) {
        warned = true
        say(item.id === 'brownie' ? 'the scoop is becoming a sauce. eat faster or call it a plan' : noon > 0.4 ? 'it is melting faster than you are eating. noon does that' : 'it has started down your hand')
      }
      if (item.id === 'cone' && (melt >= 1 || (since > 30 && !purse.keep))) return finish()
      if (item.id === 'brownie' && melt >= 1 && before < 1) say('the ice cream is now a puddle. the brownie does not mind')
    }
    if (table >= 0 && Math.hypot(tables[table].x - player.position.x, tables[table].z - player.position.z) > 3.2) {
      table = -1
      hand.put(null)
    }
    if (stretch > 0) stretch -= delta
    strand.visible = stretch > 0
    strand.scale.y = Math.max(0.05, stretch / 1.3)
    if (item.id === 'lava' && !tapped) stage.offer(tapPrompt)
    if (item.bites && player.enabled && !player.riding) {
      if (table < 0) {
        let best = 1.5
        nearTable = -1
        tables.forEach((top, i) => {
          const reach = Math.hypot(top.x - player.position.x, top.z - player.position.z)
          if (reach < best) [best, nearTable] = [reach, i]
        })
        putPrompt.distance = best * 0.5
        if (nearTable >= 0) stage.offer(putPrompt)
      } else if (!shared && bitten < item.bites - 1 && (diners.length || stage.remotes.size)) stage.offer(sharePrompt)
    }
    if (item.bites) {
      if (since > (item.lasts / item.bites) * (bitten + 1)) bite()
    } else if (item.id !== 'cone' && since > item.lasts) finish()
  }

  const stride = (delta: number) => {
    if (pace.left <= 0) return
    pace.left -= delta
    player.pace = pace.left > 0 ? pace.value : 1
    if (pace.left <= 0 && pace.line) say(pace.line)
  }

  const fly = (delta: number) => {
    let seen = false
    flock.forEach((crow, i) => {
      const [tx, tz] = wanted
        ? [player.position.x + Math.cos(crow.angle) * crow.reach, player.position.z + Math.sin(crow.angle) * crow.reach]
        : [crow.at.x + 30, crow.at.z - 24]
      const left = Math.hypot(tx - crow.at.x, tz - crow.at.z)
      const far = Math.hypot(crow.at.x - player.position.x, crow.at.z - player.position.z)
      if (!wanted && far > 60) return crows.setMatrixAt(i, matrix.makeScale(0, 0, 0))
      seen = true
      const landed = wanted && left < 0.3
      if (landed) {
        // Now and then one hops a little closer, or loses its nerve.
        crow.wait -= delta
        if (crow.wait < 0) {
          crow.wait = 2 + ((i * 7.3 + stage.time) % 3)
          crow.angle += 0.5 - ((stage.time * 3.7 + i) % 1)
          crow.reach = Math.max(1.5, Math.min(4.2, crow.reach + (player.speed > 2.5 ? 1.2 : -0.35)))
        }
        crow.yaw = Math.atan2(crow.at.x - player.position.x, crow.at.z - player.position.z)
      } else {
        const step = Math.min(left, (left > 4 ? 9 : 2.2) * delta)
        crow.at.x += ((tx - crow.at.x) / (left || 1)) * step
        crow.at.z += ((tz - crow.at.z) / (left || 1)) * step
        crow.yaw = Math.atan2(crow.at.x - tx, crow.at.z - tz)
      }
      const ground = stage.ground.heightAt(crow.at.x, crow.at.z)
      const height = wanted ? Math.min(9, Math.max(0, (left - 1.2) * 0.55)) : Math.min(12, crow.at.y - ground + delta * 4)
      const hop = landed || stage.still ? 0 : left < 4 ? Math.abs(Math.sin(stage.time * 9 + i)) * 0.07 : 0
      crow.at.y = ground + height + hop
      const flap = height > 0.3 ? (stage.still ? 1 : 1 + 0.3 * Math.sin(stage.time * 15 + i * 2)) : 0.34
      size.set(flap, 1, 1)
      crows.setMatrixAt(i, matrix.compose(crow.at, turn.setFromAxisAngle(up, crow.yaw), size))
    })
    crows.visible = seen
    if (seen) crows.instanceMatrix.needsUpdate = true
  }

  type Gather = (at: Point, radius: number, count: number, pose: 'queue' | 'eat' | 'stand' | 'sit', towards?: Point) => () => void
  let gather: Gather | null = null
  let gathered: (() => void)[] = []
  let queues: (() => void)[] = []
  /** Whoever is eating or standing about in the yard. They go home in the small hours. */
  let diners: (() => void)[] = []
  /** Null in the small hours. */
  let busy: boolean | null = null
  let crowded = false
  /** The queues at the counters: short most of the day, longer in the breaks. */
  const crowd = () => {
    const now = late(air.hour) ? null : rush(air.hour)
    if (!gather || (crowded && busy === now)) return
    crowded = true
    busy = now
    for (const leave of queues) leave()
    queues = []
    const [stall, canteen, kiosk] = sketches
    if (busy === null) {
      for (const leave of diners) leave()
      diners = []
      return
    }
    if (!diners.length) diners = [
      gather(stall.point(-0.6, 3.6), 1.2, 2, 'eat', stall.point(-0.6, 3.6)),
      gather(stall.point(2.6, 4.2), 1.2, 2, 'stand', stall.point(2.6, 4.2)),
      gather(canteen.point(-1.5, 0.9), 1.6, 3, 'stand', canteen.point(-1.5, -1)),
      gather(canteen.point(-3.6, 5.6), 1.1, 2, 'eat', canteen.point(-3.6, 5.6)),
      gather(canteen.point(2.6, 6.4), 1.1, 3, 'eat', canteen.point(2.6, 6.4)),
      gather(canteen.point(5.2, 8.6), 1.1, light ? 1 : 2, 'eat', canteen.point(5.2, 8.6)),
      gather(canteen.point(8.6, 6.2), 1.1, light ? 1 : 2, 'stand', canteen.point(8.6, 6.2)),
      gather(kiosk.point(-2.4, 5.4), 1.1, 2, 'eat', kiosk.point(-2.4, 5.4)),
    ]
    const more = busy ? (light ? 2 : 3) : 0
    queues = [
      gather(stall.point(-0.3, 0.9), 0, 2 + (busy ? 1 : 0), 'queue', stall.point(-0.3, 0)),
      gather(canteen.point(3.6, 0.75), 0, 2 + more, 'queue', canteen.point(3.6, 0)),
      gather(kiosk.point(0, 0.8), 0, 1 + more, 'queue', kiosk.point(0, 0)),
    ]
  }

  return {
    /** The open menu, for the HUD to draw. Null when nobody is at a counter. */
    get menu() {
      return menu
    },
    choose,
    close,
    /** What is in the player's hand, if anything was bought. */
    get holding() {
      return item?.id ?? null
    },
    get coins() {
      return purse.coins
    },
    /** An order that has been paid for: its token, and whether it has been called. */
    get waiting() {
      return pending && { shop: pending.shop.id, token: pending.token, ready: pending.ready, text: pending.item.text }
    },
    /** For the HUD's list of places to jump to: you land a few steps in front of each counter. */
    places: SHOPS.map(({ id, name }, i): Place => ({ id, label: name, at: sketches[i].point(0.4, 4.2), look: sketches[i].point(0, 0) })),
    /** Asks the people system for a queue at each counter and a few students eating nearby. Safe to skip. */
    meet(people: { gather?: Gather }) {
      if (!people.gather || gathered.length) return
      gather = people.gather
      const canteen = sketches[1]
      gathered = [
        // The man at the milk vessels, pouring chai. Nobody in particular.
        gather(canteen.point(-1.3, -1.5), 0, 1, 'stand', canteen.point(-1.3, 0)),
      ]
      busy = null
      crowd()
    },
    update(delta: number) {
      const camera = stage.camera.position
      SHOPS.forEach((shop, i) => (away[i] = Math.hypot(shop.x - camera.x, shop.z - camera.z)))
      order.sort((a, b) => away[a] - away[b])
      const near = away[order[0]] < DRAW
      // Quicker for somebody who is close enough to miss them.
      const painted = paint(away[order[0]] < 45 ? 32 : undefined)
      for (const part of parts) part.visible = near && (painted || part !== boards)
      SHOPS.forEach((_, i) => away[i] < 90 && stage.tags.push(tags[i]))
      hideKit?.(camera)
      lamps.forEach((lamp, k) => {
        const which = order[k]
        lamp.position.copy(lampAt[which])
        // Never hidden: three.js counts the visible lights into every shader, so a change rebuilds every material on campus.
        lamp.intensity = near && away[which] < 70 ? air.night * (light ? 13 : 17) : 0
      })
      if (near) {
        litMaterial.color.setScalar(0.72 + air.night * (1.6 + (stage.still ? 0 : 0.03 * Math.sin(stage.time * 2.3))))
        boardMaterial.emissiveIntensity = air.night * 0.42
        const spin = stage.time * (stage.still ? 0.5 : 11)
        detail.fans.forEach((at, i) => fans.setMatrixAt(i, matrix.compose(at, turn.setFromEuler(euler.set(0, spin + i, 0)), size.setScalar(1))))
        fans.instanceMatrix.needsUpdate = true
      }

      if (player.enabled && !player.riding) {
        SHOPS.forEach((shop, i) => {
          const reach = Math.hypot(counters[i][0] - player.position.x, counters[i][1] - player.position.z)
          if (open === shop && reach > LEAVE) close()
          if (reach > COUNTER) return
          if (open === shop) {
            const first = MENUS[shop.id][0]
            usual.text = `the usual: ${first.text}, ${first.price} coins`
            usual.distance = reach
            stage.offer(usual)
          } else {
            offers[i].distance = reach
            stage.offer(offers[i])
          }
        })
      } else if (open) close()

      serve(delta)
      eat(delta)
      stride(delta)
      crowd()
      if (item?.id === 'pen' && (lent += delta) > 20 && stage.remotes.size) {
        for (const remote of stage.remotes.values()) if (remote.position.distanceTo(player.position) < 2.5) return finish()
      }
      hand.update()
      if (wanted || crows.visible) fly(delta)
    },
    dispose() {
      for (const leave of [...gathered, ...diners, ...queues]) leave()
      hand.dispose()
      if (pace.left > 0) player.pace = 1
    },
  } satisfies System & Record<string, unknown>
}
export type Shops = ReturnType<typeof startShops> extends Generator<undefined, infer Made> ? Made : never
