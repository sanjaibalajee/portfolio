/** Milliseconds agreed with the server. Runs on this device's clock until the server has answered. */
const KEPT = 6

export class Clock {
  private offset: number
  private target: number
  private agreed = false
  private samples: { trip: number; offset: number }[] = []

  constructor(private local: () => number, wall: () => number) {
    this.offset = this.target = wall() - local()
  }

  now = () => this.local() + this.offset

  /** The quickest round trip is the most truthful one, so that is the one believed. */
  heard(server: number, sentAt: number) {
    const at = this.local()
    this.samples.push({ trip: at - sentAt, offset: server - (sentAt + at) / 2 })
    if (this.samples.length > KEPT) this.samples.shift()
    this.target = this.samples.reduce((best, sample) => (sample.trip < best.trip ? sample : best)).offset
    if (!this.agreed || Math.abs(this.target - this.offset) > 2000) this.offset = this.target
    this.agreed = true
  }

  /** Later corrections are eased in, so nothing driven by the clock visibly jumps. */
  update(delta: number) {
    const most = delta * 60
    this.offset += Math.min(most, Math.max(-most, this.target - this.offset))
  }

  /** Old measurements say nothing about a new connection. */
  restart() {
    this.samples = []
  }
}
