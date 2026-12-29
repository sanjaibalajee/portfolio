import * as THREE from 'three'
import type { InSteps } from './bit-by-bit'
import { createClock, set, vec, type Vec } from './ball'
import { BOWLER, createCricket, GUARD, KEEPER, LEVEL, STUMPS, type Result } from './cricket'
import { cricketField, fromField, middle, practiceNets, ropeOf } from './fields'
import { cheer, createBrush, createFrame, createPose, drawFigure, reachFor, ready, SKINS, stand, stride, throwing, TINTS, upright, type Outfit } from './figures'
import { assembly, createFloodlights, cricketFixtures, cricketTurf, netFixtures } from './fixtures'
import { random } from './geo'
import { fromEyes, lines, pitchGroup, throughEyes, type Game, type Scoreline, type Tools, type Touch } from './play'
import { createBallMesh, createBats, createRope } from './sports-kit'
import type { Player, Tag } from './stage'
import { createWatchers } from './watchers'
import type { Point } from './types'

const SEEN = 200
const CROUCH = 0.26

const say = lines({
  six: ['six. someone go and get that.', 'six. over the rope and off the syllabus.', 'six. that ball has graduated.', 'six. the watchman saw that one.', 'six. it may need an outpass.'],
  four: ['four. nobody bothered to run.', 'four. all along the ground, like it says in the book.', 'four. the fielder waved at it.', 'four. that was never coming back.'],
  runs: ['your partner ran. you watched.', 'pushed into the gap.', 'they jog one. nobody hurries here.', 'good call. he did all the running.'],
  dot: ['straight to him.', 'dot ball. very responsible.', 'well struck. well stopped.'],
  edge: ['off the edge. it still counts.', 'not in any textbook, that.', 'you meant that, obviously.'],
  early: ['too early. it hadn’t arrived yet.', 'early. it was a slower one.', 'you swung on time for a different ball.'],
  late: ['late. the ball had plans.', 'late. like most first hours.', 'a fine swing, just after the ball.'],
  left: ['left alone. brave.', 'the bat works if you swing it.'],
  bowled: ['bowled. right through the gate.', 'bowled. the bails cost more than the bat.', 'bowled. it was the straight one.'],
  caught: ['caught. he didn’t even put his phone away.', 'caught. straight down his throat.', 'caught. he’ll talk about it for a week.'],
  behind: ['caught behind. everyone heard it.', 'thin edge, and gone.'],
  dropped: ['dropped. he blames the sun.', 'dropped. his friends will remember.', 'dropped. butter fingers, mess butter.'],
})

const verdict = (runs: number, wickets: number) =>
  runs === 0 ? 'a duck. it stays between us.'
  : runs >= 36 ? 'full marks. expect an inquiry.'
  : runs >= 24 ? 'they want you for the inter-college side.'
  : runs >= 16 ? 'first class.'
  : runs >= 10 ? 'a clear pass.'
  : wickets > 2 ? 'the bowler would like to thank you.'
  : 'pass mark, just about.'

const FIELDING: Outfit[] = Array.from({ length: 11 }, (_, i) => ({
  shirt: i % 3 ? TINTS.white : TINTS.cream, legs: i % 4 === 1 ? TINTS.navy : TINTS.white, hat: i % 4 === 2 ? null : TINTS.navy, skin: SKINS[i % SKINS.length],
}))
FIELDING[KEEPER] = { ...FIELDING[KEEPER], hat: TINTS.navy, gloves: TINTS.green, pads: TINTS.glove }
FIELDING[BOWLER] = { ...FIELDING[BOWLER], shirt: TINTS.navy, legs: TINTS.white, hat: null }
const PARTNER: Outfit = { shirt: TINTS.gold, legs: TINTS.cream, hat: TINTS.maroon, skin: SKINS[2], gloves: TINTS.glove, pads: TINTS.glove }

