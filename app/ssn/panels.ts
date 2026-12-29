import type { ComponentType } from 'react'
import type { World } from '@/lib/ssn-world'
import type { Part } from '@/lib/ssn-world/late'
import type { Social } from '@/lib/ssn-live/social'
import { OutfitIcon } from './avatar-badge'
import { PeopleIcon, watchLines } from './social-badge'
import { JukeboxIcon, watchSongs } from './music-badge'
import { GamesIcon, watchGames } from './games-badge'

/** What every panel is given. The shell draws the frame, title and close button; the panel is only what goes inside. */
export type SheetProps = {
  world: World
  /** Null until the live client offers it. */
  social: Social | null
  close: () => void
  /** Swaps this panel for another, by id. */
  open: (id: string) => void
}

export type PanelEntry = {
  id: string
  /** The title, and what the dock button is called. */
  label: string
  /** One line saying what is in it, for the title bar, the button's hint and the help page. */
  note: string
  /** An svg in `currentColor` that fills the size it is given. */
  icon: ComponentType<{ size?: number }>
  /** Free letters: b c g i j k l o q r u y z. */
  key?: string
  load: () => Promise<{ default: ComponentType<SheetProps> }>
  /** The part of the world it is about. It is fetched after the campus: the badge waits for it, and opening the panel asks for it. */
  needs?: Part
  /** The little number on the dock button. Keep it light; call `tell` when it changes. Returns how to stop. */
  badge?: (world: World, tell: (count: number) => void) => () => void
}

/** The dock, in order: outfit, people, music, games. Add your own line once its files exist, and leave the others alone. */
export const PANELS: PanelEntry[] = [
  { id: 'avatar', label: 'outfit', note: 'what you look like, and the name over your head', key: 'o', icon: OutfitIcon, load: () => import('./avatar') },
  { id: 'people', label: 'people', note: 'who is here, chat, and bringing friends', key: 'c', icon: PeopleIcon, load: () => import('./social'), needs: 'company', badge: watchLines },
  { id: 'music', label: 'music', note: 'one song for the whole campus. queue the next', key: 'j', icon: JukeboxIcon, load: () => import('./music'), needs: 'music', badge: watchSongs },
  { id: 'games', label: 'games', note: 'seven quick games, and what is on today', key: 'g', icon: GamesIcon, load: () => import('./games'), needs: 'games', badge: watchGames },
]

/** Anything `open` can show in the frame. The confession board and feature requests have no button on the dock: they are opened from the menu. */
export const isPanel = (id: string) => id === 'confess' || id === 'requests' || PANELS.some(panel => panel.id === id)

/** Opens a panel from anywhere, the world included: `window.dispatchEvent(new CustomEvent('ssn-open', { detail: 'music' }))`. */
export const OPEN_EVENT = 'ssn-open'
