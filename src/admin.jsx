import React, { useState } from "react";
export default function Admin({ me, request, fail, message }) {
  const [key, setKey] = useState(""),
    [query, type] = useState(""),
    [list, set] = useState(null),
    [target, pick] = useState(null),
    [busy, wait] = useState(false);
  async function load(page = 0, confirm) {
    if (busy) return;
    wait(true);
    try {
      if (confirm) {
        await request("adminDelete", {
          target: target.id,
          confirm,
          adminKey: key,
        });
        message("Профиль удалён");
        pick(null);
      }
      const r = await request("adminList", { query, page, adminKey: key });
      set({ ...r, page });
    } catch (e) {
      fail(e);
    } finally {
      wait(false);
    }
  }
  if (!list)
    return (
      <form
        className="adminForm"
        onSubmit={(e) => {
          e.preventDefault();
          load();
        }}
      >
        <p>
          Вход для владельца · {me.name} · ID {me.id}
        </p>
        <label>
          Ключ администратора
          <input
            type="password"
            autoComplete="off"
            required
            value={key}
            onChange={(e) => setKey(e.target.value.trim())}
          />
        </label>
        <button className="primary" disabled={busy}>
          Открыть управление
        </button>
      </form>
    );
  if (target)
    return (
      <form
        className="adminForm"
        onSubmit={(e) => {
          e.preventDefault();
          load(0, e.target.elements.confirm.value);
        }}
      >
        <h3>Удалить профиль {target.name}?</h3>
        <p>
          Игровой аккаунт, переписки и связи с друзьями будут удалены
          безвозвратно. Завершённые партии останутся анонимными. Внешний аккаунт
          Google или почты сохранится.
        </p>
        <label>
          Для подтверждения введи ID {target.id}
          <input
            required
            name="confirm"
            pattern={String(target.id)}
            inputMode="numeric"
            autoComplete="off"
          />
        </label>
        <button disabled={busy} className="secondary red">
          Удалить навсегда
        </button>
        <button type="button" disabled={busy} onClick={() => pick(null)}>
          Отмена
        </button>
      </form>
    );
  return (
    <>
      <form
        className="search"
        onSubmit={(e) => {
          e.preventDefault();
          load();
        }}
      >
        <input
          placeholder="Ник, логин или ID"
          value={query}
          onChange={(e) => type(e.target.value)}
        />
        <button disabled={busy} className="mini">
          Найти
        </button>
      </form>
      <div className="row">
        <b>Игроков · {list.total}</b>
        <button
          onClick={() => {
            set(null);
            setKey("");
          }}
        >
          Закрыть доступ
        </button>
      </div>
      {list.players.map((p) => (
        <div className="person" key={p.id}>
          <div className="grow">
            <b>
              {p.name} · {p.elo} Эло
            </b>
            <small>
              ID {p.id} · {p.login ? "Логин " + p.login : p.provider}
            </small>
          </div>
          {p.id === me.id ? (
            <small>Это ты</small>
          ) : p.playing ? (
            <small>В партии</small>
          ) : (
            <button disabled={busy} className="red" onClick={() => pick(p)}>
              Удалить
            </button>
          )}
        </div>
      ))}
      <div className="row">
        <button
          disabled={!list.page || busy}
          onClick={() => load(list.page - 1)}
        >
          Назад
        </button>
        <span>{list.page + 1}</span>
        <button
          disabled={(list.page + 1) * 30 >= list.total || busy}
          onClick={() => load(list.page + 1)}
        >
          Дальше
        </button>
      </div>
    </>
  );
}
