import { Lightbulb } from 'lucide-react'
import type { PanelEntry } from './panels'

/** Kept off the dock and out of the first download: the frame, which comes later, knows it by this. */
export const REQUESTS: PanelEntry = {
  id: 'requests',
  label: 'feature requests',
  note: 'ask for something new on campus, or upvote an idea',
  icon: Lightbulb,
  load: () => import('./requests'),
}
