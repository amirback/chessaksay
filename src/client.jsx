import { watchVisible } from "./watch";
import Admin from "./admin";
import { library, trackURL } from "./music";
import { timeoutResult } from "./rules";
import { viewPosition } from "./game";
const pages = ["friends", "chats", "history", "top", "admin"];
const currentPage = () => pages.find((p) => location.hash === "#" + p) || "";
import { Lobby, Sky } from "./lobby";
import { Notices, useInbox } from "./alerts";
import { GoogleButton, finishGoogle, callback, emailAuth } from "./identity";
import React, { useState as state, useRef, useMemo, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  Swords,
  MapPin,
  MessageCircle,
  Users,
  Trophy,
  History,
  Settings,
  Volume2,
  VolumeX,
  Globe2,
  Bot,
  UserRound,
  Clock3,
  Timer,
  Zap,
  Flame,
  ChartNoAxesColumn,
  UserRoundPlus,
  RefreshCw,
  X,
  Flag,
  Handshake,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  LogIn,
  Copy,
  Search,
  Check,
  CheckCheck,
  Send,
  Smile,
  Music2,
  ChevronDown,
  AudioLines,
  Trash2,
  Ban,
  Gamepad2,
  LoaderCircle,
  CircleHelp,
  Headphones,
  Medal,
  CheckCircle2,
  ChessKnight,
} from "lucide-react";
import { Logo, Avatar } from "./art";
import Board from "./board";
import { modes, fmt, timeText, position, localMove, bestMove } from "./game";
const guest = { name: "Гость", avatar: 0, elo: 167 };
const menu = [
  ["play", "Играть", Swords],
  ["friends", "Друзья", Users],
  ["chats", "Чаты", MessageCircle],
  ["top", "Рейтинг", Trophy],
  ["history", "История", History],
];
const levels = ["Новичок", "Любитель", "Эксперт"];
const title = {
  ...Object.fromEntries(menu.map((m) => [m[0], m[1]])),
  profile: "Мой профиль",
  settings: "Настройки",
  admin: "Управление игроками",
  invite: "Вызвать друга",
  login: "Аккаунт HorstChess",

  confirm: "Сдаться?",
  home: "Выйти в меню?",
  info: "Рейтинговая партия",
  result: "Партия завершена",
};
// Estimate clock skew from the fastest sample, excluding server-side long polling.
let offset = 0,
  bestRTT = Infinity,
  sampleTime = 0;
async function request(op, body = {}, signal) {
  const start = Date.now();
  const res = await fetch("/api", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ op, ...body }),
    signal: signal || AbortSignal.timeout?.(12000),
  });
  if (!res.headers.get("Content-Type")?.includes("application/json"))
    throw Error("Сервер недоступен");
  const data = await res.json();
  if (!res.ok) throw Error(data.error);
  const end = Date.now();
  const rtt = Math.max(
    0,
    end - start - Math.max(0, data.now - (data.received ?? data.now)),
  );
  if (rtt <= bestRTT || end - sampleTime > 30000 || end < sampleTime) {
    offset = data.now + rtt / 2 - end;
    bestRTT = rtt;
    sampleTime = end;
  }
  return data;
}
function setting(key, value) {
  const [v, set] = state(() => {
    try {
      return JSON.parse(localStorage.getItem(key) ?? "null") ?? value;
    } catch {
      return value;
    }
  });
  return [
    v,
    (next) => {
      set(next);
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {}
    },
  ];
}
function Switch({ v, set, children }) {
  return (
    <button
      className="toggle row"
      role="switch"
      aria-checked={v}
      onClick={() => set(!v)}
    >
      {children}
      <i className={"switch " + (v ? "on" : "")} />
    </button>
  );
}
function Online({ p }) {
  return (
    <small className={Date.now() + offset - p.seen < 40000 ? "lime" : ""}>
      {Date.now() + offset - p.seen < 40000 ? "В сети" : "Не в сети"}
    </small>
  );
}
const Pic = ({ p }) => (
  <span className="avatar">{p ? <Avatar n={p.avatar} /> : <UserRound />}</span>
);
function Player({ p, t, active, bot, open, own, stamp, real }) {
  // A clock tick should not rebuild the board, move list, dialog or chat.
  const [, redraw] = state(0);
  const left = active
    ? t - Math.max(0, Date.now() + (real ? offset : 0) - stamp)
    : t;
  useEffect(() => {
    if (!active || left <= 0) return;
    const timer = setTimeout(
      () => redraw((n) => n + 1),
      Math.ceil(left % 1000 || 1000) + 1,
    );
    return () => clearTimeout(timer);
  }, [active, left]);
  return (
    <div className="player row">
      <button className="identity" onClick={open} disabled={!open}>
        <span className="portrait">
          {bot ? (
            <span className="avatar">
              <Bot />
            </span>
          ) : (
            <Pic p={p} />
          )}{" "}
          {own && p.id && <i />}
        </span>
        <b>{p?.name || "Соперник"}</b>
        {p?.elo != null && <span className="elo">{p.elo}</span>}
      </button>
      <div
        className={
          "timer " + (active ? "running " : "") + (left < 20000 ? "danger" : "")
        }
      >
        <Clock3 />
        {timeText(left)}
      </div>
    </div>
  );
}
let soundContext;
function clickSound() {
  try {
    const ctx = (soundContext ??= new AudioContext()),
      n = ctx.createBuffer(1, ctx.sampleRate * 0.08, ctx.sampleRate),
      samples = n.getChannelData(0);
    for (let i = 0; i < samples.length; i++)
      samples[i] = (Math.random() - 0.5) * Math.exp(-i / 400) * 0.55;
    const src = ctx.createBufferSource(),
      f = ctx.createBiquadFilter();
    f.frequency.value = 1400;
    src.buffer = n;
    src.connect(f).connect(ctx.destination);
    src.start();
  } catch {}
}
const errorText = (e) =>
  e instanceof TypeError || e.name === "TimeoutError"
    ? "Проверьте подключение к сети"
    : e.message;
