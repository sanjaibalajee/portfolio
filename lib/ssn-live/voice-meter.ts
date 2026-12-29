/** Adds up what the relay carries in a month, so that voice stops before it costs anything. Knows nothing about storage. */
export type MeterState = { month: string; bytes: number }

/**
 * Bytes a second from somebody whose mic is on to one listener: 48 kbit. Chrome was measured at 29 while talking and half that with pauses,
 * packets and all; a browser that won't send long packets needs about 47. Cloudflare only counts what goes out to the listener.
 */
const TALKING = 6000
/** The same with the mic off: only the signs of life that keep a line open. */
const OPEN = 150
const GB = 1e9
/** Cloudflare gives away 1,000 GB a month. The rest is room for being wrong. */
const USUAL_GB = 800

/** What the relay carried in so many seconds, given what Room.lines says. */
export const carried = ({ open, talking }: { open: number; talking: number }, seconds: number) => (talking * TALKING + (open - talking) * OPEN) * seconds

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
