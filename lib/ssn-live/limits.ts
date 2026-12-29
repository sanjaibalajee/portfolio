/** An allowance that refills over time: `rate` a second, up to `burst` saved up. */
export type Allowance = { left: number; at: number }

export function take(allowance: Allowance, now: number, rate: number, burst: number) {
  allowance.left = Math.min(burst, allowance.left + (Math.max(0, now - allowance.at) / 1000) * rate)
  allowance.at = now
  if (allowance.left < 1) return false
  allowance.left--
  return true
}
