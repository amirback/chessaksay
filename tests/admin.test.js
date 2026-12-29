import { test } from "node:test";
import assert from "node:assert/strict";
import { database } from "../scripts/local-db.mjs";
import { administer } from "../src/admin.js";
import { api } from "../src/api.js";
test("admin key, safe listings, confirmation and revocation", async () => {
  const db = database();
  const adminKey = crypto.randomUUID();
  const hash = Buffer.from(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(adminKey)),
  ).toString("hex");
  const post = async (body, cookie = "") =>
    api(
      new Request("https://test/api", {
        method: "POST",
        headers: { "content-type": "application/json", cookie },
        body: JSON.stringify(body),
      }),
      db,
    );
  const user = async (login) => {
    const r = await post({
      op: "register",
      login,
      password: crypto.randomUUID(),
    });
    return { cookie: r.headers.get("set-cookie"), me: (await r.json()).me };
  };
  const a = await user("owner"),
    b = await user("other");
  const manage = (data) => administer(db, a.me, { adminKey, ...data }, hash);
  await assert.rejects(manage({ adminKey: "wrong" }));
  const found = await manage({ query: "other" });
  assert.equal(found.total, 1);
  assert.equal(found.players[0].login, "other");
  assert.doesNotMatch(
    JSON.stringify(found),
    /salt|verifier|password|auth|token/,
  );
  const del = { op: "adminDelete", target: b.me.id, confirm: String(b.me.id) };
  await assert.rejects(manage({ ...del, confirm: "no" }));
  await assert.rejects(
    manage({ ...del, target: a.me.id, confirm: String(a.me.id) }),
  );
  assert.equal((await post(del, a.cookie)).status, 400);
  await manage(del);
  assert.equal((await manage({})).total, 1);
  assert.equal((await (await post({ op: "sync" }, b.cookie)).json()).me, null);
  assert.equal(
    (await (await post({ op: "sync" }, a.cookie)).json()).me.id,
    a.me.id,
  );
});
