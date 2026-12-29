import assert from 'node:assert/strict'
import test from 'node:test'
import { PGlite, type PGliteInterface } from '@electric-sql/pglite'
import { neonConfig } from '@neondatabase/serverless'
import { networkHash, voterIdentity } from '../../lib/ssn-requests/identity'
import { MAX_AUTHOR_LENGTH, MAX_IDEA_LENGTH, normalizeIdea, parseCreateBody, parseVoteBody, readLimitedBody } from '../../lib/ssn-requests/input'
import {
  createFeatureRequest,
  listFeatureRequests,
  MAX_PER_VISITOR_HOUR,
  resetFeatureRequestTablesCache,
  voteFeatureRequest,
} from '../../lib/ssn-requests/store'

test('feature request input trims valid ideas, rejects junk/contact info, and validates votes', () => {
  const valid = parseCreateBody({ idea: '  add a   cricket pitch\nnear the hostel  ', author: '  Sanjai  ' })
  assert.deepEqual(valid, { idea: 'add a cricket pitch near the hostel', author: 'Sanjai', error: null })

  const anonymous = parseCreateBody({ idea: 'let six people ride the bus' })
  assert.deepEqual(anonymous, { idea: 'let six people ride the bus', author: '', error: null })

  for (const bad of [
    null,
    [],
    { idea: 'hi' },
    { idea: '123456' },
    { idea: 'a'.repeat(MAX_IDEA_LENGTH + 1) },
    { idea: 'check out https://spam.example.com please' },
    { idea: 'add a feature', author: 'a'.repeat(MAX_AUTHOR_LENGTH + 1) },
    { idea: 'add a feature', author: 'call 9876543210' },
  ]) {
    assert.notEqual(parseCreateBody(bad).error, null, JSON.stringify(bad))
  }

  assert.equal(normalizeIdea('Add a Cricket Pitch!!'), normalizeIdea('add   a cricket pitch'))

  assert.deepEqual(parseVoteBody({ id: 4, voted: true }), { id: 4, voted: true, error: null })
  assert.deepEqual(parseVoteBody({ id: 4, voted: false }), { id: 4, voted: false, error: null })
  for (const badVote of [null, {}, { id: 0, voted: true }, { id: 1.5, voted: true }, { id: '1', voted: true }, { id: 1, voted: 'yes' }]) {
    assert.notEqual(parseVoteBody(badVote).error, null)
  }
})

test('readLimitedBody bounds streamed bodies without trusting Content-Length', async () => {
  const encoded = new TextEncoder().encode(JSON.stringify({ idea: 'add a filter coffee cart ☕' }))
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(encoded.slice(0, encoded.length - 2))
      controller.enqueue(encoded.slice(encoded.length - 2))
      controller.close()
    },
  })
  const req = new Request('https://example.test/api/ssn/requests', { method: 'POST', body: stream, duplex: 'half' } as RequestInit)
  assert.equal(await readLimitedBody(req), new TextDecoder().decode(encoded))

  const tooBig = new Request(req.url, { method: 'POST', body: 'x'.repeat(2049) })
  assert.equal(await readLimitedBody(tooBig), null)
})

test('voterIdentity signs and verifies cookies, and networkHash rotates daily', () => {
  const secret = 'test-secret-0123456789'
  const first = voterIdentity(undefined, secret)
  assert.equal(first.fresh, true)
  const verified = voterIdentity(first.cookie, secret)
  assert.equal(verified.fresh, false)
  assert.equal(verified.visitorHash, first.visitorHash)

  const tampered = voterIdentity(`${first.cookie.slice(0, -1)}${first.cookie.endsWith('0') ? '1' : '0'}`, secret)
  assert.equal(tampered.fresh, true)
  assert.notEqual(tampered.visitorHash, first.visitorHash)

  const day1 = networkHash('203.0.113.42, 10.0.0.1', secret, Date.parse('2026-12-30T10:00:00Z'))
  const day1Same = networkHash('203.0.113.42', secret, Date.parse('2026-12-30T22:00:00Z'))
  const day2 = networkHash('203.0.113.42', secret, Date.parse('2026-12-31T01:00:00Z'))
  const v6a = networkHash('2001:db8:1:2::1', secret, Date.parse('2026-12-30T10:00:00Z'))
  const v6b = networkHash('2001:db8:1:2::ffff', secret, Date.parse('2026-12-30T22:00:00Z'))
  assert.equal(day1, day1Same)
  assert.equal(v6a, v6b)
  assert.notEqual(day1, day2)
  assert.equal(networkHash(null, secret), '')
})

