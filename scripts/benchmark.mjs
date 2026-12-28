// Local-only burst of authenticated game polls. No remote requests.
import { database } from "./local-db.mjs";
import { api } from "../src/api.js";
import { strict as assert } from "node:assert";
const db = database();
const players = 1000,
  now = Date.now(),
  requests = [];
const insertP = db.db.prepare(
  "INSERT INTO players(id,auth,name,avatar,active,seen,elo,season) VALUES(?,?,?,0,?,?,167,1)",
);
const insertS = db.db.prepare(
  "INSERT INTO sessions(token,owner,expires) VALUES(?,?,?)",
);
const insertG = db.db.prepare(
  "INSERT INTO games(id,w,b,mode,rated,stamp,wt,bt,rev) VALUES(?,?,?,'10+0',1,?,600000,600000,?)",
);
for (let i = 1; i <= players; i++) {
  const token =
    crypto.randomUUID().replaceAll("-", "") +
    crypto.randomUUID().replaceAll("-", "");
  const gid = "game" + Math.ceil(i / 2),
    name = "Player" + i;
  insertP.run(i, name, name, gid, now);
  insertS.run(
    Buffer.from(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)),
    ).toString("hex"),
    name,
    now + 300000,
  );
  if (i % 2 === 1) insertG.run(gid, i, i + 1, now, gid);
  requests.push(
    new Request("https://local.test/api", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        cookie: "hc_session=" + token,
      },
      body: JSON.stringify({ op: "pulse", gid, rev: gid }),
    }),
  );
}
const started = performance.now();
const batch = await Promise.all(
  requests.map(async (req) => {
    const r = await api(req, db);
    assert.equal(r.status, 200);
    assert.equal((await r.json()).unchanged, true);
    return performance.now() - started;
  }),
);
console.log({
  players,
  games: players / 2,
  localSuccessfulPolls: batch.length,
  burstMs: Math.round(performance.now() - started),
});
