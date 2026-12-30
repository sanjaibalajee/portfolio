import { Cake } from 'lucide-react'
import type { PanelEntry } from './panels'

/** Kept off the dock and out of the first download: the frame, which comes later, knows it by this. */
export const BIRTHDAY: PanelEntry = {
  id: 'birthday',
  label: 'birthday',
  note: 'cake, candles and confetti at vama sundari park clock tower',
  icon: Cake,
  load: () => import('./birthday'),
  needs: 'birthday',
}
