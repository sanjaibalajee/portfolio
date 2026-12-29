CREATE TABLE IF NOT EXISTS "ssn_feature_requests" (
	"id" serial PRIMARY KEY NOT NULL,
	"idea" varchar(240) NOT NULL,
	"normalized_idea" varchar(240) NOT NULL,
	"author" varchar(40) DEFAULT '' NOT NULL,
	"visitor_hash" varchar(64) NOT NULL,
	"network_hash" varchar(32) DEFAULT '' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "ssn_feature_requests_created_idx" ON "ssn_feature_requests" ("created_at");
CREATE INDEX IF NOT EXISTS "ssn_feature_requests_visitor_idx" ON "ssn_feature_requests" ("visitor_hash", "created_at");
CREATE INDEX IF NOT EXISTS "ssn_feature_requests_network_idx" ON "ssn_feature_requests" ("network_hash", "created_at");

CREATE TABLE IF NOT EXISTS "ssn_feature_request_votes" (
	"request_id" integer NOT NULL REFERENCES "ssn_feature_requests"("id") ON DELETE cascade,
	"visitor_hash" varchar(64) NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "ssn_feature_request_votes_pk" PRIMARY KEY("request_id", "visitor_hash")
);
CREATE INDEX IF NOT EXISTS "ssn_feature_request_votes_request_idx" ON "ssn_feature_request_votes" ("request_id");
