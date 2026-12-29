'use client'

import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import Link from 'next/link'
import { ArrowLeft, Camera, Menu, MessageCircle } from 'lucide-react'
import { randomAvatar } from '@/lib/ssn-live/avatar'
import { EMOTES } from '@/lib/ssn-live/protocol'
import type { Campus as CampusMap, Frame, World } from '@/lib/ssn-world'
import { oneByOne, unlessCalledOff } from '@/lib/ssn-world/called-off'
import { handling } from '@/lib/ssn-world/controls-settings'
import type { KeyId } from '@/lib/ssn-world/controls-keys'
import { wantCalendar } from '@/lib/ssn-world/festival-tell'
import { attachLand } from '@/lib/ssn-world/land-data'
import { githubUrl } from '@/lib/site'
import { isNumber, recall, remember } from '@/lib/ssn-world/memory'
import type { Result } from '@/lib/ssn-world/semester'
import { wish } from '@/lib/ssn-world/sound-levels'
import type { System, View } from '@/lib/ssn-world/stage'
import type { Point } from '@/lib/ssn-world/types'
import { aloneOnPage } from './alone'
import { arrive, partOf, ROOM_PARTS, tieOf, walkTo, type Target } from './arrive'
import { Choices } from './choices'
import { Controls, Way } from './controls'
import { COVERED, hideCovered } from './covered'
import { watchDialogs } from './dialogs'
import { act, stop } from './doing'
import { fullOnEntry, goFull, leaveFull } from './full'
import { FullButton, SwipeUp, TurnIt } from './full-button'
import { gamesOf } from './games-badge'
import { meaningNow, watchHands } from './hands'
import { GoToButton } from './goto-button'
import { createGreeting } from './greeting'
import { Intro } from './intro'
import { CapInline, ForKeys } from './keys'
import { CORNER, Labels } from './labels'
import { Arriving, Opening, piece, usePart } from './later'
import { createLegs } from './legs'
import { describe, myAvatar, onAvatar, wearAvatar } from './me'
import { isPanel, OPEN_EVENT, PANELS } from './panels'
import { savePhoto } from './photo'
import { watchSpareFingers } from './press'
import { canPace, chooseFrom, closeMenu, coinsOf, companyOf, dressWalker, menuOf, nextSemester, placeOf, resultOf, runOf, setCalm, socialOf, type Menu as ShopMenu } from './read'
import { copy, fetchCampus, fetchLand, judgePace, painted, watchFrames } from './safety'
import { applySky, attempt, liveAddress, pickTier, probeGraphics, saveCalm, savedCalm, saveQuality, savedQuality, savedSound, saveSound, savesData, tooMuch, VIEW_NAMES, type Quality, type Sky } from './settings'
import { Dock } from './shell'
import { openChat } from './social-read'
import { joinFriend, saveStart, type StartId } from './start'
import { Status } from './status'
import { isTab } from './tabs'
import { createTicker, useFrame } from './ticker'
import { focus, glass, IconButton, letGo, ROOMY, ViewButton } from './ui'
import { TALK_EVENT } from './voice-now'
import { Emotes } from './wheel'

/** What can wait until the campus is up, in the order it is likely to be wanted. */
const LATER = {
  keys: piece(() => import('./first-keys').then(from => from.FirstKeys)),
  mouse: piece(() => import('./first-keys').then(from => from.MouseLook)),
  mini: piece(() => import('./map').then(from => from.MiniMap)),
  goto: piece(() => import('./goto').then(from => from.GoTo)),
  panel: piece(() => import('./panel').then(from => from.Panel)),
  run: piece(() => import('./run').then(from => from.RunBar)),
  result: piece(() => import('./run').then(from => from.ResultCard)),
  sheet: piece(() => import('./sheet').then(from => from.Sheet)),
  social: piece(() => import('./social-layer').then(from => from.SocialLayer)),
  order: piece(() => import('./order').then(from => from.Order)),
  score: piece(() => import('./scoreboard').then(from => from.Scoreboard)),
  games: piece(() => import('./games-hud').then(from => from.GamesHud)),
  voice: piece(() => import('./voice-bar').then(from => from.VoiceBar)),
  here: piece(() => import('./who-is-here').then(from => from.WhoIsHere)),
  flat: piece(() => import('./map').then(from => from.FlatMap)),
}
/** Brings them all down, one after another, when the page has nothing better to do, for as long as anybody is on it. */
const fetchLater = (signal: AbortSignal) => oneByOne(signal, Object.values(LATER).map(each => each.fetch),
  () => new Promise<unknown>(done => (typeof requestIdleCallback === 'function' ? requestIdleCallback(done, { timeout: 1500 }) : setTimeout(done, 200))))

type Line = { id: number; text: string; tone: 'good' | 'bad' | 'plain' }
type Stand = { at: Point; look: Point }
type Room = NonNullable<ReturnType<World['interior']['stepOut']>>
/** Where the player was, so changing the quality puts them back. From inside a room that is its door, and then `room` once it is up again. */
type Resume = Stand & { campus: string; room: Room | null }
const standOf = ({ position: { x, z }, yaw }: World['walker']): Stand => ({ at: [x, z], look: [x - Math.sin(yaw), z - Math.cos(yaw)] })

