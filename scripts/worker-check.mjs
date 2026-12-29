import { Miniflare } from "miniflare";
import { readFileSync, readdirSync } from "node:fs";
import assert from "node:assert/strict";
const worker = new Miniflare({
  modules: true,
  scriptPath: "dist/server/index.js",
  d1Databases: ["DB"],
  compatibilityDate: "2026-04-01",
  cf: false,
});
try {
  const db = await worker.getD1Database("DB");
  for (const file of readdirSync("drizzle")
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    const sql = readFileSync("drizzle/" + file, "utf8");
    for (const statement of sql.split("--> statement-breakpoint"))
      await db.prepare(statement.trim()).run();
  }
  function client(login) {
    const password = crypto.randomUUID();
    let cookie = "";
    return async (op, params = {}) => {
      const r = await worker.dispatchFetch("https://localhost/api", {
        method: "POST",
        headers: {
          cookie,
          "content-type": "application/json",
          origin: "https://localhost",
        },
        body: JSON.stringify({
          op,
          ...(["login", "register", "cancelRegistration"].includes(op)
            ? { login, password }
            : {}),
          ...params,
        }),
      });
      const data = await r.json();
      assert.equal(r.status, 200, JSON.stringify(data.error));
      if (r.headers.has("Set-Cookie"))
        cookie = r.headers.get("Set-Cookie").split(";")[0];
      return data;
    };
  }
  const a = client("Fox"),
    b = client("Tiger");
  const fox = (await a("register")).me,
    tiger = (await b("register")).me;
  assert.equal(fox.elo, 167);
  assert.equal((await b("find", { query: "FO" })).list[0].id, fox.id);
  assert.equal((await a("sync")).me.id, fox.id);
  await a("logout");
  assert.equal((await a("sync")).me, null);
  assert.equal((await a("login")).me.id, fox.id);
  await a("friend", { other: tiger.id, action: "add" });
  await b("friend", { other: fox.id, action: "accept" });
  const cursor = (await b("sync")).me.alert;
  await a("send", { other: tiger.id, body: "Шах!" });
  const notice = await b("alerts", { after: cursor });
  assert.equal(notice.contacts[0].body, "Шах!");
  assert.equal(
    (await b("messages", { other: fox.id })).messages[0].body,
    "Шах!",
  );
  await a("queue", { mode: "3+2", rated: true, other: tiger.id });
  assert.equal(
    (await b("alerts", { after: notice.alert })).contacts[0].mode,
    "3+2",
  );
  const g = (await b("accept", { other: fox.id })).game;
  const [white, black] = g.w === fox.id ? [a, b] : [b, a];
  assert.equal(
    (await white("pulse", { gid: g.id, rev: g.rev })).unchanged,
    true,
  );
  await white("move", { gid: g.id, from: "e2", to: "e4", ply: 0 });
  assert.equal(
    (await black("pulse", { gid: g.id, rev: g.rev })).game.moves[0],
    "e4",
  );
  await black("resign", { gid: g.id });
  assert.equal((await white("sync")).me.elo, 183);
  assert.equal((await black("sync")).me.elo, 151);
  assert.equal((await a("top")).list[0].elo, 183);
  const extra = client("Spare");
  await extra("register");
  await extra("cancelRegistration");
  assert.equal((await extra("sync")).me, null);
  console.log(
    "Worker with local D1: registration, returning login, chat, match, moves, Elo, deletion passed",
  );
} finally {
  await worker.dispose();
}
