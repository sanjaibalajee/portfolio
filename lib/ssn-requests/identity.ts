import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { networkOf } from '../ssn-live/address'

export const voterCookie = 'ssn-voter'

/** Signed anonymous cookie identifying a browser for feature requests and upvotes; no account or IP is stored. */
export function voterIdentity(cookie: string | undefined, secret: string) {
  const sign = (id: string) => createHmac('sha256', secret).update(`ssn-request:${id}`).digest('hex')
  if (cookie && /^[a-f0-9]{32}\.[a-f0-9]{64}$/.test(cookie)) {
    const [id, signature] = cookie.split('.')
    if (timingSafeEqual(Buffer.from(signature, 'hex'), Buffer.from(sign(id), 'hex'))) {
      return { cookie, visitorHash: signature, fresh: false }
    }
  }
  const id = randomBytes(16).toString('hex')
  const visitorHash = sign(id)
  return { cookie: `${id}.${visitorHash}`, visitorHash, fresh: true }
}

/** Daily rotating hash of the visitor's network prefix for coarse anti-spam limiting. Empty when no address is present. */
export function networkHash(forwardedFor: string | null, secret: string, now = Date.now()) {
  const address = forwardedFor?.split(',')[0]?.trim() ?? ''
  if (!address) return ''
  const day = new Date(now).toISOString().slice(0, 10)
  return createHmac('sha256', secret).update(`ssn-request-net:${day}:${networkOf(address)}`).digest('hex').slice(0, 32)
}
