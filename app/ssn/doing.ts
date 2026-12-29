import type { World } from '@/lib/ssn-world'
import type { Layer } from '@/lib/ssn-world/controls-keys'
import type { Wayfinder } from '@/lib/ssn-world/wayfinding'
import { gamesOf } from './games-badge'
import { onPadButton, press } from './pad'
import { scoreOf, waysOf } from './read'
import { roomOf } from './social-read'

/** What the player is in the middle of, which decides what the buttons are for. */
export type Doing = 'walk' | 'ride' | 'carried' | 'seated' | 'cricket' | 'football' | 'hoops' | 'pong' | 'dance' | 'chase' | 'table'

export function doingOf(world: World): Doing {
  const { walker } = world
  const room = roomOf(world)
  if (room?.open) return 'table'
  if (room && room.pong.side !== null) return 'pong'
  const score = scoreOf(world)
  if (score) return score.game
  const game = gamesOf(world)?.view()
  if (game?.dancing) return 'dance'
  if (walker.carried) return 'carried'
  if (walker.riding) return 'ride'
  if (game?.phase === 'play' && game.game !== 'dance') return 'chase'
  return walker.seated ? 'seated' : 'walk'
}

/** Does what is on offer. From behind you may be looking elsewhere, so face that way first. */
export function act(world: World) {
  world.walker.face()
  world.act()
}

/** Things to hit or shoot: the picture wants the taps, and your body faces where you look. */
export const isSport = (doing: Doing) => doing === 'cricket' || doing === 'football' || doing === 'hoops' || doing === 'pong'

/** Gets the walker ready for it: which fingers steer, which ones shoot, and whether a small push is already a run. */
export function brace({ walker }: World, doing: Doing, hurry: boolean) {
  walker.aiming = walker.fingers.tight = isSport(doing)
  walker.fingers.off = doing === 'dance' || doing === 'table'
  walker.hurry = hurry && doing === 'chase'
  return walker
}
export function getUp({ walker }: World) {
  walker.seated = false
}

const WAYS_OUT: Partial<Record<Doing, string>> = {
  ride: 'get off', carried: 'get off', seated: 'get up', cricket: 'leave', football: 'leave', hoops: 'leave', pong: 'leave', table: 'get up',
}
/** Which of the races is on, or ''. The cycle or scooter is part of the game, so getting off it is leaving. */
export const racing = (world: World) => {
  const game = gamesOf(world)?.view()?.game
  return game === 'race' || game === 'prix' ? game : ''
}
/** What getting out of this is called, or '' when nothing has hold of you. */
export const wayOut = (world: World, doing: Doing) => doing === 'ride' && racing(world) !== '' ? 'leave' : WAYS_OUT[doing] ?? (doing === 'walk' && world.interior.inside ? 'go out' : '')

/** Gets the player out of a match, off a ride, up from a seat or out of a room, whichever they are in. Walking somewhere by themselves comes first. */
export function stop(world: World) {
  const { sports, traffic: { rides }, backseat, interior, stage, walker } = world
  if (walker.journey) return walker.stay()
  switch (doingOf(world)) {
    case 'table': case 'pong': return roomOf(world)?.leave()
    case 'cricket': case 'football': case 'hoops': return sports.leave()
    case 'ride': return racing(world) ? gamesOf(world)?.out() : rides?.park()
    case 'carried':
      if (backseat.riding === true) return backseat.hopOff()
      if ((rides?.aboard?.speed ?? 0) < 0.5) return rides?.alight()
      return stage.bus.emit('say', { text: 'not while it is moving. wait for the next stop' })
    case 'seated': return getUp(world)
    default: interior.leave()
  }
}

/** Does something with the paths: now, or as soon as they have come down. */
export function onceMapped(world: World, run: (ways: Wayfinder) => void) {
  const { stage: { bus }, late } = world
  const now = waysOf(world)
  if (now) return run(now)
  bus.emit('say', { text: 'one moment. still learning the paths' })
  void late.want('quests').then(up => {
    const ways = up && waysOf(world)
    if (ways) run(ways)
    else bus.emit('say', { text: 'the paths haven\'t come down yet. blame the signal, and try again' })
  })
}

/** Hands the walker its gamepad and its double taps. Returns how to take them back. */
export function lendHands(world: World) {
  const { walker, stage } = world
  walker.onPad = onPadButton
  walker.onTwice = (x, y) => onceMapped(world, ways => void walker.travelTo(stage, ways, x, y))
  walker.onEscape = () => void press(window, 'Escape', true)
  return () => {
    walker.onPad = walker.onTwice = walker.onEscape = null
  }
}

/** Which sets of keys count, lowest first. */
export function layersOf(world: World, photo: boolean): Layer[] {
  const doing = doingOf(world)
  const games = gamesOf(world)
  const view = games?.view()
  const layers: Layer[] = ['campus']
  if (wayOut(world, doing) || world.walker.journey) layers.push('busy')
  if (doing === 'cricket' || doing === 'football' || doing === 'pong') layers.push('sport')
  if (view) layers.push('game')
  if (view && view.guise !== null) layers.push('hide')
  if (doing === 'dance') layers.push('dance')
  if (games?.session.card && !view) layers.push('card')
  else if (games?.invite && !view) layers.push('invite')
  if (photo) layers.push('photo')
  return layers
}
