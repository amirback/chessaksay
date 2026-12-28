import test from "node:test";
import assert from "node:assert/strict";
import { database } from "../scripts/local-db.mjs";
import { api } from "../src/api.js";
const DB = database();
async function call(body, cookie = "", origin = "https://club.example") {
  const req = new Request("https://club.example/api", {
    method: "POST",
    headers: { cookie, "content-type": "application/json", origin },
    body: JSON.stringify(body),
  });
  const r = await api(req, DB);
  return {
    code: r.status,
    body: await r.json(),
    cookie: r.headers.get("Set-Cookie"),
  };
}
test("native registration, saved login, concurrent devices, logout and origin check", async () => {
  const credentials = { login: "Player7", password: crypto.randomUUID() };
  const a = await call({ op: "register", ...credentials });
  assert.equal(a.code, 200);
  assert.equal(a.body.me.name, "Player7");
  assert.equal(a.body.me.elo, 167);
  assert.match(a.cookie, /HttpOnly; SameSite=Lax; Secure/);
  const cookie = a.cookie.split(";")[0];
  const sync = (await call({ op: "sync" }, cookie)).body;
  assert.equal(a.body.me.id, sync.me.id);
  assert.ok(!JSON.stringify(sync).includes(credentials.password));
  assert.equal(
    (await call({ op: "register", ...credentials, login: "player7" })).code,
    400,
  );
  assert.equal(
    (await call({ op: "login", ...credentials, password: "wrong-password" }))
      .code,
    400,
  );
  assert.equal(
    (await call({ op: "logout" }, cookie, "https://elsewhere.example")).code,
    400,
  );
  const b = await call({ op: "login", ...credentials, login: "player7" });
  assert.equal(b.body.me.id, a.body.me.id);
  await call({ op: "logout" }, cookie);
  assert.equal((await call({ op: "sync" }, cookie)).body.me, null);
  assert.equal(
    (await call({ op: "sync" }, b.cookie.split(";")[0])).body.me.id,
    sync.me.id,
  );
});
test("can cancel a new registration using its password", async () => {
  const credentials = { login: "Sample9", password: crypto.randomUUID() };
  const a = await call({ op: "register", ...credentials });
  const cookie = a.cookie.split(";")[0];
  assert.equal(
    (await call({ op: "cancelRegistration", password: "incorrect" }, cookie))
      .code,
    400,
  );
  assert.equal(
    (await call({ op: "cancelRegistration", ...credentials }, cookie)).code,
    200,
  );
  assert.equal((await call({ op: "sync" }, cookie)).body.me, null);
  assert.equal((await call({ op: "login", ...credentials })).code, 400);
});
