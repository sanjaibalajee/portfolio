import type { World } from '@/lib/ssn-world'
import { circleOf } from './social-read'

/** Two people, one a little behind the other. */
export function PeopleIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="9" cy="8.25" r="3.25" />
      <path d="M2.75 19.5c.3-3.7 2.8-5.75 6.25-5.75s5.95 2.05 6.25 5.75" />
      <path d="M15.5 5.3a3.25 3.25 0 0 1 0 5.9M17.75 14.3c2.1.8 3.35 2.6 3.5 5.2" />
    </svg>
  )
}

/** The number on the dock button: lines you haven't seen. */
export function watchLines(world: World, tell: (count: number) => void) {
  const company = circleOf(world)
  if (!company) return () => {}
  let shown = -1
  const look = () => {
    if (company.unread === shown) return
    shown = company.unread
    tell(shown)
  }
  look()
  const timer = window.setInterval(look, 600)
  return () => window.clearInterval(timer)
}
