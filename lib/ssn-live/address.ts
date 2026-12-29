/** Which network an address is on: what every limit counts by, and the only thing ever worked out from an address. */

function readV4(text: string) {
  const parts = text.split('.')
  return parts.length === 4 && parts.every(part => /^(?:0|[1-9]\d{0,2})$/.test(part) && Number(part) < 256) ? parts.map(Number) : null
}

/** The sixteen bytes of an IPv6 address, as eight pairs, however much of it was left out in writing it down. */
function readV6(text: string) {
  const dotted = text.match(/^(.*:)([\d.]+)$/)
  const last = dotted?.[2].includes('.') ? readV4(dotted[2]) : undefined
  if (last === null) return null
  const halves = (last ? `${dotted![1]}${(last[0] * 256 + last[1]).toString(16)}:${(last[2] * 256 + last[3]).toString(16)}` : text).split('::')
  if (halves.length > 2) return null
  const [head, tail = []] = halves.map(half => (half ? half.split(':') : []))
  const missing = 8 - head.length - tail.length
  if (halves.length === 1 ? missing : missing < 1) return null
  const pairs = [...head, ...Array<string>(missing).fill('0'), ...tail]
  return pairs.every(pair => /^[0-9a-f]{1,4}$/i.test(pair)) ? pairs.map(pair => parseInt(pair, 16)) : null
}

/**
 * The address itself for IPv4, inside IPv6 or not, and the first 64 bits for IPv6, all of which one household or phone holds.
 * Whatever can't be read is one network too, so that nonsense earns nobody an allowance of their own.
 */
export function networkOf(address: string) {
  const text = address.trim().replace(/%.*$/, '')
  if (!text.includes(':')) return readV4(text)?.join('.') ?? 'unknown'
  const pairs = readV6(text)
  if (!pairs) return 'unknown'
  if (pairs.slice(0, 5).every(pair => pair === 0) && pairs[5] === 0xffff) return pairs.slice(6).flatMap(pair => [pair >> 8, pair & 255]).join('.')
  return `${pairs.slice(0, 4).map(pair => pair.toString(16)).join(':')}::/64`
}
