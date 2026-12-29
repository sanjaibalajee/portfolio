/**
 * The same promise, except that it fails the moment `signal` calls the work off, whatever became of what it was waiting for.
 * Without a signal it is the promise itself.
 */
export function unlessCalledOff<T>(signal: AbortSignal | undefined, coming: Promise<T>): Promise<T> {
  if (!signal) return coming
  return new Promise<T>((done, fail) => {
    const off = () => fail(signal.reason)
    if (signal.aborted) off()
    else signal.addEventListener('abort', off, { once: true })
    coming.then(done, fail).finally(() => signal.removeEventListener('abort', off))
  })
}

/** What `coming` brings, or null if it has brought nothing in so many milliseconds. */
export function orNothing<T>(milliseconds: number, coming: Promise<T>): Promise<T | null> {
  return new Promise((done, fail) => {
    const timer = setTimeout(() => done(null), milliseconds)
    coming.then(done, fail).finally(() => clearTimeout(timer))
  })
}

/** Does things in turn, each after a `rest`, until it is called off. One that fails is passed over. */
export async function oneByOne(signal: AbortSignal, jobs: (() => Promise<unknown>)[], rest: () => Promise<unknown>) {
  for (const job of jobs) {
    if (signal.aborted) return
    await rest()
    if (signal.aborted) return
    await job().catch(() => {})
  }
}
