import { report } from './guard'

/** What has to be put away, the last made first. Each is done once, and none of them can keep the others from their turn. */
export function createClearing() {
  const jobs: { what: string; clear: () => void }[] = []
  return {
    add: (what: string, clear: () => void) => void jobs.push({ what, clear }),
    run() {
      for (let job = jobs.pop(); job; job = jobs.pop()) {
        try {
          job.clear()
        } catch (error) {
          report(`${job.what} (clearing up)`, error)
        }
      }
    },
  }
}
export type Clearing = ReturnType<typeof createClearing>

/** Something built a step at a time that puts away what it had made if it is stopped halfway, by an error or by `return`. */
export function* careful<Step, Made>(build: (clearing: Clearing) => Generator<Step, Made>): Generator<Step, Made, undefined> {
  const clearing = createClearing()
  let whole = false
  try {
    const made = yield* build(clearing)
    whole = true
    return made
  } finally {
    if (!whole) clearing.run()
  }
}
