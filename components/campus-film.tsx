'use client'

import { useEffect, useRef, useState } from 'react'
import { Pause, Play } from 'lucide-react'

type Saver = Navigator & { connection?: { saveData?: boolean } }

/**
 * The moving part of the campus card, laid over its still picture. Nothing is fetched until the card is on screen, and not at all
 * for anyone who asked for less motion or less data, unless they press play. It rests whenever it is out of sight.
 */
export function CampusFilm({ src }: { src: string }) {
  const film = useRef<HTMLVideoElement>(null)
  /** What they pressed, or null while they have left it to us. */
  const [wish, setWish] = useState<boolean | null>(null)
  const [playing, setPlaying] = useState(false)
  const [shown, setShown] = useState(false)

  useEffect(() => {
    const video = film.current
    if (!video) return
    const calm = matchMedia('(prefers-reduced-motion: reduce)')
    let seen = false
    const settle = () => {
      const wanted = wish ?? !(calm.matches || (navigator as Saver).connection?.saveData)
      // A browser may refuse, to save its battery. The still picture is there either way.
      if (seen && wanted) video.play().catch(() => {})
      else video.pause()
    }
    const watch = new IntersectionObserver(([entry]) => {
      seen = entry.isIntersecting
      settle()
    }, { threshold: 0.25 })
    watch.observe(video)
    calm.addEventListener('change', settle)
    return () => {
      watch.disconnect()
      calm.removeEventListener('change', settle)
    }
  }, [wish])

  const Icon = playing ? Pause : Play
  return (
    <>
      <video ref={film} src={src} muted loop playsInline preload="none" disablePictureInPicture aria-hidden="true" tabIndex={-1}
        onPlaying={() => { setPlaying(true); setShown(true) }} onPause={() => setPlaying(false)}
        className={`pointer-events-none absolute inset-0 h-full w-full object-cover transition-opacity duration-500 ${shown ? 'opacity-100' : 'opacity-0'}`} />
      <button type="button" onClick={() => setWish(!playing)} aria-label={playing ? 'pause the moving picture' : 'play the moving picture'}
        className="absolute right-1 top-1 z-10 grid size-11 place-items-center rounded-full text-white focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-white">
        <span className="grid size-7 place-items-center rounded-full bg-black/45 transition-colors hover:bg-black/70"><Icon size={13} fill="currentColor" aria-hidden="true" /></span>
      </button>
    </>
  )
}
