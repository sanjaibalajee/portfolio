import { and, desc, eq, gte, sql } from 'drizzle-orm'
import { db } from '../../db/drizzle'
import { ssnFeatureRequests, ssnFeatureRequestVotes } from '../../db/schema'
import { normalizeIdea } from './input'

export const MAX_LIST_REQUESTS = 100
export const MAX_PER_VISITOR_HOUR = 5
export const MAX_PER_NETWORK_HOUR = 20

export type FeatureRequestItem = {
  id: number
  idea: string
  author: string
  votes: number
  voted: boolean
  mine: boolean
  createdAt: string
}

export type CreateResult =
  | { ok: true; request: FeatureRequestItem }
  | { ok: false; reason: 'rate_limit' | 'duplicate'; error: string }

let tablesReady: Promise<void> | null = null

/** Creates the tables idempotently on first use so the feature works as soon as the site deploys. */
export function ensureFeatureRequestTables() {
  if (!tablesReady) {
    tablesReady = (async () => {
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "ssn_feature_requests" (
          "id" serial PRIMARY KEY NOT NULL,
          "idea" varchar(240) NOT NULL,
          "normalized_idea" varchar(240) NOT NULL,
          "author" varchar(40) DEFAULT '' NOT NULL,
          "visitor_hash" varchar(64) NOT NULL,
          "network_hash" varchar(32) DEFAULT '' NOT NULL,
          "created_at" timestamp DEFAULT now() NOT NULL
        )
      `)
      await db.execute(sql`CREATE INDEX IF NOT EXISTS "ssn_feature_requests_created_idx" ON "ssn_feature_requests" ("created_at")`)
      await db.execute(sql`CREATE INDEX IF NOT EXISTS "ssn_feature_requests_visitor_idx" ON "ssn_feature_requests" ("visitor_hash", "created_at")`)
      await db.execute(sql`CREATE INDEX IF NOT EXISTS "ssn_feature_requests_network_idx" ON "ssn_feature_requests" ("network_hash", "created_at")`)
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "ssn_feature_request_votes" (
          "request_id" integer NOT NULL REFERENCES "ssn_feature_requests"("id") ON DELETE cascade,
          "visitor_hash" varchar(64) NOT NULL,
          "created_at" timestamp DEFAULT now() NOT NULL,
          CONSTRAINT "ssn_feature_request_votes_pk" PRIMARY KEY("request_id", "visitor_hash")
        )
      `)
      await db.execute(sql`CREATE INDEX IF NOT EXISTS "ssn_feature_request_votes_request_idx" ON "ssn_feature_request_votes" ("request_id")`)
    })().catch(error => {
      tablesReady = null
      throw error
    })
  }
  return tablesReady
}

export function resetFeatureRequestTablesCache() {
  tablesReady = null
}

const asBool = (value: unknown) => value === true || value === 't' || value === 'true'
const asIso = (value: unknown) => (value instanceof Date ? value.toISOString() : new Date(String(value)).toISOString())

export async function listFeatureRequests(visitorHash: string): Promise<FeatureRequestItem[]> {
  await ensureFeatureRequestTables()
  const rows = await db
    .select({
      id: ssnFeatureRequests.id,
      idea: ssnFeatureRequests.idea,
      author: ssnFeatureRequests.author,
      createdAt: ssnFeatureRequests.createdAt,
      mine: sql<boolean>`${ssnFeatureRequests.visitorHash} = ${visitorHash}`,
      votes: sql<number>`count(${ssnFeatureRequestVotes.visitorHash})::integer`,
      voted: sql<boolean>`coalesce(bool_or(${ssnFeatureRequestVotes.visitorHash} = ${visitorHash}), false)`,
    })
    .from(ssnFeatureRequests)
    .leftJoin(ssnFeatureRequestVotes, eq(ssnFeatureRequestVotes.requestId, ssnFeatureRequests.id))
    .groupBy(ssnFeatureRequests.id)
    .orderBy(desc(sql`count(${ssnFeatureRequestVotes.visitorHash})`), desc(ssnFeatureRequests.createdAt))
    .limit(MAX_LIST_REQUESTS)

  return rows.map(row => ({
    id: Number(row.id),
    idea: row.idea,
    author: row.author,
    votes: Number(row.votes),
    voted: asBool(row.voted),
    mine: asBool(row.mine),
    createdAt: asIso(row.createdAt),
  }))
}

