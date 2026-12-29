import * as THREE from 'three'
import { BASKETBALL, createClock, set, type Vec } from './ball'
import { basketballCourts, fromField, toField } from './fields'
import { createBrush, SKINS } from './figures'
import { hoopFixtures } from './fixtures'
import { random } from './geo'
import { createHoops, type Hoop } from './hoops'
import { fromEyes, lines, pitchGroup, throughEyes, type Game, type Scoreline, type Tools } from './play'
import { createBallMesh, createHoopNets } from './sports-kit'

const SEEN = 100

const say = lines({
  near: ['two points. nobody was marking you.', 'in. the net barely noticed.', 'clean.'],
  far: ['three. do that during trials.', 'three points, from the car park almost.'],
  streak: ['in a row. the court is yours.', 'in a row. suspicious.', 'in a row. someone film this.'],
  miss: ['off. the rim is slightly bent, everyone says so.', 'no. close, but no.', 'short. eat something.'],
})

/** A ball by each basketball court, and somewhere to throw it. */
export function createHoopsMatch({ stage, brush: hands, best, record }: Tools): Game {
  const { player, bus, camera } = stage
  const light = stage.tier === 'low'
  /** The camera, measured from the middle of the court. */
  const eye = new THREE.Vector3()
  const front = new THREE.Vector3()
  const hand = new THREE.Vector3()
  const elbow = new THREE.Vector3()

  const courts = basketballCourts(stage.campus).map((field, i) => {
    const group = pitchGroup(stage, field)
    const ends: Hoop[] = [{ x: 0, z: -field.along, facing: 1 }, { x: 0, z: field.along, facing: -1 }]
    hoopFixtures(ends, group)
    createHoopNets(ends, group)
    const outside = (at: Vec) => {
      const [x, z] = fromField(field, at.x, at.z)
      return new THREE.Vector3(x, at.y, z)
    }
    const game = createHoops(ends, { x: 1.6, z: -field.along + 7.4 }, random(Date.now() % 1e9 + i), {
      shoot: at => bus.emit('kick', { at: outside(at), power: 0.2 }),
      rattle: (at, speed) => speed > 1.5 && bus.emit('kick', { at: outside(at), power: Math.min(0.35, speed / 25) }),
      score(streak) {
        record('hoops', streak)
        bus.emit('crowd', { mood: 'cheer' })
        bus.emit('say', { text: streak > 2 ? `${streak} ${say('streak')}` : say(game.distance > 6.7 ? 'far' : 'near'), tone: 'good' })
      },
      miss: () => bus.emit('say', { text: say('miss') }),
    })
    return {
      field, group, game, clock: createClock(), brush: createBrush(group, true, 1, 1),
      drawn: createBallMesh('basketball', BASKETBALL.radius, group, light),
    }
  })
  let here: (typeof courts)[number] | null = null

  const shoot = () => {
    if (!here?.game.held) return false
    here.game.shoot(player.yaw - here.field.yaw, player.speed)
    return true
  }

  function carry(court: (typeof courts)[number]) {
    const { game: { ball }, field } = court
    const own = throughEyes(stage)
    front.set(player.position.x - Math.sin(player.yaw) * 0.45, player.position.y + player.lift + 1.5, player.position.z - Math.cos(player.yaw) * 0.45)
    if (own) fromEyes(front, camera, 0, -0.27, -0.56)
    const [x, z] = toField(field, front.x, front.z)
    set(ball.at, x, Math.max(0.2, front.y), z)
    if (!own) return
    for (const side of [-1, 1]) {
      fromEyes(hand, camera, side * 0.115, -0.3, -0.53)
      fromEyes(elbow, camera, side * 0.36, -0.6, -0.14)
      hands.pill(hand, elbow, 0.036, SKINS[1])
      fromEyes(elbow, camera, side * 0.125, -0.21, -0.6)
      hands.pill(elbow, hand, 0.034, SKINS[1])
    }
  }

  return {
    get current(): Scoreline | null {
      const game = here?.game
      if (!game || !(game.held || game.flying)) return null
      return { game: 'hoops', score: game.streak, wickets: 0, left: null, best: best('hoops'), line: `${game.streak} in a row`, power: 0 }
    },
    leave() {
      for (const { game } of courts) if (game.held || game.streak) game.reset()
    },
    press: from => from === 'pointer' && shoot(),
    release() {},
    update(delta) {
      here = null
      for (const court of courts) {
        const { field, group, game, drawn, clock, brush } = court
        group.worldToLocal(eye.copy(camera.position))
        const away = Math.hypot(eye.x, eye.z)
        group.visible = away < (light ? 80 : 150)
        drawn.mesh.visible = false
        brush.clear()
        if (away > (light ? 60 : SEEN)) {
          if (game.held || game.streak) game.reset()
          brush.flush()
          continue
        }
        here = court
        const [px, pz] = toField(field, player.position.x, player.position.z)
        const gap = Math.hypot(px - game.ball.at.x, pz - game.ball.at.z)
        if (game.held && (!player.enabled || player.riding || Math.hypot(px, pz) > 26)) game.reset()
        else if (game.held) stage.offer({ text: 'shoot', distance: -1, run: shoot })
        else if (player.enabled && !player.riding && !game.flying && gap < 2) stage.offer({ text: 'pick up the ball', distance: gap, run: game.take })
        game.setWet(stage.air.wet)
        clock.run(delta, game.step)
        if (game.held) carry(court)
        drawn.show(game.ball, game.held ? 0 : clock.spare, delta, eye)
        if (!game.held) brush.shadow(game.ball.at.x, game.ball.at.z, 0.13 + game.ball.at.y * 0.02)
        brush.flush()
      }
    },
  }
}
