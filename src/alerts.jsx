import React, { useRef, useState, useEffect } from "react";
import { Swords, X, ChevronRight } from "lucide-react";
import { Avatar } from "./art";
import { fmt } from "./game";

// The match and inbox have separate cursors. A message cannot supersede a move.
export function useInbox(me, request, update) {
  useEffect(() => {
    if (!me?.id || me.alert == null) return;
    let done = false,
      timer,
      watch;
    async function listen() {
      let delay = 45;
      if (!document.hidden) {
        watch = new AbortController();
        const kill = setTimeout(() => watch.abort(), 10500);
        try {
          const r = await request(
            "alerts",
            { after: me.alert, wait: true },
            watch.signal,
          );
          if (!done && r.contacts)
            update((old) =>
              old.me?.id !== me.id || old.me.alert >= r.alert
                ? old
                : {
                    ...old,
                    contacts: r.contacts,
                    me: { ...old.me, alert: r.alert },
                  },
            );
        } catch {
          delay = 2000;
        } finally {
          clearTimeout(kill);
        }
      } else delay = 800;
      if (!done) timer = setTimeout(listen, delay);
    }
    listen();
    return () => {
      done = true;
      watch?.abort();
      clearTimeout(timer);
    };
  }, [me?.id, me?.alert]);
}
export function Notices({
  me,
  contacts,
  chat,
  openChat,
  game,
  active,
  run,
  show,
  busy,
}) {
  const [items, set] = useState([]);
  const seen = useRef(new Map());
  const close = (key) => set((old) => old.filter((x) => x.key !== key));
  useEffect(() => {
    seen.current.clear();
    set([]);
  }, [me?.id]);
  useEffect(() => {
    if (!me) return;
    const now = Date.now();
    const fresh = [];
    for (const p of contacts) {
      if (p.status !== "ok") continue;
      const old = seen.current.get(p.id);
      if (p.mode && (p.invitation || p.mode) !== old?.invite)
        fresh.push({
          key: "i" + p.id,
          id: p.id,
          invite: true,
          expires: now + 15000,
        });
      if (
        p.unread &&
        p.author === p.id &&
        p.mid > (old?.mid || 0) &&
        chat?.id !== p.id
      )
        fresh.push({ key: "m" + p.id, id: p.id, expires: now + 6500 });
      seen.current.set(p.id, {
        invite: p.invitation || p.mode,
        mid: Math.max(old?.mid || 0, p.mid || 0),
      });
    }
    set((old) =>
      [
        ...fresh,
        ...old.filter(
          (t) =>
            !fresh.some((x) => x.key === t.key) &&
            contacts.some(
              (p) =>
                p.id === t.id &&
                p.status === "ok" &&
                (t.invite
                  ? p.mode
                  : p.unread && p.author === p.id && chat?.id !== t.id),
            ),
        ),
      ].slice(0, 2),
    );
  }, [contacts, chat?.id, me?.id]);
  useEffect(() => {
    if (!items.length) return;
    const t = setTimeout(
      () => set((old) => old.filter((x) => x.expires > Date.now())),
      Math.max(1, Math.min(...items.map((x) => x.expires)) - Date.now()),
    );
    return () => clearTimeout(t);
  }, [items]);
  return (
    <div className="notices" aria-live="polite">
      {items.map(({ key, id, invite }) => {
        const p = contacts.find((c) => c.id === id && c.status === "ok");
        if (!p) return null;
        return (
          <div className={"notice" + (invite ? " challenge" : "")} key={key}>
            <button
              className="peek"
              onClick={() => {
                close(key);
                invite ? show("friends") : openChat(p);
              }}
            >
              <span className="avatar">
                <Avatar n={p.avatar} />
              </span>
              <span className="preview">
                <b>{p.name}</b>
                <span>
                  {invite
                    ? "Вызов · " +
                      fmt(p.mode) +
                      (p.rated ? " · Рейтинг" : " · Без рейтинга")
                    : p.body}
                </span>
              </span>
              {(!invite || active) && <ChevronRight />}
            </button>
            {invite && !active && (
              <button
                className="mini"
                disabled={busy}
                onClick={() => {
                  close(key);
                  show("");
                  run("accept", { other: id });
                }}
              >
                <Swords />
                Принять
              </button>
            )}
            <button
              className="dismiss"
              aria-label={invite ? "Отклонить вызов" : "Скрыть уведомление"}
              disabled={invite && busy}
              onClick={() => {
                close(key);
                if (invite) run("reject", { other: id });
              }}
            >
              <X />
            </button>
          </div>
        );
      })}
    </div>
  );
}
