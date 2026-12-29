import * as THREE from 'three'
import type { InSteps } from './bit-by-bit'
import { createClock, FOOTBALL, set, vec, type Ball } from './ball'
import { footballField, fromField, toField } from './fields'
import { createBrush, createFrame, createPose, drawFigure, SKINS, stand, TINTS, upright, type Outfit } from './figures'
import { assembly, createFloodlights, footballFixtures } from './fixtures'
import { createFootball, SHOTS, type Pusher, type Shot } from './football'
import { random } from './geo'
import { lines, pitchGroup, type Game, type Scoreline, type Tools, type Touch } from './play'
import { createBallMesh, createNets } from './sports-kit'
import type { Tag } from './stage'
import type { Point } from './types'
import { createWatchers } from './watchers'

const SEEN = 160
/** Far enough back that the ball is still in view when you hit it. */
const NEAR = 2.7
/** Where you are stood for each shot: metres behind the ball, and how far down you look to see it and the goal. */
const BEHIND = 2.5
const LOOK = -0.1
const LINING = 0.9
/** Seconds of holding for full power. */
const FULL = 0.95

const say = lines<Shot | 'casual'>({
  goal: ['goal. he went the scenic route.', 'goal. nets are college property, please.', 'in. simple as that.', 'goal. the keeper is reviewing his choices.'],
  corner: ['top corner. counts double.', 'top corner. nobody is saving that. two points.', 'straight into the angle. two points.'],
  saved: ['saved. he watched your eyes.', 'saved. he does have attendance.', 'saved. look one way, shoot the other.', 'kept out. he’ll be unbearable now.'],
  post: ['off the post. so close it hurts.', 'woodwork. that sound will follow you.'],
  wide: ['wide. the hedge is unharmed.', 'wide. a free run for whoever fetches it.'],
  over: ['over the bar. isro has been informed.', 'over. less power, more civil engineering.'],
  casual: ['goal. no one was counting, but still.', 'goal. imaginary crowd, real joy.'],
})

const verdict = (score: number) =>
  score === 0 ? 'the keeper thanks you for the practice.'
  : score >= 8 ? 'somebody call the coach.'
  : score >= 5 ? 'properly good, that.'
  : score >= 3 ? 'respectable. walk home slowly.'
  : 'it was windy. say it was windy.'

const KEEPER: Outfit = { shirt: TINTS.orange, legs: TINTS.orange, shorts: TINTS.black, hat: null, skin: SKINS[0], gloves: TINTS.glove }

/** Where people sit to watch, out past the running track on the stand's side. */
const SEATS: Point[] = [[1, -38], [1, -36.6], [2, -35], [0, -27], [1, -25.4], [1, -20], [2, -18.6], [0, -17], [1, 18], [0, 19.6], [2, 27], [1, 28.5]]

