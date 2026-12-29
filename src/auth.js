const encoder = new TextEncoder();
const hex = (buf) =>
  Array.from(new Uint8Array(buf), (v) => v.toString(16).padStart(2, "0")).join(
    "",
  );
const random = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const digest = async (value) =>
  hex(await crypto.subtle.digest("SHA-256", encoder.encode(value)));
const cookie = "hc_session";
const lifetime = 60 * 60 * 24 * 30;
export class Invalid extends Error {}
export function requireThat(ok, message = "Недопустимое действие") {
  if (!ok) throw new Invalid(message);
}
async function verifier(password, salt) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  // Workers WebCrypto limits PBKDF2 to 100,000 iterations per invocation.
  return hex(
    await crypto.subtle.deriveBits(
      {
        name: "PBKDF2",
        hash: "SHA-256",
        salt: encoder.encode(salt),
        iterations: 100000,
      },
      key,
      256,
    ),
  );
}
async function rate(db, scope, n, seconds) {
  const now = Date.now();
  const r = await db
    .prepare(
      `INSERT INTO limits(scope,counter,expires) VALUES(?,1,?)
 ON CONFLICT(scope) DO UPDATE SET
 counter=CASE WHEN expires<=? THEN 1 ELSE counter+1 END,
 expires=CASE WHEN expires<=? THEN excluded.expires ELSE expires END
 RETURNING counter`,
    )
    .bind(scope, now + seconds * 1000, now, now)
    .first();
  requireThat(r.counter <= n, "Слишком много попыток. Попробуйте позже.");
}
export async function authenticate(req, db, data, headers, session, gameSQL) {
  const { op } = data;
  const now = Date.now();
  const raw = req.headers
    .get("cookie")
    ?.match(/(?:^|;\s*)hc_session=([a-f0-9]{64})(?:;|$)/)?.[1];
  const token = raw ? await digest(raw) : null;
  const setCookie = (value, age) =>
    headers.set(
      "Set-Cookie",
      cookie +
        "=" +
        value +
        "; Max-Age=" +
        age +
        "; Path=/; HttpOnly; SameSite=Lax" +
        (new URL(req.url).protocol === "https:" ? "; Secure" : ""),
    );
  async function issue(owner) {
    const secret = random();
    await db.batch([
      db
        .prepare("INSERT INTO sessions VALUES(?,?,?)")
        .bind(await digest(secret), owner, now + lifetime * 1000),
      db
        .prepare(
          "DELETE FROM sessions WHERE token IN (SELECT token FROM sessions WHERE expires<=? LIMIT 50)",
        )
        .bind(now),
      db
        .prepare(
          "DELETE FROM limits WHERE scope IN (SELECT scope FROM limits WHERE expires<=? LIMIT 50)",
        )
        .bind(now),
    ]);
    setCookie(secret, lifetime);
    return owner;
  }
  if (op === "google" || op === "email") {
    // Use the fixed tenant's Identity user endpoint to authenticate the
    // browser session. Never trust an email, display name or client JWT payload.
    const jwt = typeof data.access === "string" ? data.access : "";
    const invalid = "Не удалось подтвердить вход";
    requireThat(/^[a-zA-Z0-9_.-]{32,8192}$/.test(jwt), invalid);
    const ip = req.headers.get("cf-connecting-ip");
    if (ip) await rate(db, "google:" + (await digest(ip)), 60, 600);
    const res = await fetch(
      "https://horstchess.netlify.app/.netlify/identity/user",
      {
        headers: { Authorization: "Bearer " + jwt },
        redirect: "error",
        signal: AbortSignal.timeout(7000),
      },
    );
    requireThat(
      res.ok && res.headers.get("content-type")?.includes("application/json"),
      invalid,
    );
    const user = await res.json();
    requireThat(
      user.app_metadata?.provider === op &&
        (op !== "email" || !!user.confirmed_at) &&
        typeof user.id === "string" &&
        /^[a-f0-9-]{36}$/i.test(user.id),
      invalid,
    );
    return issue(op + ":" + user.id);
  }
  if (op === "cancelRegistration") {
    requireThat(
      token && typeof data.password === "string" && data.password.length <= 128,
    );
    const a = await db
      .prepare(
        "SELECT a.owner,a.salt,a.verifier FROM accounts a JOIN sessions s ON a.owner=s.owner WHERE s.token=? AND s.expires>?",
      )
      .bind(token, now)
      .first();
    requireThat(a);
    await rate(db, "cancel:" + a.owner, 6, 600);
    requireThat(
      (await verifier(data.password, a.salt)) === a.verifier,
      "Неверный пароль",
    );
    const results = await db.batch([
      db
        .prepare(
          `DELETE FROM players WHERE auth=? AND active IS NULL AND wins+losses+draws=0
    AND NOT EXISTS (SELECT 1 FROM friends WHERE a=players.id OR b=players.id)
    AND NOT EXISTS (SELECT 1 FROM messages WHERE a=players.id OR b=players.id)
    AND NOT EXISTS (SELECT 1 FROM queue WHERE player=players.id OR target=players.id)`,
        )
        .bind(a.owner),
      db
        .prepare(
          "DELETE FROM sessions WHERE owner=? AND NOT EXISTS(SELECT 1 FROM players WHERE auth=?)",
        )
        .bind(a.owner, a.owner),
      db
        .prepare(
          "DELETE FROM accounts WHERE owner=? AND NOT EXISTS(SELECT 1 FROM players WHERE auth=?)",
        )
        .bind(a.owner, a.owner),
    ]);
    requireThat(
      results[0].meta.changes,
      "Отменить регистрацию можно до первой партии, переписки или заявки.",
    );
    setCookie("", 0);
    return null;
  }
  if (op === "logout") {
    if (token)
      await db.prepare("DELETE FROM sessions WHERE token=?").bind(token).run();
    setCookie("", 0);
    return null;
  }
  if (op === "register" || op === "login") {
    const name = String(data.login || "")
      .trim()
      .normalize("NFC");
    const login = name.toLowerCase();
    requireThat(
      /^[\p{L}0-9_.-]{3,20}$/u.test(name),
      "Логин — от 3 до 20 букв, цифр или знаков _ . -",
    );
    requireThat(
      typeof data.password === "string" &&
        data.password.length >= 10 &&
        data.password.length <= 128,
      "Пароль — от 10 до 128 символов",
    );
    const ip = req.headers.get("cf-connecting-ip");
    if (ip)
      await rate(
        db,
        op + ":" + (await digest(ip)),
        op === "login" ? 60 : 15,
        600,
      );
    await rate(db, "account:" + login, 12, 300);
    const account = await db
      .prepare("SELECT owner,salt,verifier FROM accounts WHERE login=?")
      .bind(login)
      .first();
    const salt = account?.salt || random();
    const hash = await verifier(data.password, salt);
    let owner;
    if (op === "register") {
      requireThat(!account, "Этот логин уже занят");
      owner = "user:" + crypto.randomUUID();
      const created = await db
        .prepare(
          "INSERT OR IGNORE INTO accounts(login,owner,salt,verifier,created) VALUES(?,?,?,?,?)",
        )
        .bind(login, owner, salt, hash, now)
        .run();
      requireThat(created.meta.changes, "Этот логин уже занят");
    } else {
      requireThat(
        account && account.verifier === hash,
        "Неверный логин или пароль",
      );
      owner = account.owner;
    }
    return issue(owner);
  }
  if (!token || op === "top") return null;
  const lookup = db
    .prepare(
      `SELECT s.owner,p.id,p.name,p.avatar,p.elo,p.wins,p.losses,p.draws,p.seen,p.city,p.active,p.alert
   FROM sessions s JOIN players p ON p.auth=s.owner WHERE s.token=? AND s.expires>?`,
    )
    .bind(token, now);
  let match;
  if (
    gameSQL &&
    ["move", "resign", "draw", "decline", "game"].includes(op) &&
    typeof data.gid === "string"
  ) {
    // Fetch the authenticated user's game in the same database round trip.
    const owner =
      "(SELECT p.id FROM sessions s JOIN players p ON p.auth=s.owner WHERE s.token=? AND s.expires>?)";
    const query = gameSQL + " AND " + owner + " IN (g.w,g.b)";
    const [login, board] = await db.batch([
      lookup,
      db.prepare(query).bind(data.gid, token, now),
    ]);
    match = login.results[0];
    if (match) {
      requireThat(board.results[0], "Партия не найдена");
      session.game = board.results[0];
    }
  } else match = await lookup.first();
  if (!match) return null;
  const { owner, ...me } = match;
  session.me = me;
  return owner;
}
