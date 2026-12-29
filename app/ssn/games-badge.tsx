import type { World } from '@/lib/ssn-world'
import type { Games } from '@/lib/ssn-world/games'

/** The games, or null while they are still waking up or if they never do. */
export const gamesOf = (world: World): Games | null => {
  const { games } = world as unknown as { games?: Games }
  return typeof games?.feet?.score === 'number' ? games : null
}

/** A die, showing three. */
export function GamesIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="4.25" y="4.25" width="15.5" height="15.5" rx="3.5" transform="rotate(-9 12 12)" />
      <path strokeWidth="2.6" d="M8 8.6h.01M12 12h.01M16 15.4h.01" />
    </svg>
  )
}

/** The number on the dock button: games someone else has going that can still be joined, and people asking for one. */
export function watchGames(world: World, tell: (count: number) => void) {
  let shown = -1
  const look = () => {
    const games = gamesOf(world)
    const count = games ? games.offers().length + Number(games.invite?.round === null) : 0
    if (count === shown) return
    shown = count
    tell(count)
  }
  look()
  const timer = window.setInterval(look, 1000)
  return () => window.clearInterval(timer)
}
