ALTER TABLE players ADD COLUMN name_key TEXT;
--> statement-breakpoint
CREATE INDEX player_search ON players(season,name_key,id);
--> statement-breakpoint
ALTER TABLE messages ADD COLUMN client_id TEXT;
--> statement-breakpoint
CREATE UNIQUE INDEX message_dedupe ON messages(sender,client_id) WHERE client_id IS NOT NULL;