function App() {
  const [splash, showSplash] = state(true),
    [session, update] = state({ contacts: [], me: null }),
    [offline, setOffline] = state(false);
  const [mode, pick] = setting("mode", "10+0"),
    [rated, rate] = setting("rated", true),
    [level, setLevel] = setting("level", 1);
  const [setup, configure] = state(false);
  const [logging, loginPending] = state(callback);
  const [kind, choose] = state(0),
    bot = kind === 2,
    [game, setGame] = state(null),
    [index, review] = state(null),
    [flip, rotate] = state(false);
  const [music, switchMusic] = setting("arenaMusic", true);
  const [track, setTrack] = state(null);
  const [trackStatus, status] = state("");
  const selectedTrack = useRef(false);
  useEffect(() => {
    library("load")
      .then((file) => {
        if (file && !selectedTrack.current) {
          setTrack({ ...trackURL(file), stored: true });
          status("Сохранено на устройстве");
        }
      })
      .catch(() => {});
  }, []);
  function selectSong(file) {
    if (file && !file.size) {
      message("Файл пуст");
      return;
    }
    selectedTrack.current = true;
    if (!file) library("clear").catch(() => {});
    const next = file ? trackURL(file) : null;
    status(file ? "Открываем трек…" : "");
    setTrack(next);
    switchMusic(true);
    const a = audio.current;
    a.src = next?.url || "/night.mp3";
    a.volume = volume;
    a.play()?.catch((err) => {
      if (err.name === "NotAllowedError") status("Нажми «Воспроизвести»");
    });
  }
  useEffect(
    () => () => {
      if (track) URL.revokeObjectURL(track.url);
    },
    [track?.url],
  );
  const [banter, switchBanter] = setting("banter", true);
  const [volume, setVolume] = setting("volume", 0.35);
  const audio = useRef(null);
  const [sound, switchSound] = setting("sound", true),
    [hints, switchHints] = setting("hints", true),
    [theme, setTheme] = setting("theme", "sage");
  const [modal, modalSet] = state(""),
    [toast, say] = state(""),
    [busy, working] = state(false),
    [chat, talk] = state(null);
  const playMusic = () => {
    const a = audio.current;
    if (a && a.paused) {
      a.volume = volume;
      a.play()?.catch(() => {});
    }
  };
  useEffect(() => {
    if (!music) {
      audio.current?.pause();
      return;
    }
    if (audio.current) audio.current.volume = volume;
    function interact(e) {
      if (!e.target.closest?.("[data-music]") && !document.hidden) playMusic();
    }
    document.addEventListener("click", interact);
    document.addEventListener("keydown", interact);
    const focus = () => {
      if (document.hidden) audio.current?.pause();
      else playMusic();
    };
    document.addEventListener("visibilitychange", focus);
    return () => {
      document.removeEventListener("click", interact);
      document.removeEventListener("keydown", interact);
      document.removeEventListener("visibilitychange", focus);
    };
  }, [music, volume]);
  const changeMusic = (v) => {
    switchMusic(v);
    if (v) playMusic();
    else audio.current?.pause();
  };
  const sequence = useRef(0),
    timer = useRef(),
    lock = useRef(false),
    list = useRef();
  const foreground = useRef(0);
  const watching = useRef(null);
  const { me, contacts = [], q } = session,
    user = me || guest,
    real = game && !game.local && !game.review,
    active = game && !game.result;
  const mine = game && game.b === user.id ? "b" : "w",
    turn = game?.turn,
    view = index ?? game?.moves.length ?? 0;
  const boardCache = useRef({});
  const board = useMemo(
    () => viewPosition(game?.moves, view, boardCache.current),
    [game?.moves.join(" "), view],
  );
  const players = contacts.filter((p) => p.status === "ok"),
    invitations = players.filter((p) => p.mode);
  const unread = contacts.reduce(
    (v, p) => v + (p.status === "ok" ? p.unread : 0),
    0,
  );
  const requests = contacts.filter(
    (p) => p.status === "pending" && p.sender !== user.id,
  ).length;
  const page = pages.includes(modal);
  const show = (name) => {
    const next = pages.includes(name) ? name : "";
    if (next !== currentPage()) {
      const path =
        location.pathname + location.search + (next ? "#" + next : "");
      window.history[next ? "pushState" : "replaceState"](null, "", path);
    }
    modalSet(
      !me && ["friends", "chats", "invite", "history", "admin"].includes(name)
        ? "login"
        : name,
    );
    if (name !== "chats") talk(null);
  };
  useEffect(() => {
    const route = () => show(currentPage());
    if (currentPage()) route();
    window.addEventListener("hashchange", route);
    return () => window.removeEventListener("hashchange", route);
  }, [me?.id]);
  const message = (msg) => {
    say(msg);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => say(""), 3200);
  };
  const fail = (e) => message(errorText(e));
  const openChat = (p) => {
    talk(p);
    show("chats");
  };
  function apply(g) {
    if (!g) return;
    if (g.id !== game?.id) {
      rotate(g.b === me?.id && !!me);
      review(null);
      show("");
    }
    if (g.result && !g.review) {
      review(null);
      modalSet((current) =>
        ["confirm", "home"].includes(current) ? "" : current,
      );
    }
    configure(false);
    setGame(g);
  }
  async function sync(op = "sync", args = {}, signal) {
    if (!signal) {
      foreground.current++;
      watching.current?.abort();
    }
    const seq = ++sequence.current;
    try {
      const res = await request(
        op,
        {
          gid: real && active ? game.id : undefined,
          ...args,
        },
        signal,
      );
      if (seq !== sequence.current || signal?.aborted) return;
      setOffline(false);
      if (res.unchanged) return;
      if (op === "pulse") {
        if (res.contacts)
          update((old) =>
            old.me?.id === me?.id && old.me.alert < res.alert
              ? {
                  ...old,
                  contacts: res.contacts,
                  me: { ...old.me, alert: res.alert },
                }
              : old,
          );
        if (res.game) apply(res.game);
        return;
      }
      update((old) =>
        old.me && old.me.id === res.me?.id && old.me.alert > res.me.alert
          ? {
              ...res,
              contacts: old.contacts,
              me: { ...res.me, alert: old.me.alert },
            }
          : res,
      );
      if (res.game) {
        apply(res.game);
        if (!game) rotate(res.game.b === res.me.id);
      }
      if (res.q) {
        pick(res.q.mode);
        rate(!!res.q.rated);
        choose(0);
      }
    } catch (e) {
      if (seq !== sequence.current || signal?.aborted) return;
      if (op === "sync" || op === "pulse") setOffline(true);
      else fail(e);
      return false;
    } finally {
      if (!signal) foreground.current--;
    }
  }
  async function run(op, args) {
    if (lock.current) return;
    lock.current = true;
    watching.current?.abort();
    if (op === "move") {
      const projected = localMove(
        { ...game, stamp: game.stamp - offset },
        args,
      );
      if (projected.moves.length > game.moves.length)
        setGame({
          ...projected,
          result: null,
          reason: null,
          stamp: projected.stamp + offset,
        });
    }
    working(true);
    sequence.current++;
    try {
      if (["move", "draw", "decline", "resign"].includes(op)) {
        const payload = {
          gid: game.id,
          ply: game.moves.length,
          ...args,
        };
        let result;
        try {
          result = await request(op, payload, AbortSignal.timeout?.(4500));
        } catch (e) {
          // Only moves are replay-safe: the server checks game ID, actor and ply.
          if (
            op !== "move" ||
            !(e instanceof TypeError || e.name === "TimeoutError")
          )
            throw e;
          result = await request(op, payload, AbortSignal.timeout?.(4500));
        }
        apply(result.game);
      } else await sync(op, args);
    } catch (e) {
      if (op === "move") {
        setGame(game);
        sync();
      }
      fail(e);
    } finally {
      working(false);
      lock.current = false;
    }
  }
  useEffect(() => {
    const t = setTimeout(() => showSplash(false), 570);
    return () => clearTimeout(t);
  }, []);
  useInbox(real && active ? null : me, request, update);
  useEffect(() => {
    if (!callback) return;
    finishGoogle(request)
      .then((res) => {
        if (res?.me) {
          update(res);
          message("Вход выполнен");
        }
      })
      .catch(() => {
        show("login");
        message("Вход не завершён. Проверь подтверждение или войди снова.");
      })
      .finally(() => loginPending(false));
  }, []);
  const live = !!(real && active);
  const social =
    !live && !q && ["friends", "chats"].includes(modal) ? modal : "";
  useEffect(() => {
    if (logging || busy) return;
    let done = false,
      timeout,
      watch,
      failures = 0;
    async function poll() {
      if (done || document.hidden) return;
      if (lock.current || foreground.current) {
        timeout = setTimeout(poll, 50);
        return;
      }
      const current = new AbortController();
      watching.current = watch = current;
      const kill = setTimeout(() => current.abort(), live || q ? 7500 : 11000);
      const failed =
        (await (live
          ? sync(
              "pulse",
              { rev: game.rev, wait: true, after: me?.alert },
              current.signal,
            )
          : sync("sync", q ? { wait: true } : {}, current.signal))) === false;
      clearTimeout(kill);
      if (done || watch !== current || document.hidden) return;
      failures = failed || current.signal.aborted ? failures + 1 : 0;
      const delay = failures
        ? Math.min(4000, 200 * 2 ** Math.min(5, failures - 1))
        : live || q
          ? 0
          : social
            ? 6000
            : 12000;
      timeout = setTimeout(poll, delay);
    }
    const resume = () => {
      watch?.abort();
      watch = null;
      clearTimeout(timeout);
      if (!document.hidden) poll();
    };
    poll();
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("online", resume);
    return () => {
      done = true;
      watch?.abort();
      clearTimeout(timeout);
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("online", resume);
    };
  }, [
    game?.id,
    game?.rev,
    live,
    !!q,
    social,
    logging,
    busy,
    live ? me?.alert : null,
  ]);
  useEffect(() => {
    const key = (e) => {
      if (e.key === "Escape") {
        if (modal) show("");
        else configure(false);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [modal]);
  useEffect(() => {
    if (game?.moves.length && sound) clickSound();
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [game?.moves.length]);
  useEffect(() => {
    if (!game?.local || !active) return;
    const id = setTimeout(
      () =>
        setGame((prev) =>
          prev === game
            ? {
                ...game,
                result: timeoutResult(game.fen, turn),
                reason: "Время вышло",
                [turn + "t"]: 0,
              }
            : prev,
        ),
      Math.max(0, game.stamp + game[turn + "t"] - Date.now()),
    );
    return () => clearTimeout(id);
  }, [game]);
  const botWorker = useRef();
  useEffect(
    () => () => {
      botWorker.current?.terminate();
      botWorker.current = null;
    },
    [game?.id],
  );
  useEffect(() => {
    if (!game?.local || !active || turn === mine) return;
    let closed = false;
    const accept = (m) => {
      if (m && !closed)
        setGame((prev) => (prev === game ? localMove(game, m) : prev));
    };
    const fallback = () => {
      if (closed) return;
      botWorker.current?.terminate();
      botWorker.current = null;
      accept(bestMove(position(game.moves), game.level));
    };
    try {
      const engine = (botWorker.current ??= new Worker("/bot.js"));
      engine.onmessage = (e) => accept(e.data);
      engine.onerror = fallback;
      engine.postMessage({ fen: game.fen, level: game.level });
    } catch {
      // Let the human move paint first if Web Workers are unavailable.
      const timer = setTimeout(fallback, 16);
      return () => clearTimeout(timer);
    }
    return () => {
      closed = true;
    };
  }, [game]);
  function startBot() {
    const ms = parseInt(mode) * 60000;
    apply({
      id: crypto.randomUUID(),
      local: true,
      mode,
      level,
      moves: [],
      turn: "w",
      stamp: Date.now(),
      white: user,
      black: { name: "Бот · " + levels[level] },
      wt: ms,
      bt: ms,
      w: user.id,
      b: -1,
    });
  }
  function join(p) {
    if (!me) return show("login");
    if (active || q)
      return message("Сначала завершите текущую партию или поиск");
    if (game) quit();
    show("");
    choose(0);
    run("queue", { mode, rated, other: p?.id });
  }
  function move(m) {
    if (game.local) setGame(localMove(game, m));
    else run("move", m);
  }
  function quit() {
    document.documentElement.scrollTop = 0;
    sequence.current++;
    watching.current?.abort();
    configure(false);
    setGame(null);
    rotate(false);
    review(null);
    show("");
  }
  function nav(id) {
    if (page && id === "play") return show("");
    if (id === "play" && game && (game.result || game.review)) quit();
    else if (id === "play" && active) show("home");
    else if (id === "play" && q) run("cancel");
    else if (id === "play") {
      configure(false);
      show("");
    } else show(id);
  }
  const iconCounts = { friends: requests + invitations.length, chats: unread };
  const result =
    game?.result === "d"
      ? "Ничья"
      : mine === game?.result
        ? "Победа"
        : "Поражение";
  const delta = game?.delta * (mine === "w" ? 1 : -1);
  const seat = (c) => (
    <Player
      own={c === mine}
      p={
        game
          ? c === "w"
            ? game.white
            : game.black
          : c === "w"
            ? user
            : bot
              ? { name: "Бот · " + levels[level] }
              : null
      }
      t={game[c + "t"]}
      real={real}
      stamp={game.stamp}
      active={active && turn === c}
      bot={c === "b" && (game?.local || (!game && bot))}
      open={c === mine ? () => show("profile") : undefined}
    />
  );
  const context = {
    me,
    user,
    contacts,
    players,
    chat,
    openChat,
    join,
    show,
    fail,
    message,
    sync,
    run,
    q,
    active,
    game,
    apply,
    invitations,
  };
  return (
    <>
      <audio
        ref={audio}
        src={track?.url || "/night.mp3"}
        onLoadedData={() => {
          if (music && !document.hidden) playMusic();
        }}
        onPlaying={() => {
          if (!track || track.stored) return;
          const url = track.url;
          status("Играет · " + track.name);
          setTrack({ ...track, stored: true });
          library("save", track.file).catch(() => {
            if (audio.current?.src === url)
              status("Играет до перезагрузки. Браузер не сохранил файл.");
          });
          message("Играет · " + track.name);
        }}
        onError={(e) => {
          if (track && e.currentTarget.src === track.url) {
            library("clear").catch(() => {});
            status("Не удалось прочитать файл. Попробуй MP3, M4A или WAV.");
            setTrack(null);
            message("Формат не поддерживается или файл повреждён");
          }
        }}
        loop
        preload="none"
        playsInline
      />
      <div
        className={
          "app " + (game ? "matchView" : setup || q ? "setupView" : "menuView")
        }
      >
        {!game && <Sky />}
        <aside>
          <button className="brand" onClick={() => nav("play")}>
            <Logo />
            <strong>
              Horst<span>Chess</span>
            </strong>
          </button>
          <nav>
            {menu.map(([key, label, Icon]) => (
              <button
                key={key}
                aria-label={label}
                title={label}
                onClick={() => nav(key)}
                className={(modal || "play") === key ? "current" : ""}
              >
                <Icon />
                <span>{label}</span>
                {!!iconCounts[key] && <em>{iconCounts[key]}</em>}
              </button>
            ))}
          </nav>
          <div className="foot">
            <button
              className={"sound " + (music ? "live" : "")}
              data-music
              title={music ? "Выключить музыку" : "Включить музыку"}
              aria-label="Музыка"
              aria-pressed={music}
              onClick={() => changeMusic(!music)}
            >
              {music ? <AudioLines /> : <Music2 />}
            </button>
            <button
              title="Настройки"
              aria-label="Настройки"
              onClick={() => show("settings")}
            >
              <Settings />
            </button>
            <button
              className="account"
              aria-label={me ? "Профиль" : "Войти"}
              onClick={() => show(me ? "profile" : "login")}
            >
              {me ? <Pic p={user} /> : <LogIn />}
              <span>
                <b>{me ? user.name : "Войти"}</b>
                {me && <small>ID {me.id}</small>}
              </span>
              {me && <span className="points">{me.elo}</span>}
            </button>
          </div>
        </aside>
        {page ? null : !game && !q && !setup ? (
          <Lobby
            openMusic={() => show("settings")}
            song={track?.name}
            start={(i) => {
              choose(i);
              configure(true);
            }}
          />
        ) : !game && !q ? (
          <main className="configure">
            <section className="selection">
              <div className="modeTitle">
                <button
                  aria-label="В главное меню"
                  onClick={() => configure(false)}
                >
                  <ChevronLeft />
                </button>
                <h1>Новая партия</h1>
              </div>
              <div className="gameTypes">
                {["Онлайн", "С другом", "С ботом"].map((name, i) => {
                  const Icon = [Globe2, Users, Bot][i];
                  return (
                    <button
                      aria-pressed={kind === i}
                      key={name}
                      className={
                        "type t" + i + (kind === i ? " selectedType" : "")
                      }
                      onClick={() => choose(i)}
                    >
                      <Icon />
                      {name}
                    </button>
                  );
                })}
              </div>
              <div className="timeGrid">
                {modes.map((row, i) => {
                  const Icon = [Zap, Flame, Timer][i];
                  return (
                    <div className="timeLine" key={i}>
                      <h3>
                        <Icon />
                        {["Пуля", "Блиц", "Рапид"][i]}
                      </h3>
                      {row.map((t) => (
                        <button
                          key={t}
                          aria-pressed={t === mode}
                          className={mode === t ? "picked" : ""}
                          onClick={() => pick(t)}
                        >
                          {fmt(t)}
                        </button>
                      ))}
                    </div>
                  );
                })}
              </div>
              {bot ? (
                <div className="levels times">
                  {levels.map((v, i) => (
                    <button
                      key={i}
                      className={level === i ? "picked" : ""}
                      onClick={() => setLevel(i)}
                    >
                      {v}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="row gameRating">
                  <button onClick={() => show("info")} title="Как работает Эло">
                    <ChartNoAxesColumn />
                    На рейтинг
                    <CircleHelp size={15} />
                  </button>
                  <Switch v={rated} set={rate}>
                    <span className="srText">Рейтинговая игра</span>
                  </Switch>
                </div>
              )}
              <div className="launch">
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() =>
                    bot ? startBot() : kind === 1 ? show("invite") : join()
                  }
                >
                  <Swords />
                  {kind === 1
                    ? "Вызвать друга"
                    : bot
                      ? "Играть с ботом"
                      : "Найти соперника"}
                </button>
              </div>
            </section>
          </main>
        ) : (
          <main className={game ? "playing" : "seeking"}>
            {game && (
              <section className="arena">
                {seat(flip ? "w" : "b")}
                <Board
                  board={board}
                  flip={flip}
                  hints={hints}
                  theme={theme}
                  onMove={move}
                  enabled={!!active && turn === mine && !busy && index === null}
                  notify={() => {
                    if (!game) message("Выберите режим и нажмите «Играть»");
                    else if (index !== null) review(null);
                  }}
                />
                {seat(flip ? "b" : "w")}
              </section>
            )}{" "}
            <section className="panel">
              <div className="hero">
                <h1>
                  {!game
                    ? q
                      ? "Поиск игры"
                      : "Новая партия"
                    : game.result
                      ? result
                      : game.local
                        ? "С ботом"
                        : "Онлайн"}
                </h1>
                <div>Аксайская лига</div>
                <Logo />
              </div>
              {q && !game ? (
                <div className="waiting">
                  <LoaderCircle className="spin" />
                  <h2>{q.target ? "Ждём друга" : "Ищем соперника"}</h2>
                  <p>
                    {q.target
                      ? players.find((p) => p.id === q.target)?.name + " · "
                      : ""}
                    {fmt(q.mode)} · {q.rated ? "На рейтинг" : "Без рейтинга"}
                  </p>
                  <p>Оставьте вкладку открытой</p>
                  <button className="secondary" onClick={() => run("cancel")}>
                    Отменить
                  </button>
                </div>
              ) : (
                <div className="match">
                  <div className="row">
                    <b>
                      {fmt(game.mode)} ·{" "}
                      {game.rated ? "На рейтинг" : "Без рейтинга"}
                    </b>
                    <button
                      title="Перевернуть доску"
                      onClick={() => rotate(!flip)}
                    >
                      <RefreshCw />
                    </button>
                  </div>
                  <h2>
                    {game.result
                      ? game.reason
                      : turn === mine
                        ? "Ваш ход"
                        : game.local
                          ? "Бот думает…"
                          : "Ход соперника"}
                  </h2>
                  {banter && game.result === mine && !game.review && (
                    <div role="status" className="praise">
                      <Trophy size={26} />
                      <span>{congratulate(game)}</span>
                    </div>
                  )}
                  {banter &&
                    game.result &&
                    mine !== game.result &&
                    !game.review && (
                      <div role="status" className="roast">
                        {quip(game)}
                      </div>
                    )}
                  {game.result && !!game.rated && (
                    <b className={delta >= 0 ? "lime" : "red"}>
                      {delta >= 0 ? "+" : ""}
                      {delta} Эло
                    </b>
                  )}
                  <div className="moves" ref={list}>
                    {game.moves.length === 0 ? (
                      <p>Пока нет ходов</p>
                    ) : (
                      game.moves.map(
                        (m, i) =>
                          i % 2 === 0 && (
                            <div key={i}>
                              <small>{i / 2 + 1}.</small>
                              {game.moves.slice(i, i + 2).map((v, j) => (
                                <button
                                  className={view === i + j + 1 ? "lime" : ""}
                                  key={j}
                                  onClick={() =>
                                    review(
                                      i + j + 1 === game.moves.length
                                        ? null
                                        : i + j + 1,
                                    )
                                  }
                                >
                                  {v}
                                </button>
                              ))}
                            </div>
                          ),
                      )
                    )}
                  </div>
                  <div className="controls">
                    {[ChevronFirst, ChevronLeft, ChevronRight, ChevronLast].map(
                      (Icon, i) => (
                        <button
                          key={i}
                          aria-label={["Начало", "Назад", "Вперёд", "Конец"][i]}
                          onClick={() =>
                            review(
                              [
                                0,
                                Math.max(0, view - 1),
                                view + 1 >= game.moves.length ? null : view + 1,
                                null,
                              ][i],
                            )
                          }
                        >
                          <Icon />
                        </button>
                      ),
                    )}
                  </div>
                  {index !== null && (
                    <button className="secondary" onClick={() => review(null)}>
                      К последнему ходу
                    </button>
                  )}
                  {game.result ? (
                    <button className="primary" onClick={quit}>
                      В главное меню
                    </button>
                  ) : (
                    <>
                      {!game.local && (
                        <>
                          <button
                            className="secondary"
                            onClick={() => run("draw")}
                          >
                            <Handshake />
                            {game.offer === user.id
                              ? "Отозвать предложение"
                              : game.offer
                                ? "Принять ничью"
                                : "Предложить ничью"}
                          </button>
                          {game.offer && game.offer !== user.id && (
                            <button onClick={() => run("decline")}>
                              Отклонить
                            </button>
                          )}
                        </>
                      )}
                      <button
                        className="secondary"
                        onClick={() => show("confirm")}
                      >
                        <Flag />
                        Сдаться
                      </button>
                    </>
                  )}
                </div>
              )}
            </section>
          </main>
        )}
      </div>
      {game?.result && game.result === mine && !game.review && (
        <ResultFlash
          key={game.id}
          win={game.reason === "Мат" ? "Шах и мат!" : "Победа!"}
          line={banter ? congratulate(game) : null}
        />
      )}
      {game?.result === "d" && !game.review && (
        <ResultFlash key={game.id} draw line={banter ? quip(game) : null} />
      )}
      {game?.reason === "Мат" &&
        !game.review &&
        game.result === (mine === "w" ? "b" : "w") && (
          <ResultFlash key={game.id} line={banter ? quip(game) : null} />
        )}
      <Notices {...context} busy={busy} />
      {logging && (
        <div className="overlay googlePending" role="status">
          <LoaderCircle className="spin" />
          Входим…
        </div>
      )}
      {modal && (
        <div
          className={page ? "routePage" : "overlay"}
          onMouseDown={(e) => {
            if (!page && e.target === e.currentTarget) show("");
          }}
        >
          <div
            role={page ? "main" : "dialog"}
            aria-modal={!page || undefined}
            aria-label={title[modal]}
            className={"dialog " + modal}
          >
            <header className="row">
              <h2>{title[modal]}</h2>
              <button aria-label="Закрыть" onClick={() => show("")}>
                <X />
              </button>
            </header>
            {modal === "admin" ? (
              me && (
                <Admin
                  me={me}
                  request={request}
                  message={message}
                  fail={fail}
                />
              )
            ) : modal === "settings" ? (
              <>
                <div data-music className="musicSettings">
                  <Switch v={music} set={changeMusic}>
                    Музыка
                  </Switch>
                  {music && (
                    <input
                      type="range"
                      aria-label="Громкость музыки"
                      min="0.05"
                      max="1"
                      step="0.05"
                      value={volume}
                      onChange={(e) => setVolume(Number(e.target.value))}
                    />
                  )}
                </div>
                <div data-music className="trackPick">
                  <label>
                    Своя музыка · MP3, M4A, WAV
                    <input
                      type="file"
                      accept="audio/*,.mp3,.m4a,.wav"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = "";
                        if (file) selectSong(file);
                      }}
                    />
                  </label>
                  {track && <b>{track.name}</b>}
                  <small role="status">
                    {trackStatus ||
                      "Выбери трек с устройства. Он останется в этом браузере и не попадёт к другим игрокам."}
                  </small>
                  {track && (
                    <>
                      <button
                        className="secondary"
                        onClick={() => changeMusic(true)}
                      >
                        Воспроизвести
                      </button>
                      <button
                        className="secondary"
                        onClick={() => selectSong(null)}
                      >
                        Вернуть встроенную музыку
                      </button>
                    </>
                  )}
                </div>
                <Switch v={banter} set={switchBanter}>
                  Реплики после партии
                </Switch>
                <Switch v={sound} set={switchSound}>
                  Звук ходов
                </Switch>
                <Switch v={hints} set={switchHints}>
                  Показывать доступные ходы
                </Switch>
                <h3>Цвет доски</h3>
                <div className="times">
                  {["ash", "sage", "ocean", "wood"].map((t, i) => (
                    <button
                      key={t}
                      className={t === theme ? "picked" : ""}
                      onClick={() => setTheme(t)}
                    >
                      {["Графит", "Мох", "Синий", "Орех"][i]}
                    </button>
                  ))}
                </div>
                <button
                  className="secondary"
                  onClick={() => {
                    rotate(!flip);
                    show("");
                  }}
                >
                  <RefreshCw />
                  Перевернуть доску
                </button>
              </>
            ) : modal === "home" ? (
              <>
                <p>Партия ещё идёт. Если выйти, тебе засчитают поражение.</p>
                <button
                  className="primary"
                  onClick={async () => {
                    if (game.local) {
                      quit();
                      return;
                    }
                    try {
                      await request("resign", { gid: game.id });
                      quit();
                    } catch (e) {
                      fail(e);
                    }
                  }}
                >
                  Сдаться и выйти
                </button>
                <button className="secondary" onClick={() => show("")}>
                  Продолжить игру
                </button>
              </>
            ) : modal === "confirm" ? (
              <>
                <p>Сопернику будет засчитана победа.</p>
                <button
                  className="primary"
                  onClick={() => {
                    show("");
                    if (game.local)
                      setGame({ ...game, result: "b", reason: "Сдача" });
                    else run("resign");
                  }}
                >
                  Сдаться
                </button>
                <button className="secondary" onClick={() => show("")}>
                  Продолжить игру
                </button>
              </>
            ) : modal === "info" ? (
              <p>
                Новые игроки начинают со 167 Эло. Победа над более сильным
                соперником приносит больше очков. Ничьи тоже учитываются. В
                тренировочных партиях и играх без рейтинга Эло не меняется.
              </p>
            ) : modal === "profile" || modal === "login" ? (
              <Profile {...context} />
            ) : modal === "top" || modal === "history" ? (
              <Ranking key={modal} {...context} history={modal === "history"} />
            ) : modal === "chats" ? (
              <Chats {...context} />
            ) : (
              <Friends
                {...context}
                invite={modal === "invite"}
                mode={mode}
                rated={rated}
              />
            )}
          </div>
        </div>
      )}
      {offline && (
        <div className="offline">Нет соединения. Переподключаемся…</div>
      )}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
      {splash && (
        <div className="splash">
          <Logo />
          <strong>
            Horst<span>Chess</span>
          </strong>
          <i />
        </div>
      )}
    </>
  );
}
const victories = {
  Мат: [
    "СЮДА, БЛЯТЬ! Вы видели этот мат?!",
    "Ебать, я жёсткий! Кто записал этот мат?!",
    "Алло, скорая? Тут короля матом переехали!",
    "Я ему мат поставил, а он ещё дебют гуглит, блять!",
    "Аксай, вы видели?! Шах и мат, нахуй!",
    "Какой, бля, читер? Я сам этот мат в первый раз вижу!",
    "Пацаны, я этот мат рассчитал! Ну, почти, блять.",
    "Он просил без мата. А я как, блять, выиграю?!",
  ],
  Сдача: [
    "Ебать, как я его закрутил! Сам сдался, пацаны!",
    "Я только размялся, а он уже сдался, блять!",
    "Сюда, бля! Дожал до сдачи в соляного!",
    "Он сдался?! Бля, хорошо, что мой зевок не заметил!",
  ],
  "Время вышло": [
    "СЮДА! Пока он думал, я у него всё время спиздил!",
    "Ноль на часах! Ебать, как я его на флаге поймал!",
    "Ну чё, придумал ход? Время вышло, блять!",
    "Тик-так, нахуй! По времени забираю!",
  ],
};
function congratulate(game) {
  const lines = victories[game.reason];
  return lines
    ? lines[parseInt(game.id.slice(-5), 16) % lines.length]
    : "Сюда, блять! Эту партию я забираю!";
}
// Short lobby reactions supplied by the player. Keep the same line in the recap.
const reactions = [
  "Ебать, мы чё, проебали этот раунд?! Сука, как?!",
  "Сука, да как он меня убил?! Блять, ебаная игра, нахуй!",
  "Три банан заходят. В пизду, блять!",
  "Что ты делаешь?! Ну ты заебал уже, блять, сори...",
  "Блять, ну не пикай его, сука! Я же сказал — не пикай, нахуй!",
  "Why you bully me?! Everyone asking...",
  "Сука, блять, дайте флешку!",
  "Блять, ещё и Норберт в команде!",
  "Нахуй ты это делаешь, блять? Объясни мне, сука, нахуй?!",
  "Я не понимаю, как выйти оттуда!",
  "Да завали ты ебало, дай я раунд доиграю!",
  "Сука, да вы заебали уже пиздеть! Дайте поиграть, блять!",
];
function ResultFlash({ line, draw, win }) {
  const [visible, display] = state(true);
  useEffect(() => {
    const timeout = setTimeout(() => display(false), 2700);
    return () => clearTimeout(timeout);
  }, []);
  if (!visible) return null;
  return (
    <div
      className={win ? "winLayer" : "lossLayer"}
      role="status"
      aria-atomic="true"
    >
      <div className="lossPlate">
        <div className="lossHeading">
          {win || (draw ? "Ничья" : "Тебе поставили мат")}
        </div>
        {line && <div className="lossLine">«{line}»</div>}
      </div>
    </div>
  );
}
function quip(game) {
  if (game.result === "d") {
    if (game.reason === "Пат")
      return "Бля, королю даже выйти некуда. А мат где?!";
    if (game.reason === "Повторение позиции")
      return "Третий раз одно и то же. Вас, бля, заело?";
    if (game.reason === "Недостаточно фигур")
      return "Всё сожрали, бля. Чем теперь мат ставить?";
    const lines = [
      "Ебать, наигрались. По пол-очка и по домам.",
      "Два гения, бля. Одну победу на двоих не поделили.",
      "Столько возни, а победил в итоге хрен знает кто.",
      "Бля, давайте ещё раз. Я только разогрелся!",
      "Кто тут лучший? Да хрен его знает, ещё партию!",
    ];
    return lines[parseInt(game.id.slice(0, 6), 16) % lines.length];
  }
  if (game.reason === "Мат")
    return reactions[parseInt(game.id.slice(0, 6), 16) % reactions.length];
  const lines = [
    "В следующий раз поставь на доску ещё и план.",
    "Не, ну ты хорош был. Особенно когда расставлял фигуры.",
    "Ты с какой целью вообще короля сюда привёл? Посмотреть, как его вынесут?",
    "Тактика огонь. Сгорела вся позиция.",
    "Красиво разыграл дебют. Жаль, за соперника.",
    "Это был гамбит? А что ты получил за всю доску?",
    "Конь в шоке. Он-то думал, вы в одной команде.",
  ];
  if (game.reason === "Время вышло")
    return "Пока ты думал, твой конь успел окончить универ.";
  return lines[parseInt(game.id.slice(0, 5), 16) % lines.length];
}
function SignIn({ show, fail, sync }) {
  const [notice, inform] = state("");
  const [create, creating] = state(false),
    [pending, submit] = state(false);
  const [login, typing] = state(""),
    [password, secret] = state("");
  return (
    <form
      className="signin"
      onSubmit={async (e) => {
        e.preventDefault();
        if (pending) return;
        submit(true);
        try {
          inform("");
          const res = login.includes("@")
            ? await emailAuth(request, create, login, password)
            : await request(create ? "register" : "login", {
                login,
                password,
              });
          if (!res) {
            inform(
              "Открой письмо от Netlify и подтверди адрес. Если письма нет, проверь спам.",
            );
            creating(false);
            secret("");
            return;
          }
          if (!res.me)
            throw Error("Включите cookie для этого сайта, чтобы войти");
          await sync();
          if (!currentPage()) show("");
        } catch (e) {
          fail(e);
        } finally {
          submit(false);
        }
      }}
    >
      <GoogleButton fail={fail} pending={pending} />
      <div className="tabs">
        {["Регистрация", "Вход"].map((v, i) => (
          <button
            type="button"
            key={v}
            onClick={() => creating(i === 0)}
            className={create === (i === 0) ? "chosen" : ""}
          >
            {v}
          </button>
        ))}
      </div>
      <label>
        Логин или электронная почта
        <input
          autoComplete="username"
          placeholder="Ник или name@example.com"
          required
          minLength={3}
          maxLength={254}
          value={login}
          autoCapitalize="none"
          onChange={(e) => typing(e.target.value)}
        />
      </label>
      <label>
        Пароль
        <input
          autoComplete={create ? "new-password" : "current-password"}
          type="password"
          required
          minLength={10}
          maxLength={128}
          placeholder="Минимум 10 символов"
          value={password}
          onChange={(e) => secret(e.target.value)}
        />
      </label>
      {notice && <small role="status">{notice}</small>}
      {create && login.includes("@") ? (
        <small>
          Подтверди почту по ссылке из письма. Игровой ник можно изменить в
          профиле.
        </small>
      ) : (
        create && (
          <small>
            Логин станет первым ником. Сохрани пароль в браузере —
            восстановление по почте пока недоступно.
          </small>
        )
      )}
      <button type="submit" className="primary" disabled={pending}>
        {pending ? "Секунду…" : create ? "Создать аккаунт" : "Войти"}
      </button>
    </form>
  );
}
function Profile({ me, user, show, sync, message, fail }) {
  const [name, rename] = state(user.name),
    [city, setCity] = state(user.city || ""),
    [avatar, select] = state(user.avatar);
  if (!me) return <SignIn show={show} fail={fail} sync={sync} />;
  return (
    <>
      <div className="person">
        <Pic p={{ avatar }} />
        <button
          className="copy"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(String(me.id));
              message("ID скопирован");
            } catch {
              message("ID " + me.id);
            }
          }}
        >
          ID {me.id}
          <Copy />
        </button>
      </div>
      <div className="avatars">
        {[0, 1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            aria-label={"Аватар " + (n + 1)}
            onClick={() => select(n)}
            className={avatar === n ? "picked" : ""}
          >
            <Avatar n={n} />
          </button>
        ))}
      </div>
      <label>
        Никнейм
        <input
          value={name}
          maxLength={20}
          onChange={(e) => rename(e.target.value)}
        />
      </label>
      <label className="city">
        <span>
          <MapPin size={18} />
          Город <small>необязательно</small>
        </span>
        <input
          maxLength={38}
          placeholder="Например, Аксай"
          value={city}
          onChange={(e) => setCity(e.target.value)}
        />
        <small>
          Город виден в рейтинге и поиске друзей. Чтобы скрыть его, очисти поле
          и сохрани профиль.
        </small>
      </label>
      <div className="stats">
        {[
          [me.elo, "Эло"],
          [me.wins, "Побед"],
          [me.draws, "Ничьих"],
          [me.losses, "Поражений"],
        ].map(([n, l]) => (
          <div key={l}>
            <b>{n}</b>
            <small>{l}</small>
          </div>
        ))}
      </div>
      <button
        className="primary"
        onClick={async () => {
          try {
            await request("profile", { name, avatar, city });
            await sync();
            show("");
            message("Профиль сохранён");
          } catch (e) {
            fail(e);
          }
        }}
      >
        Сохранить
      </button>
      {!me.google && !me.wins && !me.losses && !me.draws && (
        <details>
          <summary>Отменить регистрацию</summary>
          <p>Пустой профиль и доступ к нему будут удалены навсегда.</p>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await request("cancelRegistration", {
                  password: e.currentTarget.elements.password.value,
                });
                window.location.reload();
              } catch (err) {
                fail(err);
              }
            }}
          >
            <input
              name="password"
              type="password"
              autoComplete="current-password"
              required
              placeholder="Повтори пароль"
            />
            <button className="secondary" type="submit">
              Удалить пустой профиль
            </button>
          </form>
        </details>
      )}
      <button
        className="logout"
        onClick={async () => {
          try {
            await request("logout");
            window.location.reload();
          } catch (e) {
            fail(e);
          }
        }}
      >
        Выйти
      </button>
    </>
  );
}
function Friends({
  invite,
  mode,
  rated,
  contacts,
  players,
  me,
  show,
  openChat,
  message,
  sync,
  fail,
  join,
  run,
  active,
  q,
  game,
}) {
  const [value, type] = state(""),
    [found, find] = state(null),
    [details, reveal] = state(null);
  const act = async (other, action) => {
    try {
      const { rel } = await request("friend", { other, action });
      find(null);
      await sync();
      reveal(null);
      if (action === "add")
        message(
          rel?.status === "pending"
            ? "Заявка отправлена"
            : "Проверьте список друзей",
        );
    } catch (e) {
      fail(e);
    }
  };
  const item = (p) => (
    <div key={p.id} className="person">
      <Pic p={p} />
      <div className="grow">
        <b>{p.name}</b>
        <small>
          {p.elo} Эло · ID {p.id}
          {p.city && " · " + p.city}
        </small>
        {p.status === "ok" && <Online p={p} />}
      </div>
      {!p.status ? (
        <button className="mini" onClick={() => act(p.id, "add")}>
          Добавить
        </button>
      ) : p.status === "blocked" ? (
        <button onClick={() => act(p.id, "remove")}>Разблокировать</button>
      ) : p.status === "pending" ? (
        <>
          {p.sender !== me.id && (
            <button className="mini" onClick={() => act(p.id, "accept")}>
              Принять
            </button>
          )}
          <button title="Отменить заявку" onClick={() => act(p.id, "remove")}>
            <X />
          </button>
        </>
      ) : invite ? (
        <button className="mini" onClick={() => join(p)}>
          Вызвать
        </button>
      ) : (
        <>
          <button title="Написать" onClick={() => openChat(p)}>
            <MessageCircle />
          </button>
          <button title="Вызвать на игру" onClick={() => join(p)}>
            <Swords />
          </button>
          <button
            title="Управление дружбой"
            onClick={() => reveal(p.id === details ? null : p.id)}
          >
            <Settings size={18} />
          </button>
        </>
      )}
      {details === p.id && (
        <div className="row full">
          <button onClick={() => act(p.id, "remove")}>
            <Trash2 />
            Удалить
          </button>
          <button onClick={() => act(p.id, "block")}>
            <Ban />
            Заблокировать
          </button>
        </div>
      )}
    </div>
  );
  const pending = contacts.filter((p) => p.status === "pending");
  return (
    <>
      {invite && (
        <p>
          {fmt(mode)} · {rated ? "Рейтинговая партия" : "Без рейтинга"}
        </p>
      )}
      {!invite ? (
        <>
          <form
            className="search"
            onSubmit={async (e) => {
              e.preventDefault();
              find(null);
              try {
                const { list } = await request("find", { query: value });
                find(list);
              } catch (e) {
                fail(e);
              }
            }}
          >
            <input
              placeholder="ID или никнейм"
              aria-label="ID или никнейм друга"
              autoCapitalize="none"
              maxLength={24}
              value={value}
              onChange={(e) => {
                type(e.target.value);
                find(null);
              }}
            />
            <button className="mini" aria-label="Найти">
              <Search />
            </button>
          </form>
          <small>Мой ID · {me.id}</small>
          {found &&
            (found.length ? (
              found.map(item)
            ) : (
              <p>Никого не нашли. Проверь ник или ID.</p>
            ))}
          {players
            .filter((p) => p.mode)
            .map((p) => (
              <div key={p.id} className="call">
                <b>
                  {p.name} · {fmt(p.mode)} ·{" "}
                  {p.rated ? "На рейтинг" : "Без рейтинга"}
                </b>
                <div className="row">
                  <button
                    disabled={!!active}
                    className="mini"
                    onClick={() => {
                      show("");
                      run("accept", { other: p.id, invitation: p.invitation });
                    }}
                  >
                    Принять вызов
                  </button>
                  <button
                    onClick={() =>
                      run("reject", { other: p.id, invitation: p.invitation })
                    }
                  >
                    Отклонить
                  </button>
                </div>
              </div>
            ))}
          {pending.length > 0 && (
            <>
              <h3>Заявки</h3>
              {pending.map((p) => (
                <div key={p.id}>
                  <small>{p.sender === me.id ? "Исходящая" : "Входящая"}</small>
                  {item(p)}
                </div>
              ))}
            </>
          )}
          <h3>Мои друзья · {players.length}</h3>
        </>
      ) : (
        <button className="secondary" onClick={() => show("friends")}>
          <UserRoundPlus />
          Найти по ID или нику
        </button>
      )}
      {players.length ? (
        players.map(item)
      ) : (
        <p>
          Пока нет друзей. Обменяйтесь ID и примите заявку, чтобы общаться и
          играть вместе.
        </p>
      )}
      {!invite && contacts.filter((p) => p.status === "blocked").map(item)}
    </>
  );
}
function Chats({ players, chat, openChat, me, join, show, fail }) {
  const [msgs, write] = state([]),
    [body, type] = state(""),
    [emoji, toggle] = state(false),
    [more, load] = state(false);
  const log = useRef(),
    user = players.find((p) => p.id === chat?.id),
    sending = useRef(Promise.resolve());
  const time = (t) =>
    new Date(t).toLocaleTimeString("ru", {
      hour: "2-digit",
      minute: "2-digit",
    });
  const date = (t) =>
    new Date(t).toLocaleDateString("ru", { day: "numeric", month: "long" });
  const newest = useRef(null),
    peer = useRef(null);
  peer.current = user?.id;
  function merge(list) {
    const initial = !newest.current;
    const last = list[0];
    if (
      last &&
      (!newest.current ||
        last.id > newest.current.id ||
        (last.id === newest.current.id && last.opened))
    )
      newest.current = last;
    const delivered = new Set(
      list
        .filter((m) => m.sender === me.id)
        .map((m) => m.client_id)
        .filter(Boolean),
    );
    const near =
      initial ||
      (log.current &&
        log.current.scrollHeight -
          log.current.scrollTop -
          log.current.clientHeight <
          100);
    write((old) => {
      const combined = new Map(
        old
          .filter((m) => !m.pending || !delivered.has(m.client_id))
          .map((m) => [m.id, m]),
      );
      for (const m of list) {
        // A slow send response must not roll back the read receipt.
        if (!combined.get(m.id)?.opened) combined.set(m.id, m);
      }
      return [...combined.values()].sort((a, b) => a.id - b.id);
    });
    if (near)
      requestAnimationFrame(() => {
        if (log.current) log.current.scrollTop = log.current.scrollHeight;
      });
  }
  React.useLayoutEffect(() => {
    write([]);
    load(false);
    newest.current = null;
    type("");
    toggle(false);
    if (!user) return;
    let first = true;
    return watchVisible(async (signal) => {
      const latest = newest.current;
      const { messages } = await request(
        "messages",
        {
          other: user.id,
          wait: !first,
          after: latest?.id || 0,
          opened: latest?.opened || 0,
        },
        signal,
      );
      if (!signal.aborted && messages) {
        merge(messages);
        if (first) load(messages.length === 50);
        first = false;
      }
    }, fail);
  }, [user?.id]);
  if (!user)
    return players.length ? (
      players.map((p) => (
        <button className="person" key={p.id} onClick={() => openChat(p)}>
          <Pic p={p} />
          <span className="grow">
            <b>{p.name}</b>
            <small>{p.body || "Начните общение"}</small>
          </span>
          {p.sent && <small>{time(p.sent)}</small>}
          {!!p.unread && <em>{p.unread}</em>}
        </button>
      ))
    ) : (
      <>
        <p>Здесь появятся ваши переписки с друзьями.</p>
        <button className="primary" onClick={() => show("friends")}>
          Найти друзей
        </button>
      </>
    );
  return (
    <>
      <div className="person">
        <button aria-label="Все чаты" onClick={() => openChat(null)}>
          <ChevronLeft />
        </button>
        <Pic p={user} />
        <span className="grow">
          <b>{user.name}</b>
          <Online p={user} />
        </span>
        <button title="Вызвать на партию" onClick={() => join(user)}>
          <Swords />
        </button>
      </div>
      <div className="log" ref={log}>
        {more && (
          <button
            onClick={async () => {
              try {
                const { messages } = await request("messages", {
                  other: user.id,
                  before: msgs[0].id,
                });
                if (peer.current !== user.id) return;
                merge(messages);
                load(messages.length === 50);
              } catch (e) {
                fail(e);
              }
            }}
          >
            Ранее
          </button>
        )}
        {!msgs.length && <p>Напишите первое сообщение</p>}
        {msgs.map((m, i) => (
          <React.Fragment key={m.id}>
            {(!i || date(msgs[i - 1].sent) !== date(m.sent)) && (
              <small>{date(m.sent)}</small>
            )}
            <div className={"bubble " + (m.sender === me.id ? "out" : "")}>
              {m.body}
              <small>
                {time(m.sent)}
                {m.sender === me.id &&
                  (m.pending ? (
                    <Clock3 />
                  ) : m.opened ? (
                    <CheckCheck />
                  ) : (
                    <Check />
                  ))}
              </small>
            </div>
          </React.Fragment>
        ))}
      </div>
      {emoji && (
        <div className="row">
          {["😄", "👍", "😂", "🔥", "🤝", "♟️", "❤️"].map((e) => (
            <button
              key={e}
              onClick={() => {
                type(body + e);
                toggle(false);
              }}
            >
              {e}
            </button>
          ))}
        </div>
      )}
      <form
        className="search"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!body.trim()) return;
          const clientId = crypto.randomUUID(),
            text = body,
            recipient = user.id;
          type("");
          toggle(false);
          write((old) => [
            ...old,
            {
              id: Date.now(),
              client_id: clientId,
              body: text.trim(),
              sender: me.id,
              sent: Date.now() + offset,
              pending: true,
            },
          ]);
          requestAnimationFrame(() => {
            if (log.current) log.current.scrollTop = log.current.scrollHeight;
          });
          const job = sending.current.then(async () => {
            const payload = { other: recipient, body: text, clientId };
            try {
              return await request(
                "send",
                payload,
                AbortSignal.timeout?.(4500),
              );
            } catch (e) {
              if (!(e instanceof TypeError || e.name === "TimeoutError"))
                throw e;
              return request("send", payload, AbortSignal.timeout?.(4500));
            }
          });
          sending.current = job.catch(() => {});
          try {
            const { messages } = await job;
            if (peer.current === recipient) merge(messages);
          } catch (err) {
            if (peer.current === recipient) {
              write((old) =>
                old.filter((m) => m.client_id !== clientId || !m.pending),
              );
              type((v) => (v ? text + " " + v : text));
              fail(err);
            }
          }
        }}
      >
        <button
          aria-label="Эмодзи"
          type="button"
          onClick={() => toggle(!emoji)}
        >
          <Smile />
        </button>
        <input
          placeholder="Сообщение"
          value={body}
          maxLength={2000}
          onChange={(e) => type(e.target.value)}
        />
        <button className="mini" aria-label="Отправить">
          <Send />
        </button>
      </form>
    </>
  );
}
function Ranking({ history, me, fail, apply, active, q, show }) {
  const [start, page] = state(0),
    [list, set] = state(null);
  useEffect(() => {
    let disposed = false;
    request(history ? "history" : "top", { start })
      .then((data) => {
        if (!disposed) set(data.list);
      })
      .catch(fail);
    return () => {
      disposed = true;
    };
  }, [start]);
  return (
    <>
      {!history && <small>Лучшие игроки по Эло</small>}
      {!list ? (
        <LoaderCircle className="spin" />
      ) : list.length === 0 ? (
        <p>
          {history
            ? "Завершите первую онлайн-партию, чтобы посмотреть её ходы."
            : "Здесь появятся первые игроки."}
        </p>
      ) : history ? (
        list.map((g) => {
          const mine = g.w === me.id ? "w" : "b",
            delta = g.delta * (mine === "w" ? 1 : -1);
          return (
            <button
              className="person"
              key={g.id}
              disabled={!!active || !!q}
              onClick={async () => {
                try {
                  const res = await request("game", { gid: g.id });
                  apply({ ...res.game, review: true });
                  show("");
                } catch (e) {
                  fail(e);
                }
              }}
            >
              <Pic p={g} />
              <div className="grow">
                <b>{g.name}</b>
                <small>
                  {new Date(g.stamp).toLocaleDateString("ru")} · {fmt(g.mode)}
                </small>
              </div>
              {g.result === "d"
                ? "Ничья"
                : g.result === mine
                  ? "Победа"
                  : "Поражение"}{" "}
              {g.rated ? (delta > 0 ? "+" : "") + delta : ""}
              <ChevronRight />
            </button>
          );
        })
      ) : (
        list.slice(0, 50).map((p, i) => (
          <div
            className={"person " + (p.id === me?.id ? "lime" : "")}
            key={p.id}
          >
            <strong className={"place p" + (i + start)}>
              {i + start < 3 ? <Medal /> : i + start + 1}
            </strong>
            <Pic p={p} />
            <div className="grow">
              <b>{p.name}</b>
              <small>
                {p.city && p.city + " · "}ID {p.id}
              </small>
            </div>
            <b>{p.elo}</b>
          </div>
        ))
      )}
      {!history && (start > 0 || list?.length > 50) && (
        <div className="row">
          <button disabled={!start} onClick={() => page(start - 50)}>
            Назад
          </button>
          <button
            disabled={list?.length <= 50}
            onClick={() => page(start + 50)}
          >
            Далее
          </button>
        </div>
      )}
    </>
  );
}
createRoot(document.querySelector("#root")).render(<App />);

if ("serviceWorker" in navigator)
  window.addEventListener("load", () =>
    navigator.serviceWorker.register("/sw.js").catch(() => {}),
  );
