import { administer } from "./admin.js";
import { timeoutResult, drawReason } from "./rules.js";
import { Chess } from "chess.js";

export const times = [
  "1+0",
  "1+1",
  "2+1",
  "3+0",
  "3+2",
  "5+0",
  "10+0",
  "15+10",
  "30+0",
];
const fields = "id,name,avatar,elo,wins,losses,draws,seen,city";
import { authenticate, Invalid, requireThat } from "./auth.js";
const uid = () => crypto.randomUUID();
const rand = () => crypto.getRandomValues(new Uint32Array(1))[0];

const keyForName = (value) =>
  String(value).trim().normalize("NFKC").toLowerCase();
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const playerJSON = (prefix) =>
  "json_object(" +
  fields
    .split(",")
    .map((f) => "'" + f + "'," + prefix + "." + f)
    .join(",") +
  ")";
const gameById =
  "SELECT g.*," +
  playerJSON("w") +
  " AS white," +
  playerJSON("b") +
  " AS black FROM games g JOIN players w ON g.w=w.id JOIN players b ON g.b=b.id WHERE g.id=?";
const gameSQL = gameById + " AND ? IN (g.w,g.b)";
async function handle(db, auth, data, signal, session, received) {
  const { op } = data,
    now = received;
  const sql = (query, ...args) =>
    args.length ? db.prepare(query).bind(...args) : db.prepare(query);
  const first = (...args) => sql(...args).first();
  const all = async (...args) => (await sql(...args).all()).results;
  const run = (...args) => sql(...args).run();
  const player = (id) =>
    first("SELECT " + fields + " FROM players WHERE season=1 AND id=?", id);
  if (op === "logout" || op === "cancelRegistration")
    return { me: null, contacts: [] };
  if (op === "top") {
    const start = Math.min(100000, Math.max(0, Number(data.start) | 0));
    return {
      list: await all(
        "SELECT " +
          fields +
          " FROM players WHERE season=1 ORDER BY elo DESC,id LIMIT 51 OFFSET ?",
        start,
      ),
    };
  }
  if (!auth && op === "sync") return { me: null, contacts: [] };
  requireThat(auth, "Войдите, чтобы продолжить");
  let me =
    session.me ??
    (await first(
      "SELECT " + fields + ",active,alert FROM players WHERE auth=?",
      auth,
    ));
  if (!me) {
    for (let i = 0; i < 4 && !me; i++) {
      const id = 10000000 + (rand() % 90000000);
      await run(
        "INSERT OR IGNORE INTO players(id,auth,name,avatar,seen,elo,season,name_key) VALUES(?,?,?,?,?,167,1,?)",
        id,
        auth,
        data.initialName || "Horse" + String(id).slice(-5),
        0,
        now,
        keyForName(data.initialName || "Horse" + String(id).slice(-5)),
      );
      me = await first(
        "SELECT " + fields + ",active,alert FROM players WHERE auth=?",
        auth,
      );
    }
  }
  const id = me.id,
    other = Number(data.other) || 0,
    a = Math.min(id, other),
    b = Math.max(id, other);
  const relation = () => first("SELECT * FROM friends WHERE a=? AND b=?", a, b);
  const contactQuery = () =>
    sql(
      `SELECT p.id,p.name,p.avatar,p.elo,p.city,p.seen,f.status,f.sender,m.body,m.sent,m.id AS mid,m.sender AS author,
 (SELECT count(*) FROM messages WHERE a=f.a AND b=f.b AND opened=0 AND sender=p.id) AS unread,
 q.mode,q.rated,q.invitation FROM friends f JOIN players p ON p.id=CASE WHEN f.a=? THEN f.b ELSE f.a END
 LEFT JOIN messages m ON m.id=(SELECT id FROM messages WHERE a=f.a AND b=f.b ORDER BY id DESC LIMIT 1)
 LEFT JOIN queue q ON q.player=p.id AND q.target=? AND q.stamp>?
 WHERE (f.a=? OR f.b=?) AND (f.status!='blocked' OR f.sender=?) ORDER BY m.sent DESC`,
      id,
      id,
      Date.now() - 30000,
      id,
      id,
      id,
    );

  const contactsFor = async () => (await contactQuery().all()).results;

  // Limit wall time, not just iterations. Some proxies queue writes behind
  // an outstanding read. A slow database must not multiply the wait by 30.
  const deadline = received + (op === "alerts" ? 750 : 520);
  const canWait = (interval) =>
    data.wait && Date.now() + interval <= deadline && !signal?.aborted;
  // Wait for the other player without refreshing the whole lobby on every tick.
  if (op === "sync" && data.wait && !me.active) {
    for (let i = 0; i < 29; i++) {
      if (signal?.aborted) return { unchanged: true };
      const row = await first(
        "SELECT p.active,q.stamp FROM players p LEFT JOIN queue q ON q.player=p.id WHERE p.id=?",
        id,
      );
      if (!row?.stamp || row.active || row.stamp < Date.now() - 8000) {
        me.active = row?.active;
        break;
      }
      if (i === 28 || !canWait(100)) return { unchanged: true };
      await sleep(100);
    }
  }
  if (op === "alerts") {
    // Wait on a single indexed row. Load messages and invitations only on change.
    for (let i = 0; i < (data.wait ? 25 : 1); i++) {
      if (i && !canWait(120)) break;
      if (i) await sleep(120);
      if (signal?.aborted) break;
      const v = i
        ? (await first("SELECT alert FROM players WHERE id=?", id))?.alert
        : me.alert;
      if (v !== data.after) return { alert: v, contacts: await contactsFor() };
    }
    return { unchanged: true };
  }
  function decodeGame(row) {
    requireThat(row, "Партия не найдена");
    return {
      ...row,
      moves: JSON.parse(row.moves),
      white: JSON.parse(row.white),
      black: JSON.parse(row.black),
    };
  }
  const readGame = async (gid) => decodeGame(await first(gameSQL, gid, id));
  async function present(g) {
    const { positions, ...rest } = g;
    return rest;
  }
  async function play(g, action, retry = true) {
    if (g.result) return g;
    const stamp =
      action === "pulse" || action === "sync" || action === "game"
        ? Date.now()
        : Math.max(now, g.stamp);
    const color = g.turn,
      clock = color + "t",
      left = g[clock] - Math.max(0, stamp - g.stamp),
      opp = color === "w" ? "b" : "w";
    if (left <= 0) {
      g[clock] = 0;
      g.result = timeoutResult(g.fen, color);
      g.reason = "Время вышло";
    } else if (action === "resign") {
      g.result = g.w === id ? "b" : "w";
      g.reason = "Сдача";
    } else if (action === "draw") {
      if (g.offer && g.offer !== id) {
        g.result = "d";
        g.reason = "По соглашению";
      } else g.offer = g.offer ? null : id;
    } else if (action === "decline") {
      g.offer = null;
    } else if (action === "move") {
      // Reconcile a lost acknowledgement without playing a second move.
      if (
        Number.isInteger(data.ply) &&
        data.ply >= 0 &&
        data.ply < g.moves.length &&
        g[data.ply % 2 ? "b" : "w"] === id
      )
        return g;
      requireThat(
        g[color] === id && g.moves.length === data.ply,
        "Дождитесь своего хода",
      );
      const board = new Chess(g.fen || undefined);
      const key = () => board.fen().split(" ").slice(0, 4).join(" ");
      let positions = JSON.parse(g.positions);
      if (!positions.length) positions.push(key());
      let m;
      try {
        m = board.move({
          from: data.from,
          to: data.to,
          promotion: data.promotion || "q",
        });
      } catch {}
      requireThat(m, "Так ходить нельзя");
      g.moves.push(m.san);
      g.fen = board.fen();
      g.turn = opp;
      if (m.captured || m.piece === "p") positions = [];
      positions.push(key());
      g.positions = JSON.stringify(positions);
      g[clock] = left + Number(g.mode.split("+")[1]) * 1000;
      g.stamp = stamp;
      if (g.offer !== id) g.offer = null;
      if (board.isCheckmate()) {
        g.result = color;
        g.reason = "Мат";
      } else if (
        board.isDraw() ||
        positions.filter((p) => p === key()).length >= 3
      ) {
        g.result = "d";
        g.reason = drawReason(board);
      }
    } else return g;
    const rev = uid(),
      batch = [];
    if (g.result) {
      if (action !== "move" || left <= 0) g[clock] = Math.max(0, left);
      g.stamp = stamp;
      const w = g.white,
        b = g.black;
      const score = g.result === "w" ? 1 : g.result === "d" ? 0.5 : 0;
      g.delta = g.rated
        ? Math.round(32 * (score - 1 / (1 + 10 ** ((b.elo - w.elo) / 400))))
        : 0;
      for (const c of ["w", "b"]) {
        const stat =
          g.result === "d" ? "draws" : g.result === c ? "wins" : "losses";
        const profile = c === "w" ? w : b;
        profile.elo += c === "w" ? g.delta : -g.delta;
        profile[stat]++;
        batch.push(
          sql(
            "UPDATE players SET active=NULL,elo=elo+?," +
              stat +
              "=" +
              stat +
              "+1 WHERE id=? AND active=? AND EXISTS(SELECT 1 FROM games WHERE id=? AND rev=?)",
            c === "w" ? g.delta : -g.delta,
            g[c],
            g.id,
            g.id,
            rev,
          ),
        );
      }
    }
    batch.unshift(
      sql(
        "UPDATE games SET rev=?,moves=?,fen=?,turn=?,positions=?,stamp=?,wt=?,bt=?,offer=?,result=?,reason=?,delta=? WHERE id=? AND rev=? AND result IS NULL",
        rev,
        JSON.stringify(g.moves),
        g.fen,
        g.turn,
        g.positions,
        g.stamp,
        g.wt,
        g.bt,
        g.offer,
        g.result,
        g.reason,
        g.delta,
        g.id,
        g.rev,
      ),
    );
    const result = await db.batch(batch);
    if (!result[0].meta.changes) {
      const latest = await readGame(g.id);
      if (
        !latest.result &&
        latest.moves.length === g.moves.length - 1 &&
        action === "move"
      ) {
        // A concurrent draw offer only changed the revision, not the board.
        if (retry) return play(latest, action, false);
        throw new Invalid("Позиция изменилась. Повторите ход");
      }
      return latest;
    }
    g.rev = rev;
    return g;
  }
  if (op === "pulse") {
    // One indexed watch covers the board, clock and incoming invitations/messages.
    const inbox = Number.isSafeInteger(data.after);
    const pollSQL =
      gameSQL +
      " AND (g.rev<>? OR g.result IS NOT NULL OR g.stamp+CASE g.turn WHEN 'w' THEN g.wt ELSE g.bt END<=?" +
      (inbox ? " OR CASE WHEN g.w=? THEN w.alert ELSE b.alert END<>?" : "") +
      ")";
    if (me.seen < now - 25000)
      await run("UPDATE players SET seen=? WHERE id=?", now, id);
    for (let i = 0; i < (data.wait ? 39 : 1); i++) {
      if (signal?.aborted) break;
      const changed = await first(
        pollSQL,
        String(data.gid),
        id,
        String(data.rev),
        Date.now(),
        ...(inbox ? [id, data.after] : []),
      );
      if (changed) {
        const g = decodeGame(changed);
        if (
          g.rev !== data.rev ||
          g.result ||
          g.stamp + g[g.turn + "t"] <= Date.now()
        )
          return { game: await present(await play(g, "pulse")) };
        const alert = (await first("SELECT alert FROM players WHERE id=?", id))
          ?.alert;
        return { alert, contacts: await contactsFor() };
      }
      if (i === 38 || !canWait(75)) break;
      await sleep(75);
    }
    return { unchanged: true };
  }
  if (["move", "resign", "draw", "decline", "game"].includes(op)) {
    return {
      game: await present(
        await play(
          session.game ? decodeGame(session.game) : await readGame(data.gid),
          op,
        ),
      ),
    };
  }
  if (op === "history")
    return {
      list: await all(
        "SELECT g.id,g.w,g.b,g.stamp,g.mode,g.result,g.reason,g.delta,p.name,p.avatar FROM games g JOIN players p ON p.id=CASE WHEN g.w=? THEN g.b ELSE g.w END WHERE (g.w=? OR g.b=?) AND result IS NOT NULL ORDER BY stamp DESC LIMIT 100",
        id,
        id,
        id,
      ),
    };
  if (op === "profile") {
    const name = String(data.name || "").trim();
    requireThat(
      /^[\p{L}0-9_. -]{2,20}$/u.test(name),
      "Ник — от 2 до 20 букв, цифр, пробелов или знаков _ . -",
    );
    requireThat(
      Number.isInteger(data.avatar) && data.avatar >= 0 && data.avatar < 6,
    );
    const city = String(data.city ?? me.city)
      .trim()
      .normalize("NFC")
      .replace(/\s+/g, " ");
    requireThat(
      city === "" || /^[\p{L}][\p{L} .'’-]{0,37}$/u.test(city),
      "Укажи только название города, до 38 символов",
    );
    await run(
      "UPDATE players SET name=?,avatar=?,city=?,name_key=? WHERE id=?",
      name,
      data.avatar,
      city,
      keyForName(name),
      id,
    );
    return { me: await player(id) };
  }
  if (op === "find") {
    const term = keyForName(data.query ?? "").replace(/^[@#]/, "");
    requireThat(
      term.length >= 2 && term.length <= 40,
      "Введи ID или хотя бы две буквы ника",
    );
    const number = /^\d{8}$/.test(term) ? Number(term) : 0;
    const columns =
      "p.id,p.name,p.elo,p.city,p.avatar,p.seen,f.status,f.sender";
    const base =
      "SELECT " +
      columns +
      " FROM players p LEFT JOIN friends f ON f.a=min(p.id,?) AND f.b=max(p.id,?) WHERE p.season=1 AND p.id<>? AND (f.status IS NULL OR f.status<>?) AND ";
    const args = [id, id, id, "blocked"];
    const matches = await all(
      base +
        "(p.name_key>=? AND p.name_key<?) ORDER BY p.name_key,p.id LIMIT 20",
      ...args,
      term,
      term + "\u{10ffff}",
    );
    // Names saved before the migration may contain non-ASCII characters.
    const legacy = await all(base + "p.name_key IS NULL", ...args);
    const byId = number ? await all(base + "p.id=?", ...args, number) : [];
    const list = [
      ...new Map(
        [
          ...byId,
          ...matches,
          ...legacy.filter((p) => keyForName(p.name).startsWith(term)),
        ].map((p) => [p.id, p]),
      ).values(),
    ];
    const score = (p) =>
      p.id === number ? 0 : keyForName(p.name) === term ? 1 : 2;
    return {
      list: list
        .sort((x, y) => score(x) - score(y) || x.id - y.id)
        .slice(0, 20),
    };
  }
  if (
    op === "search" ||
    op === "friend" ||
    op === "messages" ||
    op === "send"
  ) {
    requireThat(
      Number.isSafeInteger(other) && other > 0 && other !== id,
      "Введите ID другого игрока",
    );
    const p = op === "send" || op === "messages" ? true : await player(other);
    requireThat(p, "Игрок с таким ID не найден");
    if (op === "search") return { p, rel: await relation() };
    if (op === "friend") {
      const action = data.action;
      if (action === "add")
        await run(
          "INSERT OR IGNORE INTO friends VALUES(?,?,?,'pending')",
          a,
          b,
          id,
        );
      else if (action === "accept")
        await run(
          "UPDATE friends SET status='ok' WHERE a=? AND b=? AND sender=? AND status='pending'",
          a,
          b,
          other,
        );
      else if (action === "block")
        await db.batch([
          sql(
            "INSERT INTO friends VALUES(?,?,?,'blocked') ON CONFLICT(a,b) DO UPDATE SET sender=excluded.sender,status='blocked' WHERE status!='blocked'",
            a,
            b,
            id,
          ),
          sql(
            "DELETE FROM queue WHERE (player=? AND target=?) OR (target=? AND player=?)",
            a,
            b,
            a,
            b,
          ),
        ]);
      else if (action === "remove")
        await db.batch([
          sql(
            "DELETE FROM friends WHERE a=? AND b=? AND (status!='blocked' OR sender=?)",
            a,
            b,
            id,
          ),
          sql(
            "DELETE FROM queue WHERE (player=? AND target=?) OR (target=? AND player=?)",
            a,
            b,
            a,
            b,
          ),
        ]);
      else requireThat(false);
      await run(
        "UPDATE players SET alert=alert+1 WHERE id IN (?,?)",
        id,
        other,
      );
      return { rel: await relation() };
    }
    if (op === "messages" && data.wait && !data.before) {
      for (let n = 0; n < 28; n++) {
        if (n) await sleep(80);
        if (signal?.aborted) return { unchanged: true };
        const row = await first(
          "SELECT f.status,m.id,m.opened FROM friends f LEFT JOIN messages m ON m.id=(SELECT id FROM messages WHERE a=f.a AND b=f.b ORDER BY id DESC LIMIT 1) WHERE f.a=? AND f.b=?",
          a,
          b,
        );
        requireThat(row?.status === "ok", "Чат недоступен");
        if ((row.id || 0) !== data.after || (row.opened || 0) !== data.opened)
          break;
        if (n === 27 || !canWait(80)) return { unchanged: true };
      }
    }
    const batch = [sql("SELECT status FROM friends WHERE a=? AND b=?", a, b)];
    let clientId = null;
    if (op === "send") {
      // Allow a burst of five messages, then refill one slot per 350 ms.
      const interval = 350;
      clientId =
        typeof data.clientId === "string" &&
        /^[a-f0-9-]{36}$/.test(data.clientId)
          ? data.clientId
          : null;
      const body = String(data.body || "").trim();
      requireThat(
        body && body.length <= 2000,
        "Сообщение должно содержать от 1 до 2000 символов",
      );
      batch.push(
        sql(
          "INSERT OR IGNORE INTO messages(a,b,sender,body,sent,client_id) SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM players WHERE id=? AND lastSend<=?) AND EXISTS(SELECT 1 FROM friends WHERE a=? AND b=? AND status='ok')",
          a,
          b,
          id,
          body,
          now,
          clientId,
          id,
          now + 4 * interval,
          a,
          b,
        ),
        sql(
          "UPDATE players SET lastSend=max(lastSend,?)+?,alert=alert+1 WHERE id=? AND changes()=1",
          now,
          interval,
          id,
        ),
        sql(
          "UPDATE players SET alert=alert+1 WHERE id=? AND changes()=1",
          other,
        ),
      );
    }
    if (!data.before)
      batch.push(
        sql(
          "UPDATE messages SET opened=1 WHERE a=? AND b=? AND sender=? AND opened=0 AND EXISTS(SELECT 1 FROM friends WHERE a=? AND b=? AND status='ok')",
          a,
          b,
          other,
          a,
          b,
        ),
      );
    if (!data.before)
      batch.push(
        sql("UPDATE players SET alert=alert+1 WHERE id=? AND changes()>0", id),
      );
    batch.push(
      sql(
        "SELECT id,body,sent,sender,opened,client_id FROM messages WHERE a=? AND b=? AND id<? AND EXISTS(SELECT 1 FROM friends WHERE a=? AND b=? AND status='ok') ORDER BY id DESC LIMIT 50",
        a,
        b,
        Number(data.before) || Number.MAX_SAFE_INTEGER,
        a,
        b,
      ),
    );
    const r = await db.batch(batch);
    requireThat(
      r[0].results[0]?.status === "ok",
      "Сначала добавьте игрока в друзья",
    );
    const messages = r.at(-1).results;
    if (op === "send" && !r[1].meta.changes)
      requireThat(
        clientId &&
          messages.some((m) => m.sender === id && m.client_id === clientId),
        "Слишком быстро. Повторите отправку",
      );
    return { messages };
  }
  const cutoff = now - 30000;
  if (op === "queue") {
    requireThat(
      !me.active && times.includes(data.mode),
      "Уже есть активная партия",
    );
    const invitation = other ? uid() : null;
    const queued = await db.batch([
      sql(
        "UPDATE players SET alert=alert+1 WHERE id=(SELECT target FROM queue WHERE player=?) AND id<>?",
        id,
        other,
      ),
      sql(
        "INSERT OR REPLACE INTO queue(player,target,mode,rated,stamp,invitation) SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM players WHERE id=? AND active IS NULL) AND (?=0 OR EXISTS(SELECT 1 FROM friends WHERE a=? AND b=? AND status='ok'))",
        id,
        other || null,
        data.mode,
        +!!data.rated,
        now,
        invitation,
        id,
        other,
        a,
        b,
      ),
      ...(other
        ? [
            sql(
              "UPDATE players SET alert=alert+1 WHERE id=? AND changes()=1",
              other,
            ),
            contactQuery(),
          ]
        : []),
    ]);
    requireThat(
      queued[1].meta.changes,
      other ? "Сначала добавьте игрока в друзья" : "Уже есть активная партия",
    );
    if (other) {
      me.google = auth.startsWith("google:") || auth.startsWith("email:");
      return {
        me,
        game: null,
        q: {
          player: id,
          target: other,
          mode: data.mode,
          rated: +!!data.rated,
          stamp: now,
          invitation,
        },
        contacts: queued[3].results,
      };
    }
  } else if (op === "cancel")
    await db.batch([
      sql(
        "UPDATE players SET alert=alert+1 WHERE id=(SELECT target FROM queue WHERE player=?)",
        id,
      ),
      sql("DELETE FROM queue WHERE player=?", id),
    ]);
  else if (op === "reject")
    await run(
      "DELETE FROM queue WHERE player=? AND target=? AND (? IS NULL OR invitation=?)",
      other,
      id,
      data.invitation ?? null,
      data.invitation ?? null,
    );
  else requireThat(["sync", "accept"].includes(op));
  let q =
    me.active || op === "accept"
      ? null
      : await first(
          "SELECT * FROM queue WHERE player=? AND stamp>?",
          id,
          cutoff,
        );
  if (!me.active && (op === "accept" || (q && !q.target))) {
    const invite = op === "accept";
    const match = invite
      ? await first(
          "SELECT * FROM queue WHERE player=? AND target=? AND stamp>? AND EXISTS(SELECT 1 FROM friends WHERE a=? AND b=? AND status='ok')",
          other,
          id,
          cutoff,
          a,
          b,
        )
      : await first(
          "SELECT * FROM queue WHERE target IS NULL AND mode=? AND rated=? AND stamp>? AND player!=? ORDER BY stamp LIMIT 1",
          q.mode,
          q.rated,
          cutoff,
          id,
        );
    if (invite)
      requireThat(
        match && (!data.invitation || match.invitation === data.invitation),
        "Приглашение устарело",
      );
    if (match) {
      const gid = uid(),
        [whiteId, blackId] =
          rand() % 2 ? [match.player, id] : [id, match.player],
        ms = parseInt(match.mode) * 60000;
      const checks = invite
        ? "target=? AND invitation=? AND EXISTS(SELECT 1 FROM friends WHERE a=? AND b=? AND status='ok')"
        : "target IS NULL AND EXISTS(SELECT 1 FROM queue WHERE player=? AND target IS NULL AND mode=? AND rated=? AND stamp>?)";
      const r = await db.batch([
        sql(
          "INSERT INTO games (id,w,b,mode,rated,stamp,wt,bt,rev) SELECT ?,?,?,?,?,?,?,?,? WHERE (SELECT count(*) FROM players WHERE id IN (?,?) AND active IS NULL)=2 AND EXISTS(SELECT 1 FROM queue WHERE player=? AND mode=? AND rated=? AND stamp>? AND " +
            checks +
            ")",
          gid,
          whiteId,
          blackId,
          match.mode,
          match.rated,
          Date.now(),
          ms,
          ms,
          uid(),
          whiteId,
          blackId,
          match.player,
          match.mode,
          match.rated,
          cutoff,
          ...(invite
            ? [id, match.invitation, a, b]
            : [id, q.mode, q.rated, cutoff]),
        ),
        sql(
          "UPDATE players SET active=? WHERE id IN (?,?) AND EXISTS(SELECT 1 FROM games WHERE id=?)",
          gid,
          whiteId,
          blackId,
          gid,
        ),
        sql(
          "DELETE FROM queue WHERE player IN (?,?) AND EXISTS(SELECT 1 FROM games WHERE id=?)",
          whiteId,
          blackId,
          gid,
        ),
      ]);
      if (r[0].meta.changes) {
        me.active = gid;
        q = null;
      } else {
        const current = await first(
          "SELECT active FROM players WHERE id=?",
          id,
        );
        me.active = current?.active;
        if (me.active) q = null;
        else if (invite) throw new Invalid("Приглашение устарело");
      }
    }
  }
  if (q && q.stamp < now - 8000)
    await run(
      "UPDATE queue SET stamp=? WHERE player=? AND stamp=?",
      now,
      id,
      q.stamp,
    );
  if (me.seen < now - 25000)
    await run("UPDATE players SET seen=? WHERE id=?", now, id);
  let game = null,
    contacts;
  if (me.active || data.gid) {
    const [board, people] = await db.batch([
      sql(gameSQL, me.active || data.gid, id),
      contactQuery(),
    ]);
    game = await present(await play(decodeGame(board.results[0]), "sync"));
    contacts = people.results;
    if (game.result) me = { ...(await player(id)), alert: me.alert };
  } else contacts = await contactsFor();
  me.google = auth.startsWith("google:") || auth.startsWith("email:");
  return { me, game, contacts, q };
}
export async function api(request, db, auth) {
  try {
    const received = Date.now();
    const url = new URL(request.url);
    requireThat(
      request.method === "POST" &&
        request.headers.get("content-type") === "application/json" &&
        (!request.headers.get("origin") ||
          new URL(request.headers.get("origin")).host === url.host ||
          request.headers.get("origin") === "https://horstchess.netlify.app"),
    );
    requireThat(Number(request.headers.get("content-length") || 0) < 65000);
    const raw = await request.text();
    requireThat(raw.length < 15000);
    const data = JSON.parse(raw);
    requireThat(data && typeof data.op === "string");
    const headers = new Headers({ "Cache-Control": "no-store" });
    const session = {};
    if (auth === undefined)
      auth = await authenticate(request, db, data, headers, session, gameById);
    if (["adminList", "adminDelete"].includes(data.op)) {
      const trusted =
        new URL(request.url).hostname ===
        "horstchess.pastelsunbird129.chatgpt.site";
      const verifier = trusted
        ? "48fa764b055773f072dea7d30b45197e002f3169c8f55d168e20ef97a1197128"
        : "";
      return Response.json(
        {
          ...(await administer(db, session.me, data, verifier)),
          now: Date.now(),
        },
        { headers },
      );
    }
    delete data.initialName;
    if (data.op === "google" || data.op === "email") data.op = "sync";
    if (data.op === "register" || data.op === "login") {
      data.initialName = data.login.trim().normalize("NFC");
      data.op = "sync";
    }
    return Response.json(
      {
        ...(await handle(db, auth, data, request.signal, session, received)),
        received,
        now: Date.now(),
      },
      { headers },
    );
  } catch (e) {
    if (!(e instanceof Invalid)) console.error(e);
    return Response.json(
      {
        error: e instanceof Invalid ? e.message : "Не удалось выполнить запрос",
      },
      { status: e instanceof Invalid ? 400 : 500 },
    );
  }
}
