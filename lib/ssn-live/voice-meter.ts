/** Adds up what the relay carries in a month, so that voice stops before it costs anything. Knows nothing about storage. */
export type MeterState = { month: string; bytes: number }

/** One voice to one listener, a second: 64 kbit, which is more than a page sends, and counted whether or not anybody is talking. */
export const VOICE_BYTES = 8000
const GB = 1e9
/** Cloudflare gives away 1,000 GB a month. The rest is room for being wrong. */
const USUAL_GB = 800

/** Cloudflare's months are UTC ones. */
const monthOf = (now: number) => new Date(now).toISOString().slice(0, 7)

/** The VOICE_GB setting. Anything unclear means the usual. */
export function readLimit(value: string | undefined) {
  const gigabytes = Number(value)
  return (value?.trim() && gigabytes >= 0 ? gigabytes : USUAL_GB) * GB
}

export class Meter {
  constructor(private limit: number, public state: MeterState = { month: '', bytes: 0 }) {}

  isSpent(now: number) {
    return this.state.month === monthOf(now) ? this.state.bytes >= this.limit : this.limit <= 0
  }

  add(bytes: number, now: number) {
    const month = monthOf(now)
    this.state = { month, bytes: (this.state.month === month ? this.state.bytes : 0) + (bytes > 0 ? bytes : 0) }
  }
}