const EDGES = {
  '--top': 'max(16px, env(safe-area-inset-top))', '--bottom': 'max(16px, env(safe-area-inset-bottom))',
  '--left': 'max(16px, env(safe-area-inset-left))', '--right': 'max(16px, env(safe-area-inset-right))',
} as React.CSSProperties
const STEPS = {
  map: { done: 0.08, text: 'unfolding the map' },
  parts: { done: 0.2, text: 'waking up security' },
}
/** Where remarks go while a panel is open: over it on an upright phone, beside it on anything wider. The menu, and a list in the middle of a phone on its side, leave them nowhere. */
const besides = (panel: string) => {
  if (isTab(panel)) return 'in-data-[hands=touch]:invisible'
  const above = panel === 'goto' ? 'max-sm:bottom-[calc(min(80dvh,38rem)+max(22px,env(safe-area-inset-bottom))+8px)]!' : 'max-sm:bottom-[calc(72dvh+max(20px,env(safe-area-inset-bottom))+8px)]!'
  const aside = isPanel(panel) ? '[@media(max-height:480px)]:left-0! sm:[@media(max-height:480px)]:right-[calc(var(--right)+min(27rem,62vw))]!' : '[@media(max-height:480px)]:hidden'
  return `${above} max-sm:text-[min(0.875rem,16px)] sm:right-[calc(var(--right)+min(24rem,48vw))]! ${aside}`
}
const TONES = { good: 'text-[#a6efba]', bad: 'text-[#ffb0a5]', plain: 'text-white' }

/** Two campuses are never built at once: the next waits for the last to finish or give up. */
let building: Promise<void> = Promise.resolve()

const invitedTo = () => {
  const asked = new URLSearchParams(location.search)
  const code = (asked.get('with') ?? asked.get('campus') ?? '').toLowerCase()
  const by = Number(asked.get('by'))
  // Whether it is a real one is for the live client to say.
  return { code: /^[a-z0-9]{4,16}$/.test(code) ? code : '', by: Number.isSafeInteger(by) && by > 0 ? by : 0 }
}
const setSound = async (world: World, on: boolean) => {
  wish.on = on
  try {
    await (world.audio as System & { setOn?: (on: boolean) => unknown }).setOn?.(on)
    return true
  } catch (error) {
    console.warn(error)
    return false
  }
}
/** Phones only allow a few graphics contexts, so hand this one back now rather than when it is collected. */
const retire = (world: World) => {
  try {
    world.dispose()
  } catch (error) {
    console.error(error)
  }
  world.stage.renderer.forceContextLoss()
}

const loseContext = (canvas: HTMLCanvasElement) => canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext()

/** The map's credit is on screen at all times; where there is no room for the rest, it is one press away: on the help page, or on the first screen of a phone right here. */
function Credits({ walking, onMore }: { walking: boolean; onMore: () => void }) {
  const [all, setAll] = useState(false)
  // Taller than the strip, upwards, where there is nothing else to press: enough for a mouse, and for a thumb where they are thumb's work.
  const link = `-mb-[2px] -mt-[11px] rounded-sm pb-[2px] pt-[11px] underline-offset-2 hover:underline in-data-[hands=touch]:-mt-[31px] in-data-[hands=touch]:pt-[31px] ${focus}`
  // Under a thumb that is looking for the stick, only the button may answer.
  const away = walking ? `${link} in-data-[hands=touch]:pointer-events-none!` : link
  const [button, rest] = walking ? ['xl:pointer-fine:hidden', 'hidden xl:pointer-fine:inline'] : ['sm:hidden', all ? '' : 'max-sm:hidden']
  return (
    <p className="pointer-events-none absolute bottom-[2px] left-[calc(var(--left)-6px)] max-w-[calc(100%-20px)] rounded bg-black/80 px-[6px] text-[10px] leading-[16px] text-white *:pointer-events-auto">
      <a href="https://www.openstreetmap.org/copyright" className={away}>map data © OpenStreetMap contributors (ODbL)</a>
      <button type="button" aria-expanded={walking ? undefined : all} onClick={walking ? onMore : () => setAll(!all)} className={`${link} ml-[2px] px-[6px] underline ${button}`}>credits</button>
      <span className={rest}> · made by <a href={githubUrl} target="_blank" rel="noopener" className={away}>sanjai balajee</a> · buildings, trees and ground traced from Esri World Imagery · weather <a href="https://open-meteo.com/" className={away}>open-meteo</a></span>
    </p>
  )
}

/** The rooms somebody could be in have come down, or won't. */
const roomsUp = ({ late }: World) => (['company', 'common'] as const).every(part => ['on', 'failed', 'broken'].includes(late.state(part)))

/** The flight down from the first view. */
const begin = (world: World, id: string) => {
  const place = placeOf(world, id)
  if (place) world.go(place)
}
const isTrue = (value: unknown): value is boolean => value === true
/** Metres walked, or milliseconds stood still, before a newcomer hears about anything else. */
const NEW = { metres: 10, wait: 20_000 }
const letWalk = (world: World) => {
  world.walker.enabled = true
  // With mouse look on, the pointer goes back to looking round; otherwise it is left alone.
  if (handling().grab) world.walker.grab()
}
const freeMouse = () => {
  if (document.pointerLockElement) document.exitPointerLock()
}

