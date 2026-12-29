import { requireThat } from "./auth.js";

// The deployment supplies only the verifier. No public default admin account.
export async function administer(db, me, data, verifier) {
  const key = String(data.adminKey || "");
  const hash = Array.from(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key)),
    ),
    (x) => x.toString(16).padStart(2, "0"),
  ).join("");
  requireThat(
    me?.id && verifier && hash === verifier && key.length >= 32,
    "Нет доступа. Проверь ключ администратора.",
  );
  const sql = (q, ...params) => db.prepare(q).bind(...params);
  if (data.op === "adminDelete") {
    const id = Number(data.target);
    requireThat(
      Number.isSafeInteger(id) &&
        id !== me.id &&
        String(data.confirm) === String(id),
      "Проверь ID. Свой аккаунт удалить здесь нельзя.",
    );
    const target = await sql(
      "SELECT auth FROM players WHERE id=? AND season=1 AND active IS NULL",
      id,
    ).first();
    requireThat(target, "Игрок не найден или играет партию.");
    const marker = "deleted:" + crypto.randomUUID();
    const guard =
      " AND EXISTS(SELECT 1 FROM players WHERE auth=? AND season=-1)";
    // Retain an anonymous seat so opponents can still replay completed games.
    const rows = await db.batch([
      sql(
        "UPDATE players SET auth=?,season=-1,name='Удалённый игрок',name_key=NULL,city='',avatar=0,seen=0,lastSend=0 WHERE id=? AND auth=? AND active IS NULL AND season=1",
        marker,
        id,
        target.auth,
      ),
      sql("DELETE FROM sessions WHERE owner=?" + guard, target.auth, marker),
      sql("DELETE FROM accounts WHERE owner=?" + guard, target.auth, marker),
      sql(
        "DELETE FROM queue WHERE (player=? OR target=?)" + guard,
        id,
        id,
        marker,
      ),
      sql("DELETE FROM friends WHERE (a=? OR b=?)" + guard, id, id, marker),
      sql("DELETE FROM messages WHERE (a=? OR b=?)" + guard, id, id, marker),
    ]);
    requireThat(rows[0].meta.changes, "Профиль изменился. Обнови список.");
    return { deleted: id };
  }
  const term = String(data.query || "")
    .trim()
    .normalize("NFKC")
    .toLowerCase()
    .slice(0, 100);
  const page = Math.max(0, Number(data.page) | 0);
  const where =
    " FROM players p LEFT JOIN accounts a ON a.owner=p.auth WHERE p.season=1 AND (?='' OR instr(p.name_key,?)>0 OR instr(a.login,?)>0 OR CAST(p.id AS TEXT)=?)";
  const params = [term, term, term, term];
  const [stats, list] = await db.batch([
    sql("SELECT count(*) AS total" + where, ...params),
    sql(
      "SELECT p.id,p.name,p.elo,p.seen,p.active IS NOT NULL AS playing,a.login,CASE WHEN p.auth LIKE 'google:%' THEN 'Google' WHEN p.auth LIKE 'email:%' THEN 'Email' ELSE 'Логин' END AS provider" +
        where +
        " ORDER BY p.seen DESC,p.id LIMIT 30 OFFSET ?",
      ...params,
      page * 30,
    ),
  ]);
  return { total: stats.results[0].total, players: list.results };
}
