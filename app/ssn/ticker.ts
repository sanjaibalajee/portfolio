import { useEffect, useRef } from 'react'
import type { Frame } from '@/lib/ssn-world'

type Watcher = (frame: Frame) => void

/** Passes each frame to whoever is drawing something from it, without going through React. */
export function createTicker() {
  const watchers = new Set<Watcher>()
  return {
    tell(frame: Frame) {
      for (const watcher of watchers) {
        try {
          watcher(frame)
        } catch (error) {
          // Drawing one part of the screen failed. Leave it out rather than stop the world.
          watchers.delete(watcher)
          console.error(error)
        }
      }
    },
    watch(watcher: Watcher) {
      watchers.add(watcher)
      return () => void watchers.delete(watcher)
    },
  }
}
export type Ticker = ReturnType<typeof createTicker>

/** `watcher` may close over props and state: the latest one is used. With `every`, it is called at most once in that many milliseconds. */
export function useFrame(ticker: Ticker, watcher: Watcher, every = 0) {
  const last = useRef(-Infinity)
  useEffect(() => ticker.watch(frame => {
    if (every) {
      const now = performance.now()
      if (now - last.current < every) return
      last.current = now
    }
    watcher(frame)
  }))
}
