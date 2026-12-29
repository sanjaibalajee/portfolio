import { COFFEES } from '@/lib/ssn-world/coffee-spots'
import type { Spot } from '@/lib/ssn-world/directory'
import { inside } from '@/lib/ssn-world/geo'
import type { Campus, Point } from '@/lib/ssn-world/types'
import type { World } from '@/lib/ssn-world'
import { POPULAR, type Target } from './arrive'
import { gamesOf } from './games-badge'
import { placeNames, TALL, type Box, type Dot } from './map-names'
import { coffeeOf, runOf } from './read'
import { circleOf } from './social-read'

const [GOLD, INK, PALE] = ['#ffcf4a', '#0f1418', '#dff3ff']
const COFFEE_IDS: readonly string[] = COFFEES.map(({ id }) => id)
/** The part of the world the map shows, in metres. */
const WHOLE = { x: -905, z: -290, width: 1770, height: 730 }
/** The most it can be zoomed in, in pixels to the metre. */
const CLOSEST = 3.4

export type Pick = { target: Target; at: Point }
/** What part is showing: its middle, in metres, and pixels to the metre. */
type View = { width: number; height: number; x: number; z: number; scale: number }

function paintGround(c: CanvasRenderingContext2D, campus: Campus) {
  c.lineCap = c.lineJoin = 'round'
  const trace = (points: Point[]) => {
    c.beginPath()
    points.forEach(([x, z], i) => (i ? c.lineTo(x, z) : c.moveTo(x, z)))
  }
  const shape = (points: Point[], colour: string) => {
    trace(points)
    c.closePath()
    c.fillStyle = colour
    c.fill()
  }
  shape(campus.boundary, '#2c4030')
  const ground: Record<string, string> = { water: '#2f5c74', soccer: '#4a7a43', cricket: '#4a7a43', athletics: '#8a5340', tennis: '#3b6d93', basketball: '#8a5340', parking: '#5b5747' }
  for (const { kind, ring } of campus.areas) if (ground[kind]) shape(ring, ground[kind])
  c.strokeStyle = '#8b9691'
  for (const road of campus.roads) {
    c.lineWidth = Math.max(3, road.width * (road.kind === 'main' ? 1.1 : 0.8))
    trace(road.line)
    c.stroke()
  }
  for (const building of campus.buildings) shape(building.outer, '#eef0ec')
  c.strokeStyle = GOLD
  c.lineWidth = 4
  c.beginPath()
  c.arc(-39, -17, 24, 0, Math.PI * 2)
  c.stroke()
}

const plans = new WeakMap<Campus, HTMLCanvasElement>()
/** The ground plan, drawn once and kept: the little map is cut from it, and so is the big one while it moves. */
export function planOf(campus: Campus) {
  let plan = plans.get(campus)
  if (!plan) {
    plans.set(campus, plan = document.createElement('canvas'))
    const scale = matchMedia('(pointer: coarse)').matches ? 1 : 1.5
    plan.width = WHOLE.width * scale
    plan.height = WHOLE.height * scale
    const c = plan.getContext('2d')
    c?.scale(scale, scale)
    c?.translate(-WHOLE.x, -WHOLE.z)
    if (c) paintGround(c, campus)
  }
  return plan
}

/** Matches a canvas to its box, sharp screens included, and says how big that is. */
export function plain(element: HTMLCanvasElement, c: CanvasRenderingContext2D) {
  const ratio = Math.min(2, window.devicePixelRatio || 1)
  const { clientWidth: width, clientHeight: height } = element
  element.width = width * ratio
  element.height = height * ratio
  c.setTransform(ratio, 0, 0, ratio, 0, 0)
  return { width, height, ratio }
}

const across = ({ width, x, scale }: View, at: number) => width / 2 + (at - x) * scale
const down = ({ height, z, scale }: View, at: number) => height / 2 + (at - z) * scale

export function whole(c: CanvasRenderingContext2D, plan: HTMLCanvasElement, view: View) {
  c.fillStyle = '#1b2723'
  c.fillRect(0, 0, view.width, view.height)
  c.drawImage(plan, across(view, WHOLE.x), down(view, WHOLE.z), WHOLE.width * view.scale, WHOLE.height * view.scale)
}

function dot(c: CanvasRenderingContext2D, x: number, y: number, radius: number, colour: string) {
  c.beginPath()
  c.arc(x, y, radius, 0, 7)
  c.fillStyle = colour
  c.fill()
  c.lineWidth = 1.5
  c.strokeStyle = INK
  c.stroke()
}
const rim = (view: View, [x, z]: Point) => [Math.max(9, Math.min(view.width - 9, across(view, x))), Math.max(9, Math.min(view.height - 9, down(view, z)))] as const
/** A ringed dot. Off the edge of the map, it waits at the rim. */
function goal(c: CanvasRenderingContext2D, view: View, at: Point, colour: string) {
  const [px, py] = rim(view, at)
  dot(c, px, py, 5.5, colour)
  c.beginPath()
  c.arc(px, py, 8.5, 0, 7)
  c.strokeStyle = colour
  c.stroke()
}

