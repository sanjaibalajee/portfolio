import { StickyNote } from 'lucide-react'
import type { PanelEntry } from './panels'

/** Kept off the dock and out of the first download: the frame, which comes later, knows it by this. */
export const CONFESSIONS: PanelEntry = {
  id: 'confess', label: 'confessions', note: 'the board by the clock tower. nobody signs', icon: StickyNote, load: () => import('./confessions'), needs: 'confess',
}
