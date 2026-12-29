import { unstable_cache } from 'next/cache'
import { networkOf } from '@/lib/ssn-live/address'
import { createSource, tidy } from './source'

// Each running copy of the server has a store and an allowance of its own. What they find they share through Next's data
// cache, and the cache headers let the edge answer for what it has already seen. Neither is certain to have it.
const source = createSource({
  fetch: (address, init) => fetch(address, { ...init, cache: 'no-store' }),
  now: Date.now,
  off: () => process.env.SSN_MUSIC === 'off',
  // Next tells functions apart by how they are written, so reading and keeping must go through this same one.
  share: (name, seconds, make) => unstable_cache(() => make(), ['ssn-music', name], { revalidate: seconds })(),
})
const DAY = 86400

export async function GET(request: Request) {
  const { pathname, searchParams } = new URL(request.url)
  const address = tidy(searchParams)
  // The edge keeps answers by address, so another spelling of the same question is sent to the usual one. Our own page never needs it.
  if (address) {
    return new Response(null, { status: 308, headers: { location: pathname + address, 'cache-control': `public, max-age=${DAY}, s-maxage=${DAY}` } })
  }
  const who = networkOf(request.headers.get('x-forwarded-for')?.split(',')[0] ?? '')
  const { status, body, keep } = await source.answer(searchParams, who)
  return Response.json(body, {
    status,
    headers: {
      'cache-control': keep ? `public, max-age=${Math.min(keep, 3600)}, s-maxage=${keep}, stale-while-revalidate=${keep}` : 'no-store',
      'x-content-type-options': 'nosniff',
    },
  })
}