/** What a name may lie over: the way you are taking, and the others. */
function drawUnder(c: CanvasRenderingContext2D, world: World, view: View) {
  const { route } = world.walker
  if (route?.journey) {
    c.beginPath()
    for (let i = 0; i < route.points; i++) c.lineTo(across(view, route.line[i * 2]), down(view, route.line[i * 2 + 1]))
    c.lineWidth = 2.5
    c.strokeStyle = PALE
    c.stroke()
  }
  const hiding = gamesOf(world)?.hiding
  for (const { id, position } of world.stage.remotes.values()) if (!hiding?.has(id)) dot(c, across(view, position.x), down(view, position.z), 3.5, '#7fd0ff')
}
/** Where you are off to. */
function goalsOf(world: World): [Point, string][] {
  const run = runOf(world)
  const journey = world.walker.route?.journey
  return [...(run && run.phase !== 'break' ? [[run.room.at, GOLD] as [Point, string]] : []), ...(journey ? [[journey.goal, PALE] as [Point, string]] : [])]
}
/** Where you are off to, and you. */
function drawOver(c: CanvasRenderingContext2D, world: World, view: View, heading: number) {
  const { player } = world.stage
  for (const [at, colour] of goalsOf(world)) goal(c, view, at, colour)

  c.save()
  c.translate(across(view, player.position.x), down(view, player.position.z))
  c.rotate(heading)
  c.beginPath()
  c.moveTo(0, -9)
  c.lineTo(6.5, 7)
  c.lineTo(0, 3.5)
  c.lineTo(-6.5, 7)
  c.closePath()
  c.fillStyle = '#fff'
  c.fill()
  c.lineWidth = 1.5
  c.strokeStyle = INK
  c.stroke()
  c.restore()
}

/** Everything that moves: the others, where you are off to, and you. */
export function drawLive(c: CanvasRenderingContext2D, world: World, view: View, heading: number) {
  drawUnder(c, world, view)
  drawOver(c, world, view, heading)
}

/** Popular places get their names on the map first, and the rest wherever there is still room. */
const rank = ({ id }: Spot) => (POPULAR.indexOf(id) + 1 || 99)

/**
 * The big map: drag to push it about, pinch or wheel to zoom, tap to pick. Kept out of React, so a finger never waits for it.
 * The ground is redrawn sharp whenever it comes to rest.
 */
