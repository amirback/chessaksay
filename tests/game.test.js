import test from "node:test";
import assert from "node:assert/strict";
import { api } from "../src/api.js";
import { database } from "../scripts/local-db.mjs";
import { bestMove, position } from "../src/game.js";
const db = database();
async function call(key, op, data = {}, status = 200) {
  const r = await api(
    new Request("https://test/api", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ op, ...data }),
    }),
    db,
    key,
  );
  const response = await r.json();
  assert.equal(r.status, status, JSON.stringify(response).slice(0, 260));
  return response;
}
const alice = (await call("A", "sync")).me.id,
  bob = (await call("B", "sync")).me.id;
test("authentication, requests, privacy, messages", async () => {
  assert.equal((await call(null, "sync")).me, null);
  await call(null, "profile", {}, 400);
  await call("A", "profile", { name: "Лиса", avatar: 3 });
  assert.equal((await call("B", "search", { other: alice })).p.name, "Лиса");
  await call("A", "friend", { other: bob, action: "add" });
  await call("A", "friend", { other: bob, action: "accept" });
  await call("A", "send", { other: bob, body: "hi" }, 400);
  await call("B", "friend", { other: alice, action: "accept" });
  await call("A", "send", { other: bob, body: "Привет" });
  assert.equal((await call("B", "sync")).contacts[0].unread, 1);
  await call("C", "messages", { other: bob }, 400);
  assert.equal(
    (await call("B", "messages", { other: alice })).messages[0].body,
    "Привет",
  );
  assert.equal(
    (await call("A", "messages", { other: bob })).messages[0].opened,
    1,
  );
});
test("challenge, illegal moves, mate, once-only Elo, history", async () => {
  await call("A", "queue", { other: bob, mode: "3+2", rated: true });
  assert.equal((await call("B", "sync")).contacts[0].mode, "3+2");
  const { game } = await call("B", "accept", { other: alice });
  const [w, b] = game.w === alice ? ["A", "B"] : ["B", "A"],
    gid = game.id;
  await call("C", "game", { gid }, 400);
  await call(b, "move", { gid, from: "e7", to: "e5", ply: 0 }, 400);
  await call(w, "move", { gid, from: "e2", to: "e7", ply: 0 }, 400);
  let ply = 0;
  for (const m of ["f2f3", "e7e5", "g2g4", "d8h4"]) {
    const args = { from: m.slice(0, 2), to: m.slice(2), ply, gid };
    const r = await call(ply % 2 ? b : w, "move", args);
    if (ply === 0) assert.ok(r.game.wt > 180000);
    if (ply === 3) {
      assert.equal(r.game.result, "b");
      await call(b, "move", args);
    }
    ply++;
  }
  const loser = await call(w, "sync", { gid });
  assert.equal(loser.me.elo, 151);
  assert.equal(loser.game.reason, "Мат");
  assert.equal((await call(b, "sync")).me.elo, 183);
  assert.equal((await call(w, "history")).list.length, 1);
});
test("matchmaking, draw agreement, timeout and block", async () => {
  const params = { mode: "1+0", rated: false };
  await call("A", "queue", params);
  const { game } = await call("B", "queue", params);
  const gid = game.id;
  assert.equal((await call("A", "sync")).game.id, gid);
  await call("A", "draw", { gid });
  assert.equal((await call("B", "draw", { gid })).game.result, "d");
  await call("B", "queue", params);
  const next = (await call("A", "queue", params)).game;
  db.db.prepare("UPDATE games SET stamp=0 WHERE id=?").run(next.id);
  assert.equal((await call("B", "sync")).game.result, "b");
  await call("B", "friend", { other: alice, action: "block" });
  await call("A", "send", { other: bob, body: "x" }, 400);
});
test("indexed leaderboard for 1503 profiles", async () => {
  const insert = db.db.prepare(
    "INSERT INTO players(id,auth,name,avatar,elo,season) VALUES(?,?,?,0,?,1)",
  );
  for (let i = 1; i <= 1500; i++)
    insert.run(i, "auth" + i, "player" + i, 900 + i);
  const list = (await call(null, "top")).list;
  assert.equal(list[0].elo, 2400);
  assert.equal((await call(null, "top", { start: 1500 })).list.length, 3);
  assert.match(
    db.db
      .prepare(
        "EXPLAIN QUERY PLAN SELECT id,elo FROM players WHERE season=1 ORDER BY elo DESC,id LIMIT 51",
      )
      .get().detail,
    /ranking/,
  );
});
test("bot plays legal replies at all levels", () => {
  for (const level of [0, 1, 2]) {
    const board = position(["e4"]);
    assert.ok(board.move(bestMove(board, level)));
  }
});