export function* createFootballMatch({ stage, input, gaze, lamps, best, record }: Tools): InSteps<Game> {
  const { player, bus, camera, still } = stage
  const field = footballField(stage.campus)
  if (!field) return { current: null, update() {}, leave() {}, press: () => false, release() {} }
  // The goals stand on the outline's two short ends.
  const goals = { north: -field.along, south: field.along }
  const light = stage.tier === 'low'

  const group = pitchGroup(stage, field)
  const nets = createNets(goals, group)
  yield
  const drawn = [0, 1].map(() => createBallMesh('football', FOOTBALL.radius, group, light))
  yield
  const brush = createBrush(group, light, 60)
  yield
  const kit = assembly()
  yield* footballFixtures(field, kit, group, light)
  const [outX, outZ] = [field.across + 17, field.along * 0.62]
  const lights = yield* createFloodlights([[outX, -outZ], [outX, outZ], [-outX, outZ], [-outX, -outZ]], 14, 105, field, kit, lamps.football, light, group)
  kit.build(group)
  yield
  const watchers = createWatchers(SEATS.filter((_, i) => !light || i % 3 === 0).map(([x, z]): Point => [outX - 5 + x, z])
    .filter(([x, z]) => !stage.ground.isSolid(...fromField(field, x, z))), group, light, still)
  /** The camera, measured from the middle of the pitch. */
  const eye = new THREE.Vector3()
  const clock = createClock()
  const outside = (x: number, y: number, z: number) => {
    const [wx, wz] = fromField(field, x, z)
    return new THREE.Vector3(wx, y, wz)
  }
  let shots = 0
  let casual = 0
  /** The spot on the screen being tapped, if the shot came from a finger. */
  let tapped: Touch | null = null
  /** Metres still to step forward into the kick. */
  let stepIn = 0
  let charging: { ball: Ball; since: number } | null = null

  const game = createFootball(goals, field.across, random(Date.now() % 1e9), {
    kick(at, power) {
      bus.emit('kick', { at: outside(at.x, at.y, at.z), power })
      if (game.playing) lining = LINING
    },
    net: (_, at, speed) => nets.strike(at, speed),
    shot(what, score) {
      const good = what === 'goal' || what === 'corner'
      if (good) bus.emit('goal', { score })
      bus.emit('crowd', { mood: good ? 'cheer' : 'groan' })
      if (good) watchers.cheer()
      else watchers.groan()
      bus.emit('say', { text: say(what), tone: good ? 'good' : 'bad' })
    },
    casual() {
      watchers.cheer()
      casual++
      bus.emit('goal', { score: casual })
      bus.emit('crowd', { mood: 'cheer' })
      bus.emit('say', { text: say('casual'), tone: 'good' })
    },
    over(score) {
      record('football', score)
      bus.emit('say', { text: `${score} ${score === 1 ? 'point' : 'points'} from ${SHOTS}. ${verdict(score)}`, tone: score > 2 ? 'good' : 'plain' })
    },
  })

  const pusher: Pusher = { x: 0, z: 0, vx: 0, vz: 0, yaw: 0 }
  const target = vec()

  function readPlayer(delta: number) {
    const [x, z] = toField(field!, player.position.x, player.position.z)
    pusher.vx = (x - pusher.x) / Math.max(delta, 1e-3)
    pusher.vz = (z - pusher.z) / Math.max(delta, 1e-3)
    pusher.x = x
    pusher.z = z
    pusher.yaw = player.yaw - field!.yaw
    // A jump across campus isn't a run-up.
    if (Math.hypot(pusher.vx, pusher.vz) > 25) pusher.vx = pusher.vz = 0
  }

  const ray = new THREE.Vector3()
  /** The pitch's own directions, without its place. */
  const turned = { ...field, x: 0, z: 0 }
  /** Where your eyes, or your finger, meet the goal you are facing. Nothing if that's well wide of it. */
  function lookAtGoal(touch: Touch | null = null) {
    if (touch) ray.set(touch.x, touch.y, 0.5).unproject(camera).sub(camera.position)
    else ray.set(-Math.sin(player.yaw), Math.tan(player.pitch), -Math.cos(player.yaw))
    const [ahead, rise] = [ray.length(), ray.y]
    const [dx, dz] = toField(turned, ray.x, ray.z)
    const line = dz < 0 ? goals.north : goals.south
    const away = line - pusher.z
    if (dz * away <= 0 || Math.abs(dz) < ahead * 0.3 || Math.abs(away) > 38) return null
    const far = away / dz
    const x = pusher.x + dx * far
    if (Math.abs(x) > 7) return null
    set(target, x, THREE.MathUtils.clamp(player.position.y + 1.68 + rise * far, 0.2, 3), line)
    return target
  }

  function strike(ball: Ball, power: number) {
    charging = null
    stepIn = still ? 0 : Math.max(0, Math.min(1.1, reachable(ball) - 1))
    const run = Math.min(9, Math.max(0, -pusher.vx * Math.sin(pusher.yaw) - pusher.vz * Math.cos(pusher.yaw)))
    // Moving across the ball as you hit it bends the shot.
    const across = pusher.vx * Math.cos(pusher.yaw) - pusher.vz * Math.sin(pusher.yaw)
    game.kick(ball, power, run, pusher.yaw, player.pitch, lookAtGoal(tapped), THREE.MathUtils.clamp(-across / 4, -1, 1))
  }

  /** Walks you round behind each new ball, facing the goal, unless you would rather do it yourself. */
  function lineUp(delta: number) {
    if (lining <= 0) return
    if (game.phase !== 'placed' || player.speed > 0.4 || charging) {
      if (game.phase === 'placed') lining = 0
      return
    }
    lining -= delta
    const [sx, sz] = game.spot
    const long = Math.hypot(sx, sz - goals.north)
    const [x, z] = [sx + (sx / long) * BEHIND, sz + ((sz - goals.north) / long) * BEHIND]
    const [wx, wz] = fromField(field!, x, z)
    if (still) {
      lining = 0
      stage.place([wx, wz], fromField(field!, 0, goals.north))
      player.pitch = LOOK
      return
    }
    const k = 1 - Math.exp(-delta * 5)
    player.position.x += (wx - player.position.x) * k
    player.position.z += (wz - player.position.z) * k
    gaze.towards(field!.yaw + Math.atan2(x, z - goals.north), LOOK, 6, delta, true)
  }

  /** Holding builds up power; a plain tap is a decent, sensible kick. */
  function address(ball: Ball, touch: Touch | null = null) {
    if (charging) return
    tapped = touch
    if (input.held) charging = { ball, since: 0 }
    else strike(ball, 0.45)
  }

  /** One stride into the ball as you hit it. */
  function lunge(delta: number) {
    if (stepIn <= 0) return
    const move = Math.min(stepIn, delta * 6)
    stepIn -= move
    const [x, z] = [player.position.x - Math.sin(player.yaw) * move, player.position.z - Math.cos(player.yaw) * move]
    if (stage.ground.blocked(x, z)) return
    player.position.x = x
    player.position.z = z
  }

  const power = () => (charging ? Math.min(1, charging.since / FULL) : 0)
  const reachable = (ball: Ball) => Math.hypot(ball.at.x - pusher.x, ball.at.z - pusher.z)

  function begin() {
    casual = 0
    game.start()
    lining = LINING
    if (!shots++) bus.emit('say', { text: matchMedia('(pointer: coarse)').matches ? 'five shots. tap where you want it. hold for longer to hit it harder.' : 'five shots. it goes where you look, and holding hits it harder. he is watching your eyes.' })
  }
  /** Seconds left of being walked to the ball. */
  let lining = 0

  function leave() {
    charging = null
    lining = 0
    game.stop()
  }

  function offers(delta: number) {
    if (game.playing) {
      const [sx, sz] = game.spot
      const strayed = Math.hypot(pusher.x - sx, pusher.z - sz)
      // A menu is open: the keeper waits. Being taken somewhere else shows as distance, and goes unremarked.
      if (!player.enabled && strayed < 12) return
      if (!player.enabled || player.riding || strayed > 12) {
        if (player.enabled && strayed < 40) bus.emit('say', { text: 'you walked off. the keeper claims it as a win.' })
        leave()
        return
      }
      lineUp(delta)
      if (game.phase !== 'placed') return
      if (reachable(game.ball) < NEAR) stage.offer({ text: charging ? 'let go' : 'shoot', distance: -1, run: () => address(game.ball) })
      else {
        putSign(sx, 0.7, sz)
        sign.text = `ball ${game.taken + 1} of ${SHOTS}`
        stage.tags.push(sign)
      }
      return
    }
    if (!player.enabled) return
    const [sx, sz] = game.spot
    const waiting = Math.hypot(game.ball.at.x - sx, game.ball.at.z - sz) < 0.6
    const away = Math.hypot(pusher.x - sx, pusher.z - sz)
    if (waiting && away < 4.5 && !player.riding) stage.offer({ text: shots ? 'five more shots' : 'take five shots', distance: away * 0.4, run: begin })
    else if (waiting && away > 5) {
      putSign(sx, 0.9, sz)
      sign.text = 'five shots'
      stage.tags.push(sign)
    }
    for (const ball of game.balls) {
      if (ball === game.ball && waiting || player.riding) continue
      const gap = reachable(ball)
      if (gap < NEAR) stage.offer({ text: charging ? 'let go' : 'kick', distance: gap, run: () => address(ball) })
    }
  }
  const sign: Tag = { text: '', at: new THREE.Vector3(), kind: 'goal', reach: 75 }
  function putSign(x: number, y: number, z: number) {
    const [wx, wz] = fromField(field!, x, z)
    sign.at.set(wx, y, wz)
  }

  const pose = createPose()
  const frame = createFrame()

  function drawKeeper() {
    const { keeper, body } = game
    const at = [keeper.x, keeper.z] as const
    if (!keeper.dive) {
      stand(pose)
      const bounce = still ? 0 : Math.abs(Math.sin(keeper.stride * 5 + stage.time * 3)) * 0.05
      const alert = game.phase === 'placed' ? 1 : 0.5
      pose.hip.y = 0.88 - alert * 0.12 + bounce * 0.5
      pose.hip.z = 0.1 * alert
      pose.lean = 0.3 * alert
      const step = Math.sin(keeper.stride * 6) * Math.min(1, keeper.speed) * 0.1
      set(pose.footL, -0.24 - step, 0.05 + bounce, 0)
      set(pose.footR, 0.24 - step, 0.05 + bounce, 0)
      set(pose.handL, -0.52, 0.98 + alert * 0.12, -0.32)
      set(pose.handR, 0.52, 0.98 + alert * 0.12, -0.32)
      upright(frame, at[0], 0, at[1], Math.PI)
    } else {
      // Stretched out from his feet to his hands, chest to the ball.
      const { a, b } = body
      const [ux, uy] = [b.x - a.x, b.y - a.y]
      const long = Math.hypot(ux, uy) || 1
      const flat = keeper.dive
      stand(pose)
      set(pose.hip, 0, 0.9, 0)
      pose.lean = -0.05
      set(pose.footL, -0.16, 0.06, 0.12 * flat)
      set(pose.footR, 0.16, 0.12 + 0.18 * flat, 0.22 * flat)
      const top = Math.max(1.2, Math.min(2.05, long + 0.35))
      set(pose.handL, -0.13, 1.05 + (top - 1.05) * flat, -0.28 + flat * 0.12)
      set(pose.handR, 0.13, 1.05 + (top - 1.05) * flat, -0.28 + flat * 0.12)
      set(frame.up, ux / long, uy / long, 0)
      // He faces up the pitch, so his right is the other way round.
      set(frame.right, -uy / long, ux / long, 0)
      set(frame.back, 0, 0, -1)
      set(frame.at, a.x - (ux / long) * 0.25, Math.max(0.1, a.y - 0.25 * (uy / long)), at[1])
    }
    brush.close = !light && Math.hypot(eye.x - keeper.x, eye.z - keeper.z) < 22
    brush.plain = light && Math.hypot(eye.x - keeper.x, eye.z - keeper.z) > 25
    drawFigure(brush, frame, pose, KEEPER)
  }

  /** Dots along the grass show the line and how hard you're about to hit it. */
  function drawAim() {
    const ball = charging?.ball ?? (game.phase === 'placed' && reachable(game.ball) < NEAR ? game.ball : null)
    if (!ball) return
    const goal = lookAtGoal(tapped)
    const [dx, dz] = goal ? [goal.x - ball.at.x, goal.z - ball.at.z] : [-Math.sin(pusher.yaw), -Math.cos(pusher.yaw)]
    const size = Math.hypot(dx, dz) || 1
    const full = power()
    for (let i = 1; i <= 9; i++) {
      const lit = full * 9 >= i - 0.5
      const tint = !lit ? TINTS.chalk : i > 7 ? TINTS.red : TINTS.gold
      brush.dot(ball.at.x + (dx / size) * (0.3 + i * 0.32), 0.05, ball.at.z + (dz / size) * (0.3 + i * 0.32), lit ? 0.045 : 0.022, tint)
    }
    if (!goal) return
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2
      brush.dot(goal.x + Math.cos(angle) * 0.3, goal.y + Math.sin(angle) * 0.3, goal.z + 0.2 * Math.sign(-goal.z), 0.06, TINTS.chalk)
    }
    brush.dot(goal.x, goal.y, goal.z + 0.2 * Math.sign(-goal.z), 0.06, TINTS.red)
  }

  return {
    get current(): Scoreline | null {
      if (!game.playing) return null
      const { score, left } = game
      return { game: 'football', score, wickets: 0, left, best: best('football'), line: `${score} ${score === 1 ? 'point' : 'points'}`, power: power() }
    },
    leave,
    press(_, __, touch) {
      if (game.phase !== 'placed' || reachable(game.ball) > NEAR) return false
      address(game.ball, touch)
      return true
    },
    release(kept) {
      if (!kept) {
        // It was a drag to look around, not a shot.
        charging = tapped = null
      } else if (charging && tapped) strike(charging.ball, Math.min(1, 0.45 + power() * 0.55))
      else if (charging) strike(charging.ball, 0.2 + power() * 0.8)
    },
    update(delta) {
      group.worldToLocal(eye.copy(camera.position))
      const far = Math.hypot(eye.x, eye.z)
      const seen = far < (light ? 100 : SEEN)
      group.visible = far < (light ? 130 : 250)
      nets.mesh.visible = seen
      lights.update(group.visible, far)
      watchers.update(delta, eye, game.ball.at)
      brush.clear()
      if (!seen) {
        for (const { mesh } of drawn) mesh.visible = false
        if (game.playing) leave()
        brush.flush()
        return
      }
      readPlayer(delta)
      offers(delta)
      if (charging) {
        charging.since += delta
        if (reachable(charging.ball) > NEAR + 0.6 || !player.enabled) charging = null
        else if (charging.since > FULL * 1.8) strike(charging.ball, 1)
      }
      game.setWet(stage.air.wet)
      const goal = lookAtGoal()
      if (goal && goal.z === goals.north) game.look(goal.x)
      lunge(delta)
      if (game.phase !== 'placed') tapped = null
      const walking = player.enabled && player.lift < 0.4 ? pusher : null
      clock.run(delta, () => game.step(walking))
      nets.update(delta, still)
      drawKeeper()
      drawAim()
      game.balls.forEach((ball, i) => {
        drawn[i].show(ball, clock.spare, delta, eye, 0.0022)
        if (ball.at.y < 8) brush.shadow(ball.at.x, ball.at.z, 0.12 + ball.at.y * 0.02)
      })
      brush.flush()
    },
  }
}

