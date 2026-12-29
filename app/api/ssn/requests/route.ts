import { NextRequest, NextResponse } from 'next/server'
import { isDatabaseConfigured } from '@/db/drizzle'
import { sameOrigin } from '@/lib/blog-like-identity'
import { networkHash, voterCookie, voterIdentity } from '@/lib/ssn-requests/identity'
import { parseCreateBody, parseVoteBody, readLimitedBody } from '@/lib/ssn-requests/input'
import { createFeatureRequest, listFeatureRequests, voteFeatureRequest } from '@/lib/ssn-requests/store'

export const dynamic = 'force-dynamic'

const respond = (data: unknown, status = 200) =>
  NextResponse.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } })

function getSecret() {
  return process.env.AUTH_SECRET || (process.env.NODE_ENV !== 'production' ? 'dev-ssn-requests-secret' : '')
}

function attachCookie(response: NextResponse, request: NextRequest, identity: { cookie: string; fresh: boolean }) {
  if (!identity.fresh) return response
  response.cookies.set(voterCookie, identity.cookie, {
    httpOnly: true,
    secure: request.nextUrl.protocol === 'https:',
    sameSite: 'lax',
    path: '/api/ssn/requests',
    maxAge: 60 * 60 * 24 * 365,
  })
  return response
}

async function readJson(request: NextRequest) {
  if (!sameOrigin(request.headers.get('origin'), request.nextUrl.protocol, request.headers.get('host')) || request.headers.get('sec-fetch-site') === 'cross-site') {
    return { error: respond({ error: 'forbidden' }, 403), body: null }
  }
  if (!request.headers.get('content-type')?.startsWith('application/json')) {
    return { error: respond({ error: 'json required' }, 415), body: null }
  }
  const text = await readLimitedBody(request)
  if (text === null) return { error: respond({ error: 'request too large' }, 413), body: null }
  try {
    return { error: null, body: JSON.parse(text) as unknown }
  } catch {
    return { error: respond({ error: 'invalid json' }, 400), body: null }
  }
}

export async function GET(request: NextRequest) {
  const secret = getSecret()
  if (!isDatabaseConfigured || !secret) return respond({ error: 'feature requests are unavailable just now' }, 503)
  const identity = voterIdentity(request.cookies.get(voterCookie)?.value, secret)
  try {
    const requests = await listFeatureRequests(identity.visitorHash)
    return attachCookie(respond({ requests }), request, identity)
  } catch (error) {
    console.error('GET /api/ssn/requests error:', error)
    return respond({ error: 'could not load feature requests just now' }, 503)
  }
}

export async function POST(request: NextRequest) {
  const secret = getSecret()
  if (!isDatabaseConfigured || !secret) return respond({ error: 'feature requests are unavailable just now' }, 503)
  const { error: readError, body } = await readJson(request)
  if (readError) return readError

  const parsed = parseCreateBody(body)
  if (parsed.error !== null) return respond({ error: parsed.error }, 400)

  const identity = voterIdentity(request.cookies.get(voterCookie)?.value, secret)
  const net = networkHash(request.headers.get('x-forwarded-for'), secret)
  try {
    const result = await createFeatureRequest({
      idea: parsed.idea,
      author: parsed.author,
      visitorHash: identity.visitorHash,
      networkHash: net,
    })
    if (!result.ok) {
      return attachCookie(respond({ error: result.error }, result.reason === 'duplicate' ? 409 : 429), request, identity)
    }
    return attachCookie(respond({ request: result.request }, 201), request, identity)
  } catch (error) {
    console.error('POST /api/ssn/requests error:', error)
    return respond({ error: 'could not send your request just now' }, 503)
  }
}

export async function PUT(request: NextRequest) {
  const secret = getSecret()
  if (!isDatabaseConfigured || !secret) return respond({ error: 'feature requests are unavailable just now' }, 503)
  const { error: readError, body } = await readJson(request)
  if (readError) return readError

  const parsed = parseVoteBody(body)
  if (parsed.error !== null) return respond({ error: parsed.error }, 400)

  const identity = voterIdentity(request.cookies.get(voterCookie)?.value, secret)
  try {
    const updated = await voteFeatureRequest({
      id: parsed.id,
      visitorHash: identity.visitorHash,
      voted: parsed.voted,
    })
    if (!updated) return attachCookie(respond({ error: 'that request is no longer there' }, 404), request, identity)
    return attachCookie(respond(updated), request, identity)
  } catch (error) {
    console.error('PUT /api/ssn/requests error:', error)
    return respond({ error: 'could not save your vote just now' }, 503)
  }
}