test('feature request store creates tables lazily, saves requests, deduplicates, votes, and rate limits', async () => {
  const pg = new PGlite()
  const originalFetch = neonConfig.fetchFunction
  neonConfig.fetchFunction = async (_url: unknown, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as { query: string; params: unknown[] }
    const execute = async (database: Pick<PGliteInterface, 'query'>, query: { query: string; params: unknown[] }) => {
      const result = await database.query<unknown[]>(query.query, query.params, {
        rowMode: 'array',
        parsers: { 1114: value => value, 1184: value => value, 3802: value => value },
      })
      return {
        ...result,
        rows: result.rows.map(row => row.map(value => (value === null ? null : String(value)))),
      }
    }
    try {
      return Response.json(await execute(pg, body))
    } catch (error) {
      return Response.json({ message: error instanceof Error ? error.message : 'Test database failure' }, { status: 400 })
    }
  }

  resetFeatureRequestTablesCache()
  try {
    const alice = 'a'.repeat(64)
    const bob = 'b'.repeat(64)

    // Starts empty and creates tables on first read without any prior migration.
    assert.deepEqual(await listFeatureRequests(alice), [])

    const first = await createFeatureRequest({ idea: 'add a cricket pitch', author: 'alice', visitorHash: alice, networkHash: 'net1' })
    assert.equal(first.ok, true)
    assert.equal(first.request.votes, 1)
    assert.equal(first.request.voted, true)
    assert.equal(first.request.mine, true)

    // Duplicate (ignoring case/punctuation) is rejected.
    const dup = await createFeatureRequest({ idea: 'Add a cricket pitch!!', author: 'bob', visitorHash: bob, networkHash: 'net2' })
    assert.equal(dup.ok, false)
    assert.equal(dup.reason, 'duplicate')

    const second = await createFeatureRequest({ idea: 'let us race campus buses', author: 'bob', visitorHash: bob, networkHash: 'net2' })
    assert.equal(second.ok, true)

    // Alice upvotes Bob's request; repeated upvote is idempotent; now Bob's leads with 2 votes.
    const up = await voteFeatureRequest({ id: second.request.id, visitorHash: alice, voted: true })
    assert.deepEqual(up, { id: second.request.id, votes: 2, voted: true })
    const upAgain = await voteFeatureRequest({ id: second.request.id, visitorHash: alice, voted: true })
    assert.deepEqual(upAgain, { id: second.request.id, votes: 2, voted: true })

    const listForAlice = await listFeatureRequests(alice)
    assert.equal(listForAlice.length, 2)
    assert.equal(listForAlice[0].id, second.request.id)
    assert.equal(listForAlice[0].votes, 2)
    assert.equal(listForAlice[0].voted, true)
    assert.equal(listForAlice[0].mine, false)
    assert.equal(listForAlice[1].id, first.request.id)
    assert.equal(listForAlice[1].mine, true)

    // Alice removes her upvote.
    const down = await voteFeatureRequest({ id: second.request.id, visitorHash: alice, voted: false })
    assert.deepEqual(down, { id: second.request.id, votes: 1, voted: false })

    // Voting on a nonexistent id returns null.
    assert.equal(await voteFeatureRequest({ id: 99999, visitorHash: alice, voted: true }), null)

    // Rate limit per visitor per hour.
    for (let i = 1; i < MAX_PER_VISITOR_HOUR; i++) {
      const ok = await createFeatureRequest({ idea: `another campus idea number ${i}`, author: '', visitorHash: alice, networkHash: 'net1' })
      assert.equal(ok.ok, true)
    }
    const limited = await createFeatureRequest({ idea: 'one idea too many this hour', author: '', visitorHash: alice, networkHash: 'net1' })
    assert.equal(limited.ok, false)
    assert.equal(limited.reason, 'rate_limit')
  } finally {
    resetFeatureRequestTablesCache()
    neonConfig.fetchFunction = originalFetch
    await pg.close()
  }
})
