/** Who said which line, who has been reported, and who has lost their voice. Never what was said. */
export type ChatState = {
  lines: number
  /** Who said the latest lines, for reports. */
  authors: { line: number; key: string; at: number }[]
  reports: { key: string; by: { key: string; at: number }[] }[]
  silenced: { key: string; until: number }[]
}

const REMEMBERED = 200
/** How long someone who has been reported can only use the ready-made lines. */
export const SILENCE_FOR = 300_000
/** Reports further apart than this are about different things. */
const REPORT_COUNTS_FOR = 900_000

export const blankChat = (): ChatState => ({ lines: 0, authors: [], reports: [], silenced: [] })

export class Chat {
  /**
   * Lines are numbered from somewhere new each time a campus wakes or starts afresh. Pages keep their lines through all
   * that, and a report about an old one must never land on whoever would have had the same number.
   */
  constructor(public state = blankChat(), random = Math.random) {
    state.lines = Math.floor(random() * 2 ** 31)
  }

  /** The number of the new line. */
  said(key: string, now: number) {
    const { state } = this
    const line = ++state.lines
    state.authors.push({ line, key, at: now })
    if (state.authors.length > REMEMBERED) state.authors.shift()
    return line
  }

  /** When this visitor may type again, or 0 if they may now. */
  silencedUntil(key: string, now: number) {
    const { state } = this
    // A clock that has been put back doesn't make it any longer.
    state.silenced = state.silenced.filter(({ until }) => until > now && until - now <= SILENCE_FOR)
    return state.silenced.find(one => one.key === key)?.until ?? 0
  }

  /** Writes a report down and says who it was about. Whether it counts depends on who is here; see `judge` in room.ts. */
  report(line: number, by: string, now: number) {
    const { state } = this
    const author = state.authors.find(one => one.line === line)
    if (!author || author.key === by) return null
    this.accuse(author.key, by, now)
    return author.key
  }

  /** The same without a line, for a name. */
  accuse(key: string, by: string, now: number) {
    const { state } = this
    let reports = state.reports.find(one => one.key === key)
    if (!reports) state.reports.push((reports = { key, by: [] }))
    if (state.reports.length > 100) state.reports.shift()
    reports.by = [...reports.by.filter(one => one.key !== by && Math.abs(now - one.at) < REPORT_COUNTS_FOR), { key: by, at: now }]
    if (reports.by.length > 64) reports.by.shift()
  }

  reportersOf(key: string, now: number): readonly string[] {
    return (this.state.reports.find(one => one.key === key)?.by ?? []).filter(({ at }) => Math.abs(now - at) < REPORT_COUNTS_FOR).map(one => one.key)
  }

  /** Their earlier lines are settled with this, so nobody can be silenced for the same one again. */
  silence(key: string, until: number) {
    const { state } = this
    state.silenced.push({ key, until })
    if (state.silenced.length > 200) state.silenced.shift()
    state.authors = state.authors.filter(one => one.key !== key)
    state.reports = state.reports.filter(one => one.key !== key)
  }
}
