import type { ComponentType } from 'react'
import type { Tab } from './tabs'

export type Page = Exclude<Tab, 'menu'>
type Words = { name: string; /** One line: what is in it, or what pressing it does. */ note: string }

/** The pages of the menu in the order the front page lists them: what each is called and what is in it. */
export const PAGES: readonly (Words & { id: Page })[] = [
  { id: 'map', name: 'map', note: 'the whole campus. pick a place, then go or walk there' },
  { id: 'sky', name: 'time and weather', note: 'make it morning, night or rain. only you see the change' },
  { id: 'finds', name: 'things to find', note: 'filter coffees and a stamp card, hidden round campus' },
  { id: 'board', name: 'leaderboard', note: 'the best attendance and match scores, and yours' },
  { id: 'options', name: 'settings', note: 'sound, controls and picture quality' },
  { id: 'help', name: 'help', note: 'what every button does, and how to move' },
]
export const pageOf = (id: Page) => PAGES.find(page => page.id === id)!

/** What the front page can do at once, without opening anything. */
export const ACTIONS = {
  today: { name: 'what\'s on', note: 'the college calendar, a small task for today, and what you kept' },
  confess: { name: 'confessions', note: 'the board by the clock tower. read a few, or add yours' },
  birthday: { name: 'celebrate a birthday', note: 'cake, candles and confetti at vama sundari park clock tower' },
  request: { name: 'request a feature', note: 'ask for something new on campus, or upvote an idea' },
  sound: { name: 'sound', note: 'birds, traffic, rain and footsteps. nothing to download' },
  selfie: { name: 'selfie', note: 'turns the camera to face you. press view to turn it back' },
  photo: { name: 'take a photo', note: 'hides the buttons so you can frame it, then saves a picture' },
  share: { name: 'copy a link', note: 'send it to a friend. they land on this campus, beside you' },
  overview: { name: 'back to the start', note: 'a look from above, then walk in again wherever you like' },
  build: { name: 'help build it', note: 'something missing or wrong? come and fix it on github' },
} satisfies Record<string, Words>

/**
 * Every button on the walking screen: what it is called and, in one line, what it does. `on` says which hands see it.
 * The four panels on the dock say the same about themselves in panels.ts, and the help page puts them under `with other people`.
 */
export type Button = Words & { id: string; on?: 'touch' | 'keys'; /** Its picture, for the ones that have their own. */ icon?: ComponentType<{ size?: number }> }
export const SCREEN: readonly { title: string; buttons: readonly Button[] }[] = [
  {
    title: 'moving',
    buttons: [
      { id: 'stick', on: 'touch', name: 'the ring, bottom corner', note: 'push it to walk, all the way out to run' },
      { id: 'look', on: 'touch', name: 'anywhere else', note: 'drag to look round. pinch to bring the camera closer' },
      { id: 'walk', on: 'keys', name: 'walk', note: 'shift runs, space jumps. drag the mouse to look round' },
      { id: 'act', name: 'the yellow button', note: 'does whatever is on offer nearby: sit, buy, ride, play. it says which' },
      { id: 'jump', on: 'touch', name: 'jump', note: 'on a cycle it rings the bell' },
      { id: 'emotes', name: 'emote', note: 'wave, dance, facepalm. everyone nearby sees it' },
      { id: 'view', name: 'fpp or tpp', note: 'the view: through your eyes, or from behind. press to swap' },
      { id: 'photo', on: 'keys', name: 'photo', note: 'hides the buttons so you can frame it, then saves a picture' },
    ],
  },
  {
    title: 'getting about',
    buttons: [
      { id: 'map', name: 'the little map', note: 'you are the arrow. press it for the whole campus' },
      { id: 'goto', name: 'go to', note: 'pick any place or person and be there at once' },
      { id: 'menu', name: 'menu', note: 'weather, settings, photos and this page' },
      { id: 'full', on: 'touch', name: 'full screen', note: 'puts the browser\'s bars away. it is gone once they are' },
      { id: 'leave', name: 'the arrow, top corner', note: 'leaves the campus for the rest of the site' },
    ],
  },
  {
    title: 'with other people',
    buttons: [
      { id: 'chat', on: 'keys', name: 'chat', note: 'say something to the people near you' },
    ],
  },
  {
    title: 'the game',
    buttons: [
      { id: 'semester', name: 'attend semester', note: 'five classes, one clock. reach each room in time and keep above 75%' },
      { id: 'status', name: 'the line at the top', note: 'the time and weather in chennai, your coins, and who else is here' },
    ],
  },
]
