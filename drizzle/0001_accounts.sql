CREATE TABLE accounts (
 login TEXT PRIMARY KEY,
 owner TEXT NOT NULL UNIQUE,
 salt TEXT NOT NULL,
 verifier TEXT NOT NULL,
 created INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE sessions (
 token TEXT PRIMARY KEY,
 owner TEXT NOT NULL,
 expires INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX session_expiry ON sessions(expires);
--> statement-breakpoint
CREATE INDEX session_owner ON sessions(owner);
--> statement-breakpoint
CREATE TABLE limits (
 scope TEXT PRIMARY KEY,
 counter INTEGER NOT NULL,
 expires INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX limit_expiry ON limits(expires);
--> statement-breakpoint
ALTER TABLE players ADD COLUMN season INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
CREATE INDEX season_ranking ON players(season,elo DESC,id);
