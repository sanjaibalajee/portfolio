import type { World } from '@/lib/ssn-world'

/** Two joined quavers. */
export function JukeboxIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 18V6l11-2v12" />
      <ellipse cx="6.25" cy="18" rx="2.75" ry="2.25" />
      <ellipse cx="17.25" cy="16" rx="2.75" ry="2.25" />
    </svg>
  )
}

/** The number on the dock button: how many songs are waiting. */
export function watchSongs(world: World, tell: (count: number) => void) {
  let gone = false
  let stop = () => {}
  // Came down with the music itself, so this is quick; the page doesn't carry it from the start.
  import('@/lib/ssn-world/music-engine').then(({ engineFor }) => {
    if (gone) return
    const engine = engineFor(world.stage)
    // The dock is up before anyone opens the panel, so the theatre plays the shared jukebox without being asked.
    engine.use(world.live.social)
    const count = () => tell(engine.view().jukebox.queue.length)
    count()
    stop = engine.on(count)
  }).catch(error => console.warn(error))
  return () => {
    gone = true
    stop()
  }
}
