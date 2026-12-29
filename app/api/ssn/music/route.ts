import { createSource, tidy } from './source'

// One store for each server instance; the cache headers let the edge answer most visitors without reaching it at all.
const source = createSource({ fetch, now: Date.now, off: () => process.env.SSN_MUSIC === 'off' })
const DAY = 86400

export async function GET(request: Request) {
  const { pathname, searchParams } = new URL(request.url)
  const address = tidy(searchParams)
  // The edge keeps answers by address, so another spelling of the same question is sent to the usual one. Our own page never needs it.
  if (address) {
    return new Response(null, { status: 308, headers: { location: pathname + address, 'cache-control': `public, max-age=${DAY}, s-maxage=${DAY}` } })
  }
  const who = request.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'someone'
  const { status, body, keep } = await source.answer(searchParams, who)
  return Response.json(body, {
    status,
    headers: {
      'cache-control': keep ? `public, max-age=${Math.min(keep, 3600)}, s-maxage=${keep}, stale-while-revalidate=${keep}` : 'no-store',
      'x-content-type-options': 'nosniff',
    },
  })
}
