/** Milliseconds a frame for one thing that is being made while you walk about. */
const SLICE = 12

/** Runs a sliced job in one go. */
export function atOnce<T>(work: Generator<undefined, T>) {
  let step = work.next()
  while (!step.done) step = work.next()
  return step.value
}

/** Runs a sliced job for a few milliseconds at each call, or for as many as you say, and tells you whether it is done. Once done it is let go of. */
export function bitByBit(work: Generator<undefined, void>) {
  let job: typeof work | null = work
  return (slice = SLICE) => {
    const until = performance.now() + slice
    while (job && performance.now() < until) if (job.next().done) job = null
    return !job
  }
}
