/** Milliseconds a frame for one thing that is being made while you walk about. */
const SLICE = 12

/** Something made a little at a time, with a pause wherever it can stop. */
export type InSteps<T> = Generator<undefined, T>

/** Whether it was made in one go, or is still to be made in steps. */
export const inSteps = (made: unknown): made is InSteps<unknown> => Object.prototype.toString.call(made) === '[object Generator]'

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

/** Something to be done a little each frame. One that says `wait` has nothing to do until the next. */
export type Chore = Generator<'wait' | undefined, void>

/** Does chores in turn, one of them each frame. One that fails is told about and dropped. */
export function createChores(report: (what: string, error: unknown) => void) {
  const list: { what: string; work: Chore }[] = []
  return {
    add: (what: string, work: Chore) => void list.push({ what, work }),
    run(milliseconds: number) {
      const chore = list.shift()
      if (!chore) return
      const until = performance.now() + milliseconds
      try {
        for (let step = chore.work.next(); !step.done; step = chore.work.next()) {
          if (step.value === 'wait' || performance.now() >= until) return void list.push(chore)
        }
      } catch (error) {
        report(chore.what, error)
      }
    },
  }
}
