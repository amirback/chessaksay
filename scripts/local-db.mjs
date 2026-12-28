import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
export function database(path = ":memory:") {
  const db = new DatabaseSync(path);
  db.exec("CREATE TABLE IF NOT EXISTS migrations(name TEXT PRIMARY KEY)");
  for (const f of readdirSync("drizzle")
    .filter((x) => x.endsWith(".sql"))
    .sort()) {
    if (db.prepare("SELECT 1 FROM migrations WHERE name=?").get(f)) continue;
    db.exec("BEGIN");
    db.exec(readFileSync("drizzle/" + f, "utf8"));
    db.prepare("INSERT INTO migrations VALUES(?)").run(f);
    db.exec("COMMIT");
  }
  return {
    db,
    prepare(query) {
      const stmt = db.prepare(query);
      let args = [];
      return {
        rows: stmt.columns().length > 0,
        bind(...values) {
          args = values;
          return this;
        },
        first: () => stmt.get(...args),
        all: () => ({ results: stmt.all(...args) }),
        run: () => ({ meta: stmt.run(...args) }),
      };
    },
    batch(list) {
      db.exec("BEGIN");
      try {
        const r = list.map((x) => (x.rows ? x.all() : x.run()));
        db.exec("COMMIT");
        return r;
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
  };
}