/** Where the handle is and which way the blade points, as seen from your own eyes. */
type Hold = { handle: number[]; blade: number[]; face: number[] }
const HOLDS: Record<'guard' | 'lifted' | 'contact' | 'through' | 'after', Hold> = {
  guard: { handle: [0.31, -0.2, -0.82], blade: [-0.28, -0.42, -0.62], face: [0.15, 0.75, -0.5] },
  lifted: { handle: [0.42, -0.24, -0.78], blade: [0.3, 0.86, 0.1], face: [0.75, -0.1, -0.6] },
  contact: { handle: [0.2, -0.25, -0.8], blade: [0.22, -0.55, -0.62], face: [-0.1, 0.3, -1] },
  through: { handle: [-0.1, -0.1, -0.85], blade: [-0.45, 0.2, -0.85], face: [-0.5, 0.8, 0.1] },
  after: { handle: [-0.36, -0.16, -0.75], blade: [-0.35, 0.88, 0.1], face: [-0.7, 0, 0.6] },
}

/** Your shoulders, and how far each elbow sticks out and hangs down between shoulder and hand. Bottom hand first. */
const SHOULDERS = [[0.21, -0.2, 0.02], [-0.21, -0.2, 0.02]]
const BEND = [[0.13, -0.2], [-0.13, -0.2]]

/** Shady places outside the rope, as angles round the ground (0 is east, 90 south). Read off the aerial. */
const SHADE = [18, 20, 23, 24, 31, 33, 34, 40, 42, 58, 60, 61, 108, 110, -52, -54, 150, 152]
const MASTS = [38, 142, 218, 322]
const round = (degrees: number, radius: number): Point => [Math.cos((degrees / 180) * Math.PI) * radius, Math.sin((degrees / 180) * Math.PI) * radius]