export function createChart(canvas: HTMLCanvasElement, campus: Campus, spots: Spot[], world: World | null, onPick: (pick: Pick) => void) {
  const context = canvas.getContext('2d')
  const [plan, sharp] = [planOf(campus), document.createElement('canvas')]
  const view: View = { width: 0, height: 0, x: WHOLE.x + WHOLE.width / 2, z: WHOLE.z + WHOLE.height / 2, scale: 0 }
  const ranked = [...spots].sort((a, b) => rank(a) - rank(b))
  const font = `11px ${getComputedStyle(canvas).fontFamily}`
  const widths = new Map<string, number>()
  /** Where the names ended up, to be tapped. */
  const names = new Map<Spot, Box>()
  const fingers = new Map<number, { x: number; y: number }>()
  let [ratio, least, heading, travelled, spread, since] = [1, 0, 0, 0, 0, 0]
  let isSharp = false
  let rest: ReturnType<typeof setTimeout> | undefined
  let picked: Pick | null = null
  let pointed: Spot | null = null

  /** Under the buttons in the corner, or under the arrow that is you and where you are off to: a name there can't be read. */
  const taken = (): Box[] => {
    const wide = world ? 164 : 112
    const buttons: Box = { left: view.width - wide, top: 0, width: wide, height: 58 }
    if (!world) return [buttons]
    const { x, z } = world.stage.player.position
    const round = (px: number, py: number, radius: number): Box => ({ left: px - radius, top: py - radius, width: radius * 2, height: radius * 2 })
    return [buttons, round(across(view, x), down(view, z), 12), ...goalsOf(world).map(([at]) => round(...rim(view, at), 10))]
  }
  const widthOf = (c: CanvasRenderingContext2D, text: string) => {
    let width = widths.get(text)
    if (width === undefined) widths.set(text, width = Math.ceil(c.measureText(text).width) + 8)
    return width
  }
  const label = (c: CanvasRenderingContext2D, text: string, { left, top, width }: Box, strong: boolean) => {
    // Somebody's dot may be under it, and must not show through.
    c.fillStyle = strong ? '#fff' : 'rgb(15 20 24 / .94)'
    c.fillRect(left, top, width, TALL)
    c.fillStyle = strong ? INK : '#fff'
    c.fillText(text, left + 4, top + 11)
  }
  const draw = () => {
    if (!context || !view.width) return
    const c = context
    if (isSharp) c.drawImage(sharp, 0, 0, view.width, view.height)
    else whole(c, plan, view)
    if (world) {
      const { found, spots: cups } = coffeeOf(world)
      cups.forEach((cup, i) => found.has(COFFEE_IDS[i]) && dot(c, across(view, cup.x), down(view, cup.z), 3, '#b07a4a'))
    }
    const chosen = picked?.target
    c.font = font
    names.clear()
    if (world) drawUnder(c, world, view)
    const seen = ranked.flatMap(spot => {
      const [x, y] = [across(view, spot.middle[0]), down(view, spot.middle[1])]
      const strong = spot === pointed || (chosen?.kind === 'place' && chosen.id === spot.id)
      return x < 0 || y < 0 || x > view.width || y > view.height ? [] : [{ spot, x, y, strong, radius: strong ? 6 : 4.5, width: widthOf(c, spot.label) }]
    })
    for (const { x, y, radius, strong } of seen) dot(c, x, y, radius, strong ? '#fff' : GOLD)
    const dots: Dot[] = seen.map(({ x, y, radius }) => ({ x, y, radius: radius + 1 }))
    placeNames(seen, dots, taken(), view).forEach((at, i) => {
      if (!at) return
      const { spot, strong } = seen[i]
      label(c, spot.label, at, strong)
      names.set(spot, at)
    })
    if (picked && chosen?.kind !== 'place') {
      const friend = chosen?.kind === 'person' ? world?.stage.remotes.get(chosen.id)?.position : null
      const at: Point = friend ? [friend.x, friend.z] : picked.at
      const width = widthOf(c, picked.target.label)
      goal(c, view, at, '#fff')
      label(c, picked.target.label, { left: Math.max(2, Math.min(view.width - width - 2, across(view, at[0]) - width / 2)), top: down(view, at[1]) + 11, width, height: TALL }, true)
    }
    if (world) drawOver(c, world, view, heading)
  }
  const sharpen = () => {
    const c = sharp.getContext('2d')
    if (!c || !view.width) return
    sharp.width = view.width * ratio
    sharp.height = view.height * ratio
    c.fillStyle = '#1b2723'
    c.fillRect(0, 0, sharp.width, sharp.height)
    const scale = view.scale * ratio
    c.setTransform(scale, 0, 0, scale, sharp.width / 2 - view.x * scale, sharp.height / 2 - view.z * scale)
    paintGround(c, campus)
    isSharp = true
    draw()
  }
  /** Keeps the campus on the map, however hard it is pushed. */
  const changed = () => {
    view.scale = Math.max(least, Math.min(CLOSEST, view.scale))
    const [halfX, halfZ] = [view.width / 2 / view.scale, view.height / 2 / view.scale]
    const hold = (at: number, from: number, size: number, half: number) => (half * 2 >= size ? from + size / 2 : Math.max(from + half, Math.min(from + size - half, at)))
    view.x = hold(view.x, WHOLE.x, WHOLE.width, halfX)
    view.z = hold(view.z, WHOLE.z, WHOLE.height, halfZ)
    isSharp = false
    draw()
    clearTimeout(rest)
    rest = setTimeout(sharpen, 140)
  }
  /** Zooms about a spot on the canvas, so that whatever is under the finger stays under it. */
  const zoom = (by: number, x = view.width / 2, y = view.height / 2) => {
    const [ax, az] = [view.x + (x - view.width / 2) / view.scale, view.z + (y - view.height / 2) / view.scale]
    view.scale = Math.max(least, Math.min(CLOSEST, view.scale * by))
    view.x = ax - (x - view.width / 2) / view.scale
    view.z = az - (y - view.height / 2) / view.scale
    changed()
  }
  const show = ([x, z]: Point) => {
    const [px, py] = [across(view, x), down(view, z)]
    if (px > 24 && py > 24 && px < view.width - 24 && py < view.height - 40) return draw()
    view.x = x
    view.z = z
    changed()
  }

  const pickOf = ({ id, label: name, middle }: Spot): Pick => ({ target: { kind: 'place', id, label: name }, at: middle })
  const spotAt = (x: number, y: number, near: number) => {
    let best: Spot | null = null
    for (const spot of ranked) {
      const away = Math.hypot(across(view, spot.middle[0]) - x, down(view, spot.middle[1]) - y)
      if (away < near) [best, near] = [spot, away]
    }
    if (best) return best
    for (const [spot, { left, top, width }] of names) if (x >= left - 2 && x <= left + width + 2 && y >= top - 3 && y <= top + 18) return spot
    return null
  }
  const tap = (x: number, y: number, near: number) => {
    const friend = world && [...world.stage.remotes.values()].find(({ position }) => Math.hypot(across(view, position.x) - x, down(view, position.z) - y) < near * 0.8)
    if (friend) {
      const name = circleOf(world)?.neighbours().find(({ id }) => id === friend.id)?.name ?? 'somebody'
      return onPick({ target: { kind: 'person', id: friend.id, label: name }, at: [friend.position.x, friend.position.z] })
    }
    const spot = spotAt(x, y, near)
    if (spot) return onPick(pickOf(spot))
    const at: Point = [view.x + (x - view.width / 2) / view.scale, view.z + (y - view.height / 2) / view.scale]
    if (world && inside(at, campus.boundary)) onPick({ target: { kind: 'spot', at, label: 'over there' }, at })
  }

  const spreadOf = () => {
    const [a, b] = [...fingers.values()]
    return b ? Math.hypot(a.x - b.x, a.y - b.y) : 0
  }
  const stop = new AbortController()
  const on = <K extends keyof HTMLElementEventMap>(type: K, listener: (event: HTMLElementEventMap[K]) => void, passive = true) => canvas.addEventListener(type, listener, { signal: stop.signal, passive })
  on('pointerdown', event => {
    if (event.button) return
    canvas.setPointerCapture(event.pointerId)
    if (!fingers.size) travelled = 0
    if (fingers.size < 2) fingers.set(event.pointerId, { x: event.offsetX, y: event.offsetY })
    spread = spreadOf()
    if (spread) travelled = Infinity
  })
  on('pointermove', event => {
    const finger = fingers.get(event.pointerId)
    const { offsetX: x, offsetY: y } = event
    if (!finger) {
      const over = event.pointerType === 'mouse' ? spotAt(x, y, 14) : null
      canvas.style.cursor = over ? 'pointer' : ''
      if (over !== pointed) {
        pointed = over
        draw()
      }
      return
    }
    const [dx, dy] = [x - finger.x, y - finger.y]
    travelled += Math.hypot(dx, dy)
    finger.x = x
    finger.y = y
    if (travelled < 8) return
    // Two fingers share the push between them.
    view.x -= dx / view.scale / fingers.size
    view.z -= dy / view.scale / fingers.size
    const now = spreadOf()
    if (now && spread) {
      const [a, b] = [...fingers.values()]
      zoom(now / spread, (a.x + b.x) / 2, (a.y + b.y) / 2)
    } else changed()
    spread = now
  })
  on('pointerup', event => {
    if (fingers.delete(event.pointerId) && !fingers.size && travelled < 8) tap(event.offsetX, event.offsetY, event.pointerType === 'mouse' ? 14 : 24)
    spread = spreadOf()
  })
  on('lostpointercapture', event => void fingers.delete(event.pointerId))
  on('pointerleave', () => {
    if (!pointed) return
    pointed = null
    draw()
  })
  on('wheel', event => {
    event.preventDefault()
    zoom(Math.exp(-Math.max(-60, Math.min(60, event.deltaY * (event.deltaMode ? 24 : 1))) * 0.0045), event.offsetX, event.offsetY)
  }, false)

  const home = () => {
    if (!world) return
    const { x, z } = world.stage.player.position
    view.x = x
    view.z = z
    changed()
  }
  const watcher = new ResizeObserver(() => {
    if (!context) return
    const first = !view.width
    const size = plain(canvas, context)
    if (!size.width) return
    ratio = size.ratio
    view.width = size.width
    view.height = size.height
    least = Math.min(size.width / WHOLE.width, size.height / WHOLE.height)
    if (first) view.scale = Math.max(size.width / WHOLE.width, size.height / WHOLE.height)
    if (first && world) home()
    else changed()
  })
  watcher.observe(canvas)

  return {
    /** Called often: moves the people along a few times a second. */
    live(now: number) {
      heading = now
      const at = performance.now()
      if (at - since < 200) return
      since = at
      draw()
    },
    mark(next: Pick | null) {
      picked = next
      if (next) show(next.at)
      else draw()
    },
    /** Lights a place up, and brings it onto the map if `reveal` says so. */
    point(spot: Spot | null, reveal = false) {
      pointed = spot
      if (spot && reveal) show(spot.middle)
      else draw()
    },
    zoom: (by: number) => zoom(by),
    home,
    dispose() {
      stop.abort()
      watcher.disconnect()
      clearTimeout(rest)
    },
  }
}
export type Chart = ReturnType<typeof createChart>
