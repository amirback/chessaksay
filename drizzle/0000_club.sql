CREATE TABLE players (
 id INTEGER PRIMARY KEY, auth TEXT UNIQUE NOT NULL, name TEXT NOT NULL, avatar INTEGER NOT NULL,
 elo INTEGER NOT NULL DEFAULT 1200, wins INTEGER NOT NULL DEFAULT 0, losses INTEGER NOT NULL DEFAULT 0, draws INTEGER NOT NULL DEFAULT 0,
 active TEXT, seen INTEGER DEFAULT 0, lastSend INTEGER DEFAULT 0
);
--> statement-breakpoint
CREATE INDEX ranking ON players(elo DESC,id);
--> statement-breakpoint
CREATE TABLE friends (
 a INTEGER NOT NULL,b INTEGER NOT NULL,sender INTEGER NOT NULL,status TEXT NOT NULL,PRIMARY KEY (a,b)
);
--> statement-breakpoint
CREATE INDEX incoming ON friends(b,a);
--> statement-breakpoint
CREATE TABLE messages (
 id INTEGER PRIMARY KEY, a INTEGER NOT NULL, b INTEGER NOT NULL, sender INTEGER NOT NULL, body TEXT NOT NULL, sent INTEGER NOT NULL, opened INTEGER DEFAULT 0
);
--> statement-breakpoint
CREATE INDEX dialog ON messages(a,b,id DESC);
--> statement-breakpoint
CREATE INDEX unread ON messages(a,b,opened,sender);
--> statement-breakpoint
CREATE TABLE queue (
 player INTEGER PRIMARY KEY, target INTEGER, mode TEXT NOT NULL,rated INTEGER NOT NULL, stamp INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX matching ON queue(target,mode,rated,stamp);
--> statement-breakpoint
CREATE TABLE games (
 id TEXT PRIMARY KEY, w INTEGER NOT NULL,b INTEGER NOT NULL, mode TEXT NOT NULL, rated INTEGER NOT NULL, stamp INTEGER NOT NULL, wt INTEGER NOT NULL, bt INTEGER NOT NULL,
 moves TEXT NOT NULL DEFAULT '[]', turn TEXT DEFAULT 'w', fen TEXT, positions TEXT NOT NULL DEFAULT '[]', offer INTEGER,
 result TEXT, reason TEXT, delta INTEGER DEFAULT 0, rev TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX white_games ON games(w,stamp DESC);
--> statement-breakpoint
CREATE INDEX black_games ON games(b,stamp DESC);