export async function createFeatureRequest({
  idea,
  author,
  visitorHash,
  networkHash,
}: {
  idea: string
  author: string
  visitorHash: string
  networkHash: string
}): Promise<CreateResult> {
  await ensureFeatureRequestTables()
  const hourAgo = new Date(Date.now() - 60 * 60 * 1000)

  const [visitorCount] = await db
    .select({ count: sql<number>`count(*)::integer` })
    .from(ssnFeatureRequests)
    .where(and(eq(ssnFeatureRequests.visitorHash, visitorHash), gte(ssnFeatureRequests.createdAt, hourAgo)))
  if (Number(visitorCount?.count ?? 0) >= MAX_PER_VISITOR_HOUR) {
    return { ok: false, reason: 'rate_limit', error: 'that is enough ideas for this hour. come back in a bit' }
  }

  if (networkHash) {
    const [networkCount] = await db
      .select({ count: sql<number>`count(*)::integer` })
      .from(ssnFeatureRequests)
      .where(and(eq(ssnFeatureRequests.networkHash, networkHash), gte(ssnFeatureRequests.createdAt, hourAgo)))
    if (Number(networkCount?.count ?? 0) >= MAX_PER_NETWORK_HOUR) {
      return { ok: false, reason: 'rate_limit', error: 'a lot of ideas came from this connection just now. try again in a bit' }
    }
  }

  const normalizedIdea = normalizeIdea(idea)
  const existing = await db
    .select({ id: ssnFeatureRequests.id })
    .from(ssnFeatureRequests)
    .where(eq(ssnFeatureRequests.normalizedIdea, normalizedIdea))
    .limit(1)
  if (existing.length > 0) {
    return { ok: false, reason: 'duplicate', error: 'somebody already asked for that. give it a vote instead' }
  }

  const [created] = await db
    .insert(ssnFeatureRequests)
    .values({ idea, normalizedIdea, author, visitorHash, networkHash })
    .returning({
      id: ssnFeatureRequests.id,
      idea: ssnFeatureRequests.idea,
      author: ssnFeatureRequests.author,
      createdAt: ssnFeatureRequests.createdAt,
    })

  await db
    .insert(ssnFeatureRequestVotes)
    .values({ requestId: Number(created.id), visitorHash })
    .onConflictDoNothing()

  return {
    ok: true,
    request: {
      id: Number(created.id),
      idea: created.idea,
      author: created.author,
      votes: 1,
      voted: true,
      mine: true,
      createdAt: asIso(created.createdAt),
    },
  }
}

export async function voteFeatureRequest({
  id,
  visitorHash,
  voted,
}: {
  id: number
  visitorHash: string
  voted: boolean
}): Promise<{ id: number; votes: number; voted: boolean } | null> {
  await ensureFeatureRequestTables()
  const existing = await db
    .select({ id: ssnFeatureRequests.id })
    .from(ssnFeatureRequests)
    .where(eq(ssnFeatureRequests.id, id))
    .limit(1)
  if (existing.length === 0) return null

  if (voted) {
    await db
      .insert(ssnFeatureRequestVotes)
      .values({ requestId: id, visitorHash })
      .onConflictDoNothing()
  } else {
    await db
      .delete(ssnFeatureRequestVotes)
      .where(and(eq(ssnFeatureRequestVotes.requestId, id), eq(ssnFeatureRequestVotes.visitorHash, visitorHash)))
  }

  const [counts] = await db
    .select({
      votes: sql<number>`count(*)::integer`,
      voted: sql<boolean>`coalesce(bool_or(${ssnFeatureRequestVotes.visitorHash} = ${visitorHash}), false)`,
    })
    .from(ssnFeatureRequestVotes)
    .where(eq(ssnFeatureRequestVotes.requestId, id))

  return {
    id,
    votes: Number(counts?.votes ?? 0),
    voted: asBool(counts?.voted),
  }
}