export function* createCricketMatch({ stage, brush: hands, input, gaze, lamps, best, record }: Tools): InSteps<Game> {
  const { player, bus, camera, still } = stage
  const field = cricketField(stage.campus)
  if (!field) return { current: null, update() {}, leave() {}, press: () => false, release() {} }
  const rope = ropeOf(field)
  const light = stage.tier === 'low'

  const group = pitchGroup(stage, field)
  const line = createRope(rope, group, light)
  yield
  const bats = createBats(group)
  yield
  const drawn = createBallMesh('cricket', 0.036, group, light)
  const brush = createBrush(group, light, light ? 260 : 520)
  yield
  // Posts, boards, screens and masts are one piece, drawn once.
  const kit = assembly()
  // Shade and masts go round the middle of the grass, not the strip.
  const [offX, offZ] = middle(field.ring)
  const around = (degrees: number, radius: number): Point => {
    const [x, z] = round(degrees, radius)
    return [x + offX, z + offZ]
  }
  yield* cricketTurf(group, light)
  yield* cricketFixtures(field, kit)
  const lights = yield* createFloodlights(MASTS.map(at => around(at, field.across + 7)), 17, 150, field, kit, lamps.cricket, light, group)
  kit.build(group)
  yield
  const nets = practiceNets(stage.campus)
  const cage = nets && pitchGroup(stage, nets)
  if (nets && cage) yield* netFixtures(nets, cage, light)
  const watchers = createWatchers(SHADE.filter((_, i) => !light || i % 3 === 0).map((at, i) => around(at, field.across * (1.03 + (i % 3) * 0.02)))
    .filter(([x, z]) => !stage.ground.isSolid(...fromField(field, x, z))), group, light, still)
  yield
  /** How far off the ground, the players and the nets are still drawn. */
  const [reach, seenFrom, netsFrom] = light ? [150, 105, 60] : [300, SEEN, 150]
  const clock = createClock()
  const [homeX, homeZ] = fromField(field, GUARD.x, GUARD.z)
  const home = new THREE.Vector3(homeX, 0, homeZ)
  /** The camera, measured from the middle of the pitch. */
  const eye = new THREE.Vector3()

  const sign: Tag = { text: 'bat an over', at: new THREE.Vector3(field.x, 1.5, homeZ), kind: 'goal', reach: 85 }

  let playing = false
  let settled = 0
  let followed = false
  let crouch = 0
  let view: Player['view'] = 'first'
  let overs = 0
  let swing = -1
  let bails = -1

  const game = createCricket(rope, random(Date.now() % 1e9), {
    bat(quality, runs) {
      bus.emit('bat', { quality, runs })
    },
    moment(kind) {
      if (kind === 'six' || kind === 'four') {
        line.flash(kind === 'six' ? 1 : 0.8)
        bus.emit('crowd', { mood: 'cheer' })
        watchers.cheer()
      } else if (kind === 'dropped') {
        bus.emit('crowd', { mood: 'cheer' })
        watchers.cheer()
      } else {
        watchers.groan()
        if (kind === 'bowled') bails = 0
        bus.emit('wicket')
        bus.emit('crowd', { mood: 'groan' })
      }
    },
    ball: result => bus.emit('say', comment(result)),
    over(total, wickets) {
      overs++
      record('cricket', total)
      if (total >= 16) watchers.cheer()
      bus.emit('say', { text: `${total} for ${wickets}. ${verdict(total, wickets)}`, tone: total >= 10 ? 'good' : 'plain' })
      end()
    },
  })

  function comment({ runs, out, shot, error, dropped }: Result): { text: string; tone: 'good' | 'bad' | 'plain' } {
    if (out) return { text: say(out), tone: 'bad' }
    if (runs === 6) return { text: say('six'), tone: 'good' }
    if (dropped) return { text: say('dropped'), tone: 'good' }
    if (shot === 'missed') return { text: say(error < 0 ? 'early' : 'late'), tone: 'plain' }
    if (shot === 'left') return { text: say('left'), tone: 'plain' }
    if (shot === 'edge') return { text: say('edge'), tone: 'plain' }
    if (runs === 4) return { text: say('four'), tone: 'good' }
    return { text: `${runs ? `${runs}. ` : ''}${say(runs ? 'runs' : 'dot')}`, tone: 'plain' }
  }

  function begin() {
    playing = true
    settled = 0
    view = player.view
    player.view = 'first'
    if (still) {
      stage.place([homeX, homeZ], fromField(field!, GUARD.x, GUARD.z - 20))
      player.pitch = LEVEL
    }
    game.start(stage.air.wet)
    if (!overs) bus.emit('say', { text: touchy ? 'tap where you want it, just as the ball gets to you. tap high to clear the rope.' : 'swing just as the ball gets to you. it goes where you look, and looking up clears the rope.' })
  }

  function end() {
    playing = false
    swing = -1
    if (player.view === 'first') player.view = view
  }

  function leave() {
    if (playing) end()
    game.stop()
    bails = -1
  }

  /** A tap on the screen aims the shot as well: left, right, along the ground or up and over. */
  const act = (ago: number, touch: Touch | null = null) => {
    if (!game.swing(ago)) return
    swing = 0
    tapped = touch
    takeAim()
  }
  function takeAim() {
    const facing = player.yaw - field!.yaw - (tapped ? tapped.x * 0.8 : 0)
    game.aim.yaw = Math.atan2(Math.sin(facing), Math.cos(facing))
    game.aim.pitch = tapped ? LEVEL + (tapped.y - 0.05) * 0.45 : player.pitch
  }
  let tapped: Touch | null = null
  const touchy = matchMedia('(pointer: coarse)').matches

  function stayAtCrease(delta: number) {
    settled += delta
    const away = Math.hypot(player.position.x - home.x, player.position.z - home.z)
    // A menu is open: the over waits. Being taken somewhere else shows as distance on the next step.
    if (!player.enabled && away < 6) return
    if (!player.enabled || player.riding || away > 6 || (settled > 0.8 && away > 2.4)) {
      if (player.enabled && away < 12) bus.emit('say', { text: game.total ? `${game.total} for ${game.wickets}, abandoned. bad light.` : 'match abandoned. bad light.' })
      leave()
      return
    }
    if (still || player.speed > 0.4) return
    const k = 1 - Math.exp(-delta * 5)
    player.position.x += (home.x - player.position.x) * k
    player.position.z += (home.z - player.position.z) * k
  }

  function look(delta: number) {
    if (settled < 0.9) {
      gaze.towards(field!.yaw, LEVEL, 6, delta, true)
      return
    }
    const { phase, since, ball, result } = game
    const [bx, bz] = fromField(field!, ball.at.x, ball.at.z)
    const hit = result && (result.shot === 'hit' || result.shot === 'edge')
    if (hit && (phase === 'play' && since > 0.06 || phase === 'dead' && since < 0.5)) {
      const [dx, dy, dz] = [bx - camera.position.x, ball.at.y - camera.position.y, bz - camera.position.z]
      gaze.towards(Math.atan2(-dx, -dz), THREE.MathUtils.clamp(Math.atan2(dy, Math.hypot(dx, dz)), -0.3, 0.6), 3.2, delta, !followed)
      followed = true
    } else if (followed && phase !== 'play') {
      gaze.towards(field!.yaw, LEVEL, 4.5, delta)
      if (phase === 'runup' || Math.abs(player.yaw - field!.yaw) + Math.abs(player.pitch - LEVEL) < 0.02) followed = false
    }
  }

  const MIDDLE = vec()
  const pose = createPose()
  const frame = createFrame()
  const a = new THREE.Vector3()
  const b = new THREE.Vector3()
  const c = new THREE.Vector3()
  const hold = { handle: new THREE.Vector3(), blade: new THREE.Vector3(), face: new THREE.Vector3() }
  const trail = Array.from({ length: 16 }, () => vec())
  let marks = 0
  let spaced = 0

  function drawTeam() {
    const { phase, since, bowler } = game
    // They crouch as the bowler runs in and straighten up afterwards.
    const alert = !playing ? 0 : phase === 'runup' ? Math.min(1, since) : phase === 'delivery' ? 1 : phase === 'play' ? Math.max(0, 1 - since * 4) : 0
    game.fielders.forEach((who, i) => {
      const moving = Math.min(1, who.speed / 6.5)
      let up = 0
      if (moving > 0.06) stride(pose, moving, who.stride)
      else if (i === KEEPER && playing) ready(pose, 0.55 + alert * 0.6)
      else if (alert > 0.02 && i !== BOWLER) ready(pose, alert)
      else stand(pose, still ? 0 : Math.sin(stage.time * 1.3 + i))
      if (i === KEEPER && playing && moving <= 0.06) reachFor(pose, 0.42, 0.42, 0.6 + alert * 0.4)
      const thrower = game.thrower
      const out = playing && phase === 'dead' && game.result?.out
      const gap = Math.hypot(who.at.x - eye.x, who.at.z - eye.z)
      brush.close = !light && gap < 24
      brush.plain = gap > (light ? 12 : 40)
      if (thrower?.who === i) throwing(pose, thrower.k)
      else if (out && since > 0.1 && moving < 0.5) cheer(pose, Math.min(1, since * 4) * Math.min(1, Math.max(0, (1.5 - since) * 3)), still ? 0.5 : Math.sin(stage.time * 15 + i))
      else if (who.hands > 0) reachFor(pose, who.low ? 0.14 : 1.45, 0.42, Math.min(1, who.hands * 2.5))
      else if (phase === 'play' && game.plan?.who === i && game.plan.catches && game.plan.when - since < 0.45) reachFor(pose, 1.6, 0.4, 0.8)
      if (i === BOWLER) {
        if (bowler.arm > 0) up = bowlArm(bowler.arm)
        else if (phase === 'runup') pose.handR.y += 0.12
      }
      upright(frame, who.at.x, up, who.at.z, who.yaw)
      drawFigure(brush, frame, pose, FIELDING[i])
      if (light || i < 9) brush.shadow(who.at.x, who.at.z, 0.42)
    })
    const { partner } = game
    brush.close = !light
    brush.plain = false
    const pace = Math.min(1, partner.speed / 7)
    if (pace > 0.06) stride(pose, pace, partner.stride)
    else {
      stand(pose)
      set(pose.handL, 0.12, 0.98, -0.2)
      set(pose.handR, 0.2, 0.9, -0.22)
    }
    upright(frame, partner.at.x, 0, partner.at.z, partner.yaw)
    drawFigure(brush, frame, pose, PARTNER)
    const { right: r, back: k } = frame
    a.set(frame.at.x + r.x * pose.handR.x + k.x * pose.handR.z, pose.handR.y + 0.12, frame.at.z + r.z * pose.handR.x + k.z * pose.handR.z)
    b.set(r.x * 0.12 - k.x * (0.35 + pace * 0.8), -0.9, r.z * 0.12 - k.z * (0.35 + pace * 0.8))
    bats.show(1, a, b, c.set(-k.x, 0.1, -k.z))
  }

  /** The bowling arm: from low behind, over the top at 1, and through across the body by 2. */
  function bowlArm(arm: number) {
    const turn = arm < 1 ? -2.9 + arm * 2.95 : 0.05 + (arm - 1) * 2.5
    const spring = Math.sin(Math.min(1, arm * 1.15) * Math.PI) * 0.3
    const over = Math.min(1, arm)
    pose.lean = arm < 1 ? -0.2 + arm * 0.35 : 0.15 + (arm - 1) * 0.6
    pose.twist = 0.7 - over * 1.1
    set(pose.hip, 0, 0.93, 0)
    set(pose.footL, -0.1, 0.05 + 0.25 * (1 - over), -0.25 - 0.3 * over)
    set(pose.footR, 0.1, 0.05 + 0.12 * over, 0.18 + 0.32 * over)
    set(pose.handR, 0.2, 1.38 + Math.cos(turn) * 0.61, -Math.sin(turn) * 0.61 - 0.05)
    set(pose.handL, -0.2, 1.9 - over * 1.05, -0.42 + over * 0.35)
    return arm < 1 ? Math.max(0, spring) : 0
  }

  const aLocal = new THREE.Vector3()
  const bLocal = new THREE.Vector3()
  const UP = new THREE.Vector3(0, 1, 0)
  const way = (out: THREE.Vector3, direction: THREE.Vector3) => out.copy(direction).applyAxisAngle(UP, -field!.yaw)
  const ease = (k: number) => k * k * (3 - 2 * k)
  function between(from: Hold, to: Hold, k: number) {
    const narrow = THREE.MathUtils.clamp(camera.aspect / 1.25, 0.5, 1)
    for (const part of ['handle', 'blade', 'face'] as const) {
      hold[part].set(...(from[part] as [number, number, number])).lerp(a.set(...(to[part] as [number, number, number])), k)
    }
    hold.handle.x *= narrow
  }

  function drawOwnBat(delta: number) {
    const { phase, since, style } = game
    if (swing >= 0) {
      swing += delta
      if (swing < 0.07) between(HOLDS.lifted, HOLDS.contact, swing / 0.07)
      else if (swing < 0.17) between(HOLDS.contact, HOLDS.through, (swing - 0.07) / 0.1)
      else if (swing < 0.32) between(HOLDS.through, HOLDS.after, ease((swing - 0.17) / 0.15))
      else between(HOLDS.after, HOLDS.guard, ease(THREE.MathUtils.clamp((swing - 0.8) / 0.5, 0, 1)))
      if (swing > 1.3) swing = -1
    } else {
      const lift = phase === 'runup' ? ease(THREE.MathUtils.clamp((since - style.runup + 0.55) / 0.5, 0, 1)) : phase === 'delivery' ? 1 : phase === 'dead' && game.result?.shot === 'left' ? Math.max(0, 1 - since * 2.5) : 0
      between(HOLDS.guard, HOLDS.lifted, lift)
      // Taps the crease while he waits.
      if (!still && lift === 0) hold.handle.y += Math.max(0, Math.sin(stage.time * 5)) * 0.012
    }
    const { handle, blade, face } = hold
    blade.normalize()
    const wrist = b.copy(handle)
    fromEyes(handle, camera, wrist.x, wrist.y, wrist.z)
    blade.applyQuaternion(camera.quaternion)
    face.applyQuaternion(camera.quaternion)
    bats.show(0, group.worldToLocal(c.copy(handle)), way(aLocal, blade), way(bLocal, face))
    const narrow = Math.min(1, camera.aspect)
    SHOULDERS.forEach(([x, y, z], i) => {
      a.copy(handle).addScaledVector(blade, i ? 0.07 : 0.18)
      // The elbow follows the hand, so a forearm is always a forearm's length and comes in from below the picture.
      fromEyes(c, camera, x * narrow, y, z).lerp(a, 0.5)
      c.add(b.set(BEND[i][0] * narrow, BEND[i][1], 0).applyQuaternion(camera.quaternion))
      hands.pill(c, a, 0.047, SKINS[1], 0.043)
      hands.pill(b.copy(a).addScaledVector(blade, -0.05), c.copy(a).addScaledVector(blade, 0.05), 0.04, TINTS.glove, 0.046)
    })
  }

  function drawBall(delta: number) {
    const { ball, phase, fielders, bowler } = game
    if (game.inHand) {
      // In the bowler's hand, or tossed from palm to palm while he waits.
      const who = fielders[BOWLER]
      const arm = bowler.arm
      const turn = -2.9 + arm * 2.95
      const [side, ahead, up] = arm > 0 ? [0.2, Math.sin(turn) * 0.66, 1.38 + Math.cos(turn) * 0.66 + Math.sin(Math.min(1, arm * 1.15) * Math.PI) * 0.3] : [0.26, 0.1, 0.92]
      const [sin, cos] = [Math.sin(who.yaw), Math.cos(who.yaw)]
      set(ball.at, who.at.x + cos * side - sin * ahead, up, who.at.z - sin * side - cos * ahead)
      set(ball.velocity, 0, 0, 0)
    }
    const flying = phase === 'delivery' || phase === 'play'
    drawn.show(ball, flying ? clock.spare : 0, delta, eye, 0.0036)
    if (ball.at.y < 12) brush.shadow(ball.at.x, ball.at.z, 0.06 + ball.at.y * 0.015)

    if (!flying) {
      marks = 0
      return
    }
    spaced += delta
    if (spaced > 0.016) {
      spaced = 0
      const oldest = trail.pop()!
      set(oldest, drawn.mesh.position.x, drawn.mesh.position.y, drawn.mesh.position.z)
      trail.unshift(oldest)
      marks = Math.min(trail.length, marks + 1)
    }
    for (let i = 1; i < marks; i++) {
      const [p, q] = [trail[i - 1], trail[i]]
      const far = eye.distanceTo(a.set(p.x, p.y, p.z))
      brush.streak(p, q, Math.max(0.014, far * 0.0026) * (1 - i / trail.length), phase === 'play' ? TINTS.chalk : TINTS.gold)
    }
  }

  const ends: Vec[] = [vec(), vec()]
  /** The stumps stand until they are hit; then the one that was hit goes over and takes the bails with it. */
  function drawStumps(delta: number) {
    if (bails >= 0) {
      bails += delta
      if (game.phase === 'wait' && bails > 0.6 || !playing) bails = -1
    }
    for (const end of [10, -10]) {
      const away = end > 0 && bails > 0 ? bails : 0
      for (const side of [-1, 0, 1]) {
        const full = side === game.struck ? 1.45 : Math.abs(side - game.struck) === 1 ? 0.34 : 0.08
        const fallen = Math.min(full, away * (side === game.struck ? 5.5 : 3))
        const foot = side === game.struck ? Math.min(0.9, away * 1.6) : 0
        set(ends[1], side * 0.114, 0.018, end + foot)
        set(ends[0], side * (0.114 + Math.sin(fallen) * 0.12), 0.018 + STUMPS * Math.cos(fallen), end + foot + STUMPS * Math.sin(fallen))
        brush.pill(ends[0], ends[1], 0.021, TINTS.wood)
      }
      for (const side of [-0.06, 0.06]) {
        const y = Math.max(0.02, STUMPS + 0.012 + away * 3.1 - away * away * 4.9)
        const landed = Math.min(0.76, away)
        const spin = landed * 17 * Math.sign(side)
        const [x, z] = [side + landed * side * 14, end + landed * 1.7]
        set(ends[0], x + Math.cos(spin) * 0.055, y + Math.sin(spin) * 0.055, z)
        set(ends[1], x - Math.cos(spin) * 0.055, y - Math.sin(spin) * 0.055, z)
        brush.pill(ends[0], ends[1], 0.011, TINTS.wood)
      }
    }
  }

  let owed = 0
  let turn = 0
  function offer() {
    if (!player.enabled || player.riding) return
    const away = Math.hypot(player.position.x - home.x, player.position.z - home.z)
    if (away < 3.6) stage.offer({ text: overs ? 'bat another over' : 'bat an over', distance: away, run: begin })
    else stage.tags.push(sign)
  }

  return {
    get current(): Scoreline | null {
      if (!playing) return null
      return { game: 'cricket', score: game.total + game.running, wickets: game.wickets, left: game.left, best: best('cricket'), line: `${game.total} for ${game.wickets}`, power: 0 }
    },
    leave,
    press(_, ago, touch) {
      if (!playing) return false
      act(ago, touch)
      return true
    },
    release() {},
    update(delta) {
      group.worldToLocal(eye.copy(camera.position))
      const far = Math.hypot(eye.x, eye.z)
      const seen = far < seenFrom
      group.visible = far < reach
      if (cage) cage.visible = cage.position.distanceTo(camera.position) < netsFrom
      watchers.update(delta, eye, playing ? game.ball.at : MIDDLE)
      if (light && seen && !playing) {
        // Nobody is batting, so on a phone the fielders can fidget at a third of the rate.
        offer()
        lights.update(true, far)
        owed += delta
        if (++turn % 3) return
        delta = owed
      }
      owed = 0
      bats.clear()
      brush.clear()
      drawn.mesh.visible = false
      if (playing) stayAtCrease(delta)
      lights.update(group.visible, far)
      if (!seen) {
        brush.flush()
        return
      }
      line.update(delta, still)
      if (game.phase === 'wait') tapped = null
      takeAim()
      if (!playing || player.enabled) clock.run(delta, game.step)

      if (playing) {
        look(delta)
        if (!still || crouch === 0) crouch = still ? 1 : crouch + (1 - crouch) * (1 - Math.exp(-delta * 5))
        stage.offer({ text: 'swing', distance: -1, run: () => act(input.ago()) })
      } else {
        crouch = still ? 0 : Math.max(0, crouch - delta * 3)
        if (!light) offer()
      }
      const mine = throughEyes(stage)
      if (mine) camera.position.y -= crouch * CROUCH
      drawTeam()
      if (mine && playing) drawOwnBat(delta)
      drawBall(delta)
      drawStumps(delta)
      brush.flush()
    },
  }
}