export function Campus({ endpoint, maps, plan }: { endpoint: string; /** Where the small copies of the map are; without them the plain files do. */ maps?: { campus: string; land: string }; plan: React.ReactNode }) {
  const { campus: campusFile, land: landFile } = maps ?? {}
  const [state, setState] = useState<'asking' | 'loading' | 'ready' | 'walking' | 'none' | 'lost'>('loading')
  /** The graphics card has let go of the page and may yet take it back. */
  const [dropped, setDropped] = useState(false)
  const [step, setStep] = useState(STEPS.map)
  /** Changing this throws the world away and builds another. */
  const [build, setBuild] = useState<{ quality: Quality | null; round: number }>({ quality: null, round: 0 })
  /** The last try took the whole page down. */
  const [fell, setFell] = useState(false)
  const [flat, setFlat] = useState(false)
  const [light, setLight] = useState(false)
  const [calm, setCalmOn] = useState(false)
  const [world, setWorld] = useState<World | null>(null)
  const [campus, setCampus] = useState<CampusMap | null>(null)
  const [friends, setFriends] = useState(false)
  const [panel, setPanel] = useState<string | null>(null)
  const [sky, setSky] = useState<Sky>({ when: 'live', rain: false })
  const [sound, setSoundOn] = useState(false)
  const [view, setView] = useState<View>('first')
  const [menu, setMenu] = useState<ShopMenu | null>(null)
  const [photo, setPhoto] = useState(false)
  const [flash, setFlash] = useState(0)
  const [wheel, setWheel] = useState(false)
  /** What you asked for while something else had hold of you, and what has. */
  const [tied, setTied] = useState<{ words: string; go: () => void; text?: string; note: string } | null>(null)
  const [running, setRunning] = useState(false)
  const [result, setResult] = useState<Result | null>(null)
  const [lines, setLines] = useState<Line[]>([])
  const [news, setNews] = useState('')
  /** Somebody's first minute: only the way to walk is explained, until they have done a little of it. */
  const [settled, setSettled] = useState(() => recall('settled', false, isTrue))
  const [ticker] = useState(createTicker)
  useEffect(() => {
    const stops = [watchHands(), watchDialogs(), watchSpareFingers()]
    return () => stops.forEach(stop => stop())
  }, [])
  /** Long enough on campus to be told what there is to do. */
  const [ready, setReady] = useState(settled)
  useEffect(() => {
    if (ready || state !== 'walking') return
    const timer = setTimeout(() => setReady(true), 4000)
    return () => clearTimeout(timer)
  }, [ready, state])
  /** Pressed before the campus was up: go straight in when it is. */
  const [eager, setEager] = useState(false)
  const you = useSyncExternalStore(onAvatar, () => describe(myAvatar()), () => '')

  const root = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const resume = useRef<Resume | null>(null)
  /** The room they are still to be taken back to, from its door. */
  const owed = useRef<Room | null>(null)
  /** What to do on landing: start a semester, find whoever sent the link, or ask whether to join whoever is here. */
  const wants = useRef<'class' | 'friend' | 'company' | null>(null)
  const goingTo = useRef('')
  /** Sent here by somebody, and not on the way back from a rebuild. */
  const byFriend = () => {
    const { code, by } = invitedTo()
    return !!code && !!by && !resume.current
  }
  /** Counts the places asked for, so that one still being fetched can tell it is no longer wanted. */
  const choice = useRef(0)
  const lineId = useRef(0)
  const beforeSelfie = useRef<View>('first')
  /** What a freshly built world needs to be told, and what frame handlers need to know. */
  const now = useRef({ sky, sound, view, calm: false, busy: false })
  const [legs] = useState(createLegs)
  useEffect(() => {
    now.current = { ...now.current, sky, sound, view, busy: !!panel || !!menu || photo }
    legs.hold(!!panel)
  })

  const say = useCallback((text: string, tone: Line['tone'] = 'plain') => {
    const id = ++lineId.current
    setLines(old => [...old.filter(line => line.text !== text).slice(-1), { id, text, tone }])
    setTimeout(() => setLines(old => old.filter(line => line.id !== id)), 2600 + text.length * 45)
  }, [])

  /** Stands you still in front of a question about dropping one thing for another. */
  const ask = useCallback((question: NonNullable<typeof tied>) => {
    freeMouse()
    setWheel(false)
    setTied(question)
    setPanel('tied')
  }, [])

  /** Starts the semester, if there is a time table yet. */
  const study = useCallback((world: World) => {
    // A game that is still on is left, and the card from the last one goes.
    if (gamesOf(world)?.holding) gamesOf(world)?.leave()
    void world.late.want('quests').then(up => {
      if (up) world.quests.begin()
      else say('the time table hasn\'t come down yet. blame the signal, and try again')
    })
  }, [say])
  /** Late for class. */
  const attendIn = useCallback((world: World) => {
    if (runOf(world)) return
    const tie = tieOf(world)
    if (tie) ask({ words: tie.words, go: () => study(world), text: 'leave it and attend', note: `semester ${nextSemester(world) + 1}` })
    else study(world)
  }, [ask, study])

  useEffect(() => root.current ? aloneOnPage(root.current) : undefined, [])
  // The rest of the site has no use for the whole screen.
  useEffect(() => () => void leaveFull(), [])

  useEffect(() => {
    const html = document.documentElement
    const { overflow, overscrollBehavior } = html.style
    const { backgroundColor } = document.body.style
    html.style.overflow = 'hidden'
    html.style.overscrollBehavior = 'none'
    // An iPhone shows a little of the page while its bars slide, and white would flash.
    document.body.style.backgroundColor = '#16202a'
    return () => {
      html.style.overflow = overflow
      html.style.overscrollBehavior = overscrollBehavior
      document.body.style.backgroundColor = backgroundColor
    }
  }, [])

  useEffect(() => {
    let gone = false
    let made: World | null = null
    let begun = false
    /** Calls the build off. It puts away what it had made by then. */
    const off = new AbortController()
    let newcomer = !recall('settled', false, isTrue)
    let kept: { text: string; tone?: Line['tone'] }[] = []
    let landed: { position: Point; at: number } | null = null
    let quiet: ReturnType<typeof setTimeout> | undefined
    const greet = createGreeting()
    const element = canvas.current
    const undo: (() => void)[] = []

    let last = { result: null as Result | null, running: false, menu: '' }
    const frames = watchFrames(() => {
      frames.stop()
      setState('lost')
    })
    let slow: (() => void) | undefined
    const onFrame = (frame: Frame) => {
      frames.beat()
      if (frame.mode === 'walk') slow?.()
      ticker.tell(frame)
      if (!made) return
      const { position, mode } = frame
      const { walker } = made
      if (mode === 'walk') {
        legs.check(walker)
        // The wheel and two fingers change the view from inside the world.
        if (walker.view !== now.current.view) setView(now.current.view = walker.view)
        landed ??= { position, at: performance.now() }
        const [walked, stood] = [Math.hypot(position[0] - landed.position[0], position[1] - landed.position[1]), performance.now() - landed.at]
        if (newcomer && (walked > NEW.metres || stood > NEW.wait || runOf(made))) {
          newcomer = false
          remember('settled', true)
          setSettled(true)
          kept.slice(-2).forEach(({ text, tone }) => say(text, tone))
          kept = []
        }
        if (wants.current === 'class') {
          wants.current = null
          attendIn(made)
        }
        // They can take a moment to turn up. Once you have set off on your own, you are left to it.
        if (wants.current === 'friend') {
          if (walked > 3 || stood > 20_000 || (roomsUp(made) && joinFriend(made, invitedTo()))) wants.current = null
        }
        if (wants.current === 'company') {
          const answer = greet(made, { walked, busy: now.current.busy }, performance.now())
          if (answer !== 'wait') wants.current = null
          if (answer === 'ask') {
            walker.stop()
            freeMouse()
            setWheel(false)
            setPanel('here')
          }
        }
      }
      const [run, done] = [!!runOf(made), resultOf(made)]
      if (run !== last.running || done !== last.result) {
        last = { ...last, result: done, running: run }
        setRunning(run)
        setResult(done)
      }
      const offered = menuOf(made)
      const key = offered ? offered.title + offered.items.map(({ id, text, note }) => id + text + note) : ''
      if (key !== last.menu) {
        last.menu = key
        setMenu(offered)
        // The shop shuts if you walk off, so the legs stay on; only the cursor is needed.
        if (offered) freeMouse()
        // Gone from the world's side: give the legs back.
        if (!offered && mode === 'walk') walker.enabled = true
      }
    }

    /** Nothing here is worth finishing once they have left, and the next campus waits for this one to stop. */
    const pause = <T,>(coming: Promise<T>) => unlessCalledOff(off.signal, coming)
    const load = async () => {
      await pause(painted())
      if (!('WebGL2RenderingContext' in window)) return setState('none')
      const wrecked = attempt.fell()
      if (build.round === 0 && (wrecked || savesData())) {
        attempt.end()
        // Nobody should be asked about something that can't work here.
        if (probeGraphics() === null) return setState('none')
        if (wrecked) tooMuch(wrecked)
        setFell(!!wrecked)
        return setState('asking')
      }
      const quality = build.quality ?? savedQuality()
      const tier = pickTier(quality, probeGraphics)
      if (!tier) return setState('none')
      const { code, by } = invitedTo()
      setFriends(byFriend())
      setStep(STEPS.map)
      const parts = import('@/lib/ssn-world')
      parts.catch(() => {})
      const land = fetchLand(landFile)
      const map = attachLand(await pause(fetchCampus(campusFile)), await pause(land))
      setCampus(map)
      setStep(STEPS.parts)
      const { loadWorld } = await pause(parts)
      if (!element) return
      attempt.begin(tier)
      const back = resume.current
      begun = true
      const fresh = await loadWorld(element, map, {
        tier,
        still: matchMedia('(prefers-reduced-motion: reduce)').matches,
        live: liveAddress(endpoint, back?.campus || code),
        onFrame,
        signal: off.signal,
        onContext(lost) {
          if (gone) return
          setDropped(lost)
          if (!made) {
            if (!lost) return
            off.abort()
            return setState('lost')
          }
          // It draws nothing meanwhile, which isn't the same as having stopped.
          if (lost) frames.pause()
          else frames.start()
        },
      }, (done, doing) => {
        if (!gone) setStep({ done: 0.2 + done * 0.8, text: doing })
      })
      attempt.end()
      if (gone) return retire(fresh)
      made = fresh
      const { bus, stage } = made
      undo.push(
        fresh.late.when('sports', () => fresh.sports.onScore((board, value) => fresh.live.submit(board, value))),
        // It may have come down after the sound was asked for.
        fresh.late.when('audio', () => void setSound(fresh, now.current.sound)),
        bus.on('say', line => {
          if (!newcomer) say(line.text, line.tone)
          // Good news keeps. A smell on the air doesn't.
          else if (line.tone && line.tone !== 'plain') kept.push(line)
        }),
        bus.on('news', ({ text }) => {
          if (newcomer) return
          setNews(text)
          clearTimeout(quiet)
          quiet = setTimeout(() => setNews(''), 6500)
        }),
      )
      const motion = matchMedia('(prefers-reduced-motion: reduce)')
      const onMotion = () => fresh.setStill(motion.matches)
      motion.addEventListener('change', onMotion)
      undo.push(() => motion.removeEventListener('change', onMotion))
      applySky(made, now.current.sky, true)
      void setSound(made, now.current.sound)
      made.setView(now.current.view)
      now.current.calm = savedCalm()
      setCalm(made, now.current.calm)
      setCalmOn(now.current.calm)
      setLight(tier === 'low')
      slow = judgePace(() => {
        if (tier === 'low') return
        if (quality === 'auto') tooMuch(tier)
        say('this is running slow. there is a light setting in the menu, under settings')
      })
      if (back) {
        // Stand where we were, without the flight in.
        stage.place(back.at, back.look)
        made.shoot(null, null)
        resume.current = null
        const { room } = back
        owed.current = room
        // Unless they have walked off, or gone somewhere else, by the time it is ready.
        if (room) void fresh.late.want(ROOM_PARTS[room.id]).then(up => {
          if (gone) return
          owed.current = null
          const { x, z } = stage.player.position
          if (!up || fresh.interior.inside || Math.hypot(x - back.at[0], z - back.at[1]) > 3) return
          fresh.interior.enter(room.id, false, room.at && room.look && { at: room.at, look: room.look, seat: room.seat })
        })
      }
      const dress = () => {
        socialOf(fresh)?.setAvatar(myAvatar())
        dressWalker(fresh, myAvatar())
      }
      dress()
      undo.push(onAvatar(dress), fresh.late.when('people', dress), fresh.late.when('live', dress))
      if (goingTo.current) begin(made, goingTo.current)
      frames.start()
      made.start()
      setWorld(made)
      void fetchLater(off.signal)
      // Your friend may be sitting in a room, and that part would otherwise come late.
      if (code && by && !back) void fresh.late.want('common')
      setState(back || goingTo.current ? 'walking' : 'ready')
      goingTo.current = ''
      setEager(false)
    }

    // Leaving halfway is not the same as being thrown out.
    window.addEventListener('pagehide', attempt.end)
    undo.push(() => window.removeEventListener('pagehide', attempt.end))
    building = building.then(load).catch(error => {
      if (begun || !gone) attempt.end()
      if (gone) return element && begun ? loseContext(element) : undefined
      console.error(error)
      // The canvas only says no if it never had anything to draw with.
      setState(begun && !element?.getContext('webgl2') ? 'none' : 'lost')
    })
    return () => {
      gone = true
      off.abort()
      clearTimeout(quiet)
      frames.stop()
      undo.forEach(off => off())
      if (made) retire(made)
      setWorld(null)
    }
  }, [attendIn, build, campusFile, endpoint, landFile, legs, say, ticker])

  const rebuild = (quality: Quality | null) => {
    if (world && state !== 'ready' && world.walker.position.lengthSq() > 0) {
      const room = world.interior.stepOut() ?? owed.current
      resume.current = { ...standOf(world.walker), campus: companyOf(world).campus, room }
    }
    setPanel(null)
    setState('loading')
    setDropped(false)
    setBuild(old => ({ quality, round: old.round + 1 }))
  }

  /** Gets the browser out of the way. Has to be called from a tap. */
  const fill = async () => {
    if (!(await goFull())) say('your browser won\'t give up its bars')
  }
  const go = (id: string) => {
    if (fullOnEntry()) void goFull()
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    setPanel(null)
    if (!world) {
      goingTo.current = id
      return setEager(true)
    }
    legs.leave(() => begin(world, id))
    setState('walking')
  }
  /** From wherever you are to somewhere else, now or on foot. Anything that would mind asks first. */
  const goThere = (to: Target, { walk = false, sure = false } = {}) => {
    if (!world) return
    const tie = !walk && tieOf(world)
    if (tie && !sure) return ask({ words: tie.words, go: () => goThere(to, { sure: true }), note: to.label })
    const chosen = ++choice.current
    const part = partOf(to)
    if (part && world.late.state(part) !== 'on') {
      const coming = world.late.want(part)
      // On foot it has the whole way there to turn up, and a place has its outside to look at.
      if (!walk && to.kind !== 'place') {
        const room = to.kind === 'room'
        say(room ? 'one moment. looking for the key' : `one moment. they are still putting up the ${to.label}`)
        void coming.then(up => {
          if (chosen !== choice.current) return
          if (up) goThere(to, { sure: true })
          else say(`${room ? 'that room' : `the ${to.label}`} hasn't come down yet. blame the signal, and try again`)
        })
        return closePanel()
      }
    }
    if (tie) tie.cut()
    setPanel(null)
    legs.leave(() => {
      letWalk(world)
      if (walk) return void walkTo(world, to)
      const why = arrive(world, to)
      if (why) say(why)
    })
    setView(world.stage.player.view)
  }
  const enter = (id: StartId) => {
    saveStart(id)
    // Somebody quick is on their way in before we have looked at the link.
    wants.current = (friends || (!world && byFriend())) && id === 'tower' ? 'friend' : 'company'
    if (!sound && savedSound()) {
      setSoundOn(true)
      if (world) void setSound(world, true)
    }
    go(id)
  }
  const late = () => {
    wants.current = 'class'
    go('tower')
  }
  const attend = () => {
    if (world) attendIn(world)
  }
  /** A tab of the menu, or one of the panels on the dock. There is only ever one. */
  const open = (id: string) => {
    if (!isTab(id) && id !== 'goto' && !isPanel(id)) return
    world?.walker.stop()
    freeMouse()
    setWheel(false)
    setPhoto(false)
    setPanel(id)
  }
  const change = () => {
    if (world && PANELS.some(({ id }) => id === 'avatar')) open('avatar')
    else wearAvatar(randomAvatar())
  }
  const closePanel = () => {
    setPanel(null)
    if (world && state === 'walking') legs.leave(() => letWalk(world))
  }
  const toggleSound = async () => {
    if (!world) return
    setSoundOn(!sound)
    saveSound(!sound)
    if (await setSound(world, !sound)) return
    setSoundOn(false)
    say('your browser won\'t play sound here')
  }
  /** To this view, or on to the next. From a selfie that is however it was before. */
  const look = (next?: View) => {
    if (!world) return
    if (next === 'selfie' && view !== 'selfie') beforeSelfie.current = view
    if (next) world.setView(next)
    else if (view === 'selfie') world.setView(beforeSelfie.current)
    else world.toggleView()
    setView(world.stage.player.view)
  }
  /** Turns the camera on yourself, and back to how it was. */
  const selfie = () => look(view === 'selfie' ? undefined : 'selfie')
  const buy = (id: string) => {
    if (world) chooseFrom(world, id)
  }
  const leaveShop = () => {
    setMenu(null)
    if (!world) return
    closeMenu(world)
    letWalk(world)
  }
  const changeSky = (next: Sky) => {
    setSky(next)
    if (world) applySky(world, next)
  }
  const emote = (index: number) => {
    setWheel(false)
    if (!world) return
    if (world.walker.riding) return say('both hands on the handlebars')
    world.emote(index)
    // Through your own eyes there is nothing to see, and a button that seems to do nothing is pressed again.
    if (view === 'first') say(`${EMOTES[index]}. everyone sees it but you. try tpp`)
  }
  const share = async () => {
    const url = new URL('/ssn', location.origin)
    const code = world ? socialOf(world)?.party().code || companyOf(world).campus : ''
    if (code) url.searchParams.set('with', code)
    // So that whoever opens it is put beside you, and not beside somebody else.
    if (code && world && companyOf(world).status === 'on') url.searchParams.set('by', String(world.live.me.name + 1))
    if (!(await copy(url.href))) say(url.href)
    else say(code ? 'link copied. it leads to this very campus' : 'link copied')
  }
  const startPhoto = () => {
    setWheel(false)
    setPanel(null)
    if (world) legs.leave(() => letWalk(world))
    setPhoto(true)
  }
  const takePhoto = async () => {
    if (!world) return
    setFlash(count => count + 1)
    say((await savePhoto(world).catch(() => false)) ? 'photo saved' : 'the photo didn\'t come out')
  }

  const onKey = (event: KeyboardEvent) => {
    if (!world || state !== 'walking' || panel || menu || event.repeat || event.metaKey || event.ctrlKey || event.altKey) return
    if (event.target instanceof HTMLElement && event.target.closest('input, textarea, select, [contenteditable]')) return
    const id = meaningNow(event)
    // Enter on a button presses the button.
    if (!id || (id === 'chat' && event.target instanceof HTMLElement && event.target.closest('button, a'))) return
    const { walker, quests } = world
    const actions: Partial<Record<KeyId, () => void>> = {
      act: () => act(world), stop: () => stop(world), view: () => look(), selfie, photo: startPhoto, 'save-photo': takePhoto, 'end-photo': () => setPhoto(false),
      goto: () => open('goto'), map: () => open('map'), help: () => open('help'), chat: openChat, sound: toggleSound, talk: () => window.dispatchEvent(new Event(TALK_EVENT)), link: share, emotes: () => setWheel(!wheel),
      punch: () => world.blows.hit('punch'), kick: () => world.blows.hit('kick'),
      semester: attend, drop: () => (running ? quests.drop() : quests.dismiss()), onwards: () => walker.onwards(), 'mouse-look': () => walker.mouseLook(),
      menu() {
        if (wheel) setWheel(false)
        // Opened a moment later, or this same press would close it again.
        else setTimeout(() => open('menu'))
      },
    }
    const run = id.startsWith('emote-') ? () => emote(Number(id.slice(6)) - 1) : actions[id] ?? (PANELS.some(entry => entry.id === id) ? () => open(id) : null)
    if (!run) return
    // Or the letter would be typed into whatever opens.
    event.preventDefault()
    run()
  }
  // In the same breath as the screen, or a slow device loses a key pressed right after closing the menu.
  useLayoutEffect(() => {
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const onOpen = (event: Event) => {
    if (world && event instanceof CustomEvent && typeof event.detail === 'string' && !menu) open(event.detail)
  }
  useLayoutEffect(() => {
    window.addEventListener(OPEN_EVENT, onOpen)
    return () => window.removeEventListener(OPEN_EVENT, onOpen)
  })

  const walking = state === 'walking' && !!world && !!campus
  const hud = walking && !photo
  const showing = state === 'ready' || state === 'walking'
  const [social, games] = [usePart(world, 'company'), usePart(world, 'games')]
  useEffect(() => {
    if (!world || !games) return
    gamesOf(world)?.askFirst(go => ask({ words: 'a semester is on. playing now is a bunk', go, text: 'drop it and play', note: '' }))
    return () => gamesOf(world)?.askFirst(null)
  }, [ask, games, world])
  useFrame(ticker, () => hideCovered(), 100)
  useLayoutEffect(() => hideCovered(), [panel, menu, walking])

  return (
    <div ref={root} data-campus style={EDGES} data-light={light || undefined} className="fixed inset-0 z-40 select-none overflow-clip bg-gradient-to-b from-[#1b2b3a] via-[#2b3a44] to-[#16202a] text-white [-webkit-touch-callout:none] [color-scheme:dark]">
      <div className={`absolute inset-0 grid place-items-center overflow-hidden transition-opacity duration-1000 motion-reduce:transition-none ${showing ? 'opacity-0' : ''}`}>
        <div className="h-[62%] w-[150%] max-w-[1700px] -translate-y-[16%] text-[#d6e4ea] [transform-style:flat] sm:w-[94%] sm:[transform:translateY(-14%)_perspective(1400px)_rotateX(48deg)] opacity-60">{plan}</div>
      </div>
      <canvas key={build.round} ref={canvas} role="img" aria-label="a 3d view of the ssn campus"
        className={`absolute inset-0 block h-full w-full touch-none transition-opacity duration-1000 motion-reduce:transition-none ${showing ? 'opacity-100' : 'opacity-0'} ${walking ? 'cursor-move' : ''}`} />

      {hud && <Labels world={world} ticker={ticker} />}
      {hud && social && <Arriving of={LATER.social} world={world} ticker={ticker} />}

      <div {...CORNER} className={`${ROOMY} pointer-events-none absolute left-[var(--left)] right-[calc(var(--right)+124px)] top-[var(--top)] flex flex-col items-start gap-2 md:right-[calc(var(--right)+184px)] ${photo ? 'hidden' : ''} ${walking ? '' : 'z-10'}`}>
        <div data-thin className={`pointer-events-auto flex max-w-full items-center rounded-lg lg:max-w-[calc(50vw-var(--spacing)*44-44px)] [@media(max-height:480px)]:max-w-[208px]! ${glass}`}>
          <Link href="/" prefetch={false} aria-label="leave campus, back to sanjai's site" className={`grid h-11 min-w-11 touch-manipulation grid-flow-col place-items-center gap-2 rounded-lg px-3 text-xs hover:bg-white/10 ${focus}`}>
            <ArrowLeft size={16} aria-hidden="true" />{!walking && 'sanjai'}
          </Link>
          {hud && <div className="min-w-0 border-l border-white/15 px-3 py-1 max-[380px]:px-2 [@media(max-height:480px)]:px-2"><Status world={world} ticker={ticker} /></div>}
        </div>
        {hud && (
          <div data-run={running || undefined} className="flex w-full empty:hidden lg:fixed lg:left-1/2 lg:top-[var(--top)] lg:w-88 lg:-translate-x-1/2 lg:justify-center [@media(max-height:480px)]:fixed [@media(max-height:480px)]:left-[calc(var(--left)+216px)] [@media(max-height:480px)]:right-[calc(var(--right)+172px)] [@media(max-height:480px)]:top-[var(--top)] [@media(max-height:480px)]:mx-auto [@media(max-height:480px)]:w-auto [@media(max-height:480px)]:max-w-72 [@media(max-height:480px)]:translate-x-0">
            {running || <Arriving of={LATER.score} world={world} ticker={ticker} />}
            {running && <Arriving of={LATER.run} world={world} ticker={ticker} onDrop={() => world.quests.drop()} />}
          </div>
        )}
        {hud && <Arriving of={LATER.order} world={world} ticker={ticker} />}
        {hud && <Way world={world} ticker={ticker} />}
        {hud && games && <Arriving of={LATER.games} world={world} ticker={ticker} />}
        {walking && social && <Arriving of={LATER.voice} world={world} ticker={ticker} />}
        {hud && (
          <div className="flex max-w-full items-start gap-2 empty:hidden [@media(max-height:480px)]:max-w-[208px]">
            {ready && !running && !result && (
              <button type="button" onClick={event => {
                letGo(event)
                attend()
              }} data-thin data-semester aria-keyshortcuts="T" className={`[[data-playing]~*_&]:hidden pointer-events-auto flex min-h-11 min-w-0 touch-manipulation items-center gap-2 rounded-lg px-3 text-xs hover:bg-black/85 pointer-fine:min-h-9 ${glass} ${focus}`}>
                <CapInline id="semester" />
                <span className="text-left">attend semester {nextSemester(world) + 1}{settled && !recall('best', 0, isNumber) && <span className="block text-[min(0.6875rem,14px)] text-white/70">five classes, one clock</span>}</span>
              </button>
            )}
            <FullButton onPress={() => void fill()} />
          </div>
        )}
        {hud && result && !running && (
          <Arriving of={LATER.result} result={result} best={result.score !== null && result.score <= recall('best', Infinity, isNumber)} onNext={attend} onClose={() => world.quests.dismiss()} />
        )}
        {hud && <p role="status" className={`max-w-72 rounded-md [@media(max-height:480px)]:max-w-[208px] bg-[#0f1418]/60 px-2.5 py-1 text-xs text-white/90 transition-opacity duration-500 ${news ? 'opacity-100' : 'opacity-0'}`}>{news}</p>}
      </div>

      {/* After the way back in the page as well, so that Tab goes from top to bottom. */}
      {!walking && (
        <Intro state={state === 'walking' ? 'loading' : state} fell={fell} step={step} friends={friends} eager={eager} you={you} onChange={change}
          onWalk={enter} onLate={late} onRetry={() => rebuild(fell && state === 'asking' ? 'low' : build.quality)} onFlat={() => setFlat(true)} />
      )}
      {flat && <Opening of={LATER.flat} file={campusFile} onClose={() => setFlat(false)} />}

      {hud && (
        <>
          <div {...CORNER} className={`${ROOMY} pointer-events-none absolute right-[var(--right)] top-[var(--top)] flex flex-col items-end gap-3 in-data-[hands=touch]:gap-[8px]`}>
            <Arriving of={LATER.mini} fallback={<div className="size-[min(7rem,112px)] rounded-xl border border-white/25 bg-[#0f1418]/60 md:size-[160px] [@media(max-height:480px)]:size-[112px] [@media(max-height:316px)]:size-[88px]! [@media(max-height:270px)]:hidden" />} world={world} campus={campus} ticker={ticker} onOpen={() => open('map')} />
            <div className="flex max-w-[112px] flex-wrap justify-end gap-[8px]">
              <GoToButton onPress={() => open('goto')} />
              <IconButton icon={Menu} label="menu" words className="hidden in-data-[hands=touch]:grid in-data-[hands=touch]:w-[52px]" onPress={() => open('menu')} />
            </div>
            <div data-thin data-dock><Dock world={world} opened={panel} onOpen={open} /></div>
          </div>

          {/* An open panel leaves the left of a wide screen, or the top of a narrow one. */}
          <div role="status" data-remarks className={`${ROOMY} pointer-events-none absolute inset-x-0 bottom-[calc(var(--bottom)+max(128px,var(--spacing)*24+26px))] flex flex-col items-center gap-1.5 px-4 text-center text-sm in-data-[hands=touch]:bottom-[calc(var(--bottom)+190px+min(1rem,26px))] in-data-[hands=touch]:[@media(max-height:700px)_and_(min-height:481px)_and_(max-width:480px)]:pr-[136px] [@media(max-height:480px)]:inset-x-[180px] in-data-[hands=touch]:[@media(max-height:480px)]:bottom-[calc(var(--bottom)+96px)] ${panel ? besides(panel) : ''}`}>
            {lines.map(line => <p key={line.id} className={`max-w-[min(34rem,544px)] select-text rounded-lg bg-[#0f1418]/90 [@media(max-height:480px)_and_(max-width:720px)]:text-[min(0.875rem,14px)] px-3.5 py-1.5 leading-snug ${TONES[line.tone]}`}>{line.text}</p>)}
          </div>

          <Arriving of={LATER.keys} world={world} ticker={ticker} quiet={!!panel || !!menu || running || lines.length > 0} />
          <Arriving of={LATER.mouse} />

          <div data-row className={`${ROOMY} pointer-events-none absolute bottom-[var(--bottom)] right-[var(--right)] flex items-end gap-2`}><ForKeys>
            <div className="flex gap-2">
              <ViewButton view={view} onPress={() => look()} />
              <IconButton icon={Camera} label="photo" words cap="photo" onPress={startPhoto} />
              <IconButton icon={MessageCircle} label="chat" words cap="chat" onPress={openChat} />
              <IconButton icon={Menu} label="menu" words cap="menu" onPress={() => open('menu')} />
            </div>
            <Emotes open={wheel} onOpen={setWheel} onPick={emote} className="relative h-10 rounded-lg" />
          </ForKeys>
          </div>
        </>
      )}

      {walking && <Controls world={world} ticker={ticker} view={view} photo={photo} busy={!!panel || !!menu} emoting={wheel} onEmoting={setWheel} onEmote={emote} onView={() => look()} />}

      {photo && walking && (
        <div className={`${ROOMY} pointer-events-none absolute inset-x-0 bottom-[calc(var(--bottom)+20px)] flex justify-center gap-2 text-sm`}>
          <button type="button" onClick={event => {
            letGo(event)
            void takePhoto()
          }} className={`pointer-events-auto flex min-h-11 touch-manipulation items-center gap-2 rounded-lg px-4 ${glass} ${focus}`}><Camera size={17} aria-hidden="true" />save<CapInline id="save-photo" /></button>
          <ViewButton view={view} inline onPress={() => look()} />
          <button type="button" onClick={() => setPhoto(false)} className={`pointer-events-auto flex min-h-11 touch-manipulation items-center gap-2 rounded-lg px-4 ${glass} ${focus}`}>done<CapInline id="end-photo" /></button>
        </div>
      )}
      {flash > 0 && <div key={flash} aria-hidden="true" className="pointer-events-none absolute inset-0 animate-[ssn-flash_.5s_ease-out_forwards] bg-white opacity-0 motion-reduce:hidden" />}
      <style>{`@keyframes ssn-flash{from{opacity:.55}to{opacity:0}}${COVERED}`}</style>

      {dropped && showing && (
        <div role="alert" className="absolute inset-0 grid place-items-center bg-[#16202a]/85 p-6 text-sm">
          <div className="max-w-sm text-center leading-relaxed">
            <p>your graphics card has let go of the campus. it usually comes back on its own.</p>
            <button type="button" onClick={() => rebuild(build.quality)} className={`mt-4 min-h-12 touch-manipulation rounded-lg bg-[#ffcf4a] px-5 font-semibold text-neutral-950 hover:bg-[#ffdd80] ${focus}`}>rebuild it now</button>
          </div>
        </div>
      )}

      {menu && walking && !panel && (
        <Choices menu={menu} aside={coinsOf(world) === null ? undefined : `${coinsOf(world)} coins`} onChoose={buy} onClose={leaveShop} />
      )}

      {panel === 'goto' && world && <Opening of={LATER.goto} world={world} onGo={goThere} onWalk={to => goThere(to, { walk: true })} onClose={closePanel} />}
      {panel === 'here' && world && <Opening of={LATER.here} world={world} ticker={ticker} onGo={goThere} onClose={closePanel} />}
      {panel === 'tied' && tied && (
        <Choices menu={{ title: tied.words, items: [{ id: 'go', text: tied.text ?? 'drop it and go', note: tied.note }, { id: 'stay', text: 'stay', note: '' }] }}
          onChoose={id => {
            closePanel()
            if (id === 'go') tied.go()
          }} onClose={closePanel} />
      )}

      {panel && isPanel(panel) && world && <Opening of={LATER.sheet} key={panel} id={panel} world={world} social={socialOf(world)} open={open} onClose={closePanel} />}

      {panel && isTab(panel) && world && campus && (
        <Opening of={LATER.panel} tab={panel} world={world} campus={campus} ticker={ticker} sky={sky} quality={build.quality ?? savedQuality()} sound={sound} view={view}
          onTab={setPanel} onClose={closePanel} onGo={goThere} onWalk={to => goThere(to, { walk: true })} onSky={changeSky}
          onQuality={quality => {
            saveQuality(quality)
            rebuild(quality)
          }}
          calm={canPace(world) ? calm : null}
          onCalm={next => {
            saveCalm(next)
            setCalmOn(next)
            setCalm(world, next)
          }}
          onSound={toggleSound} onView={look} onSelfie={selfie} onPhoto={startPhoto}
          onToday={() => {
            wantCalendar()
            open('games')
          }}
          onShare={() => {
            closePanel()
            void share()
          }}
          onOverview={() => {
            setPanel(null)
            world.overview()
            setState('ready')
          }} />
      )}

      <Credits walking={walking} onMore={() => open('help')} />
      {/* Last, so that it stays above any panel when those are put back on top. */}
      {walking && <SwipeUp world={world} />}
      {walking && <TurnIt world={world} />}
    </div>
  )
}
