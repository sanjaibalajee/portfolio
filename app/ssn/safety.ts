import { readCampus } from '@/lib/ssn-world/campus-pack'
import { loadLand } from '@/lib/ssn-world/land-data'
import type { Campus } from '@/lib/ssn-world/types'

const PLAIN = '/ssn/campus.json'

/** `file` is the small copy made with the site. If a newer deploy has taken it away, the plain one is always there. */
export async function fetchCampus(file = PLAIN): Promise<Campus> {
  const response = await fetch(file, { signal: AbortSignal.timeout(25_000) })
  if (response.ok) return readCampus(await response.json())
  if (file !== PLAIN) return fetchCampus()
  throw new Error(`campus.json: ${response.status}`)
}
export const fetchLand = async (file?: string) => (file && await loadLand(file)) || loadLand()

const PATIENCE = 12_000

/** Notices a world that has stopped drawing altogether. A slow phone still manages a frame in this long. */
export function watchFrames(onStop: () => void) {
  let last = performance.now()
  let timer: ReturnType<typeof setInterval> | undefined
  let stopped = false
  const check = () => {
    if (document.hidden) last = performance.now()
    else if (performance.now() - last > PATIENCE) onStop()
  }
  return {
    start() {
      if (stopped) return
      clearInterval(timer)
      last = performance.now()
      timer = setInterval(check, 1000)
    },
    beat() {
      last = performance.now()
    },
    /** Expect nothing until the next `start`: there is nothing to draw with. */
    pause() {
      clearInterval(timer)
    },
    stop() {
      stopped = true
      clearInterval(timer)
    },
  }
}

const WARM_UP = 6000
const SAMPLE = 8000
/** Slower than this on average, with the sharpness already given up, is not much fun. */
const SLOW = 1000 / 22

/** Watches the first stretch of walking and says once if this device is struggling. */
export function judgePace(onSlow: () => void) {
  let from = 0
  let last = 0
  let frames = 0
  let done = false
  return () => {
    if (done) return
    const now = performance.now()
    // A gap is a hidden tab or a building step, not slow drawing.
    if (!from || now - last > 1000) {
      from = now
      frames = 0
    }
    last = now
    if (now - from < WARM_UP) return
    frames++
    if (now - from < WARM_UP + SAMPLE) return
    done = true
    if (SAMPLE / frames > SLOW) onSlow()
  }
}

/** After the browser has had a chance to put the page on screen. */
export const painted = () => new Promise<void>(done => {
  requestAnimationFrame(() => setTimeout(done))
  // No frames are drawn in a tab opened in the background.
  setTimeout(done, 400)
})

/** Copies text, by the old way when the new one is refused. */
export async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {}
  const box = document.createElement('textarea')
  box.value = text
  box.style.cssText = 'position:fixed;opacity:0'
  document.body.append(box)
  box.select()
  try {
    return document.execCommand('copy')
  } catch {
    return false
  } finally {
    box.remove()
  }
}