test("find nickname prefixes, duplicate names, ID and blocking", async () => {
  const x = (await call("fox", "sync")).me.id;
  const y = (await call("fox2", "sync")).me.id;
  for (const name of ["fox", "fox2"])
    await call(name, "profile", { name: "Рыцарь", avatar: 2 });
  const find = async (query) => (await call("C", "find", { query })).list;
  assert.equal((await find("@рЫц")).length, 2);
  assert.equal((await find("#" + x))[0].id, x);
  await call("fox", "friend", {
    other: (await call("C", "sync")).me.id,
    action: "block",
  });
  assert.deepEqual(
    (await find("рыцарь")).map((p) => p.id),
    [y],
  );
  await call("fox2", "profile", { name: "ChessClub", avatar: 1 });
  assert.equal((await find("chess"))[0].id, y);
  assert.equal((await find("рыцарь")).length, 0);
});
test("a waiting chat and game both wake up when data changes", async () => {
  const a = (await call("fire", "sync")).me.id,
    b = (await call("ice", "sync")).me.id;
  await call("fire", "friend", { other: b, action: "add" });
  await call("ice", "friend", { other: a, action: "accept" });
  const watch = call("ice", "messages", {
    other: a,
    wait: true,
    after: 0,
    opened: 0,
  });
  const msg = { clientId: crypto.randomUUID(), other: b, body: "Время!" };
  await new Promise((resolve) => setTimeout(resolve, 30));
  await call("fire", "send", msg);
  await call("fire", "send", msg);
  assert.equal((await watch).messages.length, 1);
  await call("fire", "queue", { other: b, mode: "5+0", rated: true });
  const { game } = await call("ice", "accept", { other: a });
  const [white, black] = game.w === a ? ["fire", "ice"] : ["ice", "fire"];
  const pulse = call(black, "pulse", {
    gid: game.id,
    rev: game.rev,
    wait: true,
  });
  await new Promise((resolve) => setTimeout(resolve, 30));
  await call(white, "move", { gid: game.id, ply: 0, from: "e2", to: "e4" });
  assert.deepEqual((await pulse).game.moves, ["e4"]);
});

test("a committed move returns its current revision and retries cannot move twice", async () => {
  const user = (await call("fast1", "sync")).me.id;
  await call("fast1", "queue", { mode: "3+0" });
  const waiting = call("fast1", "sync", { wait: true });
  const { game: g } = await call("fast2", "queue", { mode: "3+0" });
  assert.equal((await waiting).game.id, g.id);
  const [w, b] = g.w === user ? ["fast1", "fast2"] : ["fast2", "fast1"];
  const payload = { gid: g.id, from: "e2", to: "e4", ply: 0 };
  const { game: next } = await call(w, "move", payload);
  assert.notEqual(next.rev, g.rev);
  assert.equal(
    (await call(w, "pulse", { gid: g.id, rev: next.rev })).unchanged,
    true,
  );
  assert.equal((await call(w, "move", payload)).game.rev, next.rev);
  const { game: other } = await call(b, "move", {
    gid: g.id,
    from: "e7",
    to: "e5",
    ply: 1,
  });
  assert.deepEqual((await call(w, "move", payload)).game.moves, ["e4", "e5"]);
  const { game: offer } = await call(w, "draw", { gid: g.id });
  assert.notEqual(offer.rev, other.rev);
  assert.equal(
    (await call(b, "pulse", { gid: g.id, rev: other.rev })).game.offer,
    g.w,
  );
  await call(w, "resign", { gid: g.id });
});
test("chat bursts, duplicate sends, stale invitations, read badges and in-game alerts", async () => {
  const a = (await call("teamA", "sync")).me.id,
    b = (await call("teamB", "sync")).me.id;
  await call("teamA", "friend", { other: b, action: "add" });
  await call("teamB", "friend", { other: a, action: "accept" });
  const offer = async () =>
    (await call("teamA", "queue", { other: b, mode: "5+0" })).q.invitation;
  const old = await offer(),
    fresh = await offer();
  await call("teamB", "reject", { other: a, invitation: old });
  await call("teamB", "accept", { other: a, invitation: old }, 400);
  const { game: g, me } = await call("teamB", "accept", {
    other: a,
    invitation: fresh,
  });
  const pulse = { gid: g.id, rev: g.rev, after: me.alert, wait: true };
  const waiting = call("teamB", "pulse", pulse);
  const sent = Array.from({ length: 5 }, (_, i) => ({
    other: b,
    body: "Ход " + i,
    clientId: crypto.randomUUID(),
  }));
  for (const m of sent) await call("teamA", "send", m);
  await call("teamA", "send", sent[2]);
  assert.ok((await waiting).contacts[0].unread > 0);
  const before = await call("teamB", "sync");
  assert.equal(before.contacts[0].unread, 5);
  const read = await call("teamB", "messages", { other: a });
  assert.deepEqual(
    read.messages.map((m) => m.body).reverse(),
    sent.map((m) => m.body),
  );
  const after = await call("teamB", "pulse", {
    ...pulse,
    after: before.me.alert,
  });
  assert.equal(after.contacts[0].unread, 0);
  await call("teamB", "resign", { gid: g.id });
  await offer();
  await call("teamB", "friend", { other: a, action: "block" });
  assert.equal((await call("teamA", "sync")).q, undefined);
  await call("teamA", "friend", { other: b, action: "block" });
  await call("teamA", "friend", { other: b, action: "remove" });
  await call("teamA", "send", sent[0], 400);
});
test("local clock expiration precedes increment and recognizes an opponent with only a king", async () => {
  const { localMove } = await import("../src/game.js");
  const fen = "7k/8/8/8/8/8/4P3/4K3 w - - 0 1";
  const args = {
    fen,
    local: true,
    turn: "w",
    stamp: Date.now() - 1000,
    mode: "3+2",
    wt: 10,
    moves: [],
  };
  const g = localMove(args, { from: "e2", to: "e4" });
  assert.equal(g.result, "d");
  assert.equal(g.wt, 0);
  assert.equal(g.moves.length, 0);
});

test("idle watches release the connection promptly even without changes", async () => {
  const me = (await call("quiet", "sync")).me;
  const before = Date.now();
  const response = await call("quiet", "alerts", {
    wait: true,
    after: me.alert,
  });
  assert.ok(response.unchanged);
  assert.ok(Date.now() - before < 1500);
});
