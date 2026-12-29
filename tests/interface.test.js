import { JSDOM } from "jsdom";
import { test } from "node:test";
import assert from "node:assert/strict";
import { database } from "../scripts/local-db.mjs";
import { api } from "../src/api.js";
import { build } from "esbuild";
import { readFileSync } from "node:fs";
const script = (
  await build({
    entryPoints: ["src/client.jsx"],
    bundle: true,
    write: false,
    define: { "process.env.NODE_ENV": '"production"' },
  })
).outputFiles[0].text;
const db = database();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function open(auth) {
  const dom = new JSDOM(readFileSync("src/index.html", "utf8"), {
    url: "https://test/",
    pretendToBeVisual: true,
    runScripts: "outside-only",
  });
  const w = dom.window,
    d = w.document;
  w.AbortSignal = AbortSignal;
  w.AbortController = AbortController;
  w.HTMLMediaElement.prototype.play = async () => {};
  w.HTMLMediaElement.prototype.pause = () => {};
  w.fetch = async (path, init) =>
    api(new Request("https://test" + path, init), db, auth);
  w.eval(script);
  await wait(80);
  const find = (sel) => d.querySelector(sel);
  const press = async (sel) => {
    const el = find(sel);
    assert.ok(el, sel + " missing in " + d.body.textContent);
    el.click();
    await wait(40);
  };
  const byText = async (s) => {
    const el = [...d.querySelectorAll("button")].find(
      (b) => b.textContent === s,
    );
    assert.ok(el, s + " missing in " + d.body.textContent);
    el.click();
    await wait(45);
  };
  return { w, d, find, press, byText };
}
test("guest board, bot, move and reply, resign, login", async () => {
  const { w, d, press, find, byText } = await open(null);
  try {
    assert.equal(d.querySelectorAll(".type").length, 0);
    assert.equal(find(".timeGrid"), null);
    await press(".battle");
    assert.equal(d.querySelectorAll(".type").length, 3);
    await press(".primary");
    assert.ok(find(".signin input"));
    await press(".dialog header button");
    await press(".t2");
    await press(".primary");
    await press("[aria-label=e2]");
    assert.equal(d.querySelectorAll(".dot").length, 2);
    await press("[aria-label=e4]");
    await wait(780);
    assert.equal(d.querySelectorAll(".moves button").length, 2);
    await byText("Сдаться");
    await press(".dialog .primary");
    assert.ok(find(".roast"));
    assert.equal(find(".lossLayer"), null);
    await press(".match .primary");
    assert.ok(find(".lobby"));
  } finally {
    w.close();
  }
});
test("two profiles meet and make a move", async () => {
  const a = await open("abc"),
    b = await open("xyz");
  try {
    await a.press(".battle");
    await b.press(".battle");
    await a.press(".primary");
    await b.press(".primary");
    await wait(1450);
    assert.ok(
      a.find(".match"),
      a.d.body.textContent + " AND " + b.d.body.textContent,
    );
    assert.ok(b.find(".match"));
    const [white, black] = a
      .find(".running")
      .closest(".player")
      .querySelector(".portrait i")
      ? [a, b]
      : [b, a];
    let confirmed = false;
    const normal = white.w.fetch;
    white.w.fetch = async (path, init) => {
      if (JSON.parse(init.body).op === "move") {
        await wait(300);
        confirmed = true;
      }
      return normal(path, init);
    };
    await white.press("[aria-label=e2]");
    await white.press("[aria-label=e4]");
    assert.equal(confirmed, false);
    assert.equal(white.find(".moves button").textContent, "e4");
    await wait(1450);
    assert.equal(black.find(".moves button")?.textContent, "e4");
    await black.byText("Сдаться");
    await black.press(".dialog .primary");
    await wait(1500);
    assert.equal(white.find("h1").textContent, "Победа");
    assert.match(
      white.find(".winLayer .lossLine").textContent,
      /сдался|сдачи/iu,
    );
  } finally {
    a.w.close();
    b.w.close();
  }
});
test("friends by ID, message and reply in the UI", async () => {
  const a = await open("fox"),
    b = await open("cat");
  function input(user, selector, text) {
    const el = user.find(selector);
    Object.getOwnPropertyDescriptor(
      user.w.HTMLInputElement.prototype,
      "value",
    ).set.call(el, text);
    el.dispatchEvent(new user.w.Event("input", { bubbles: true }));
  }
  try {
    await a.byText("Друзья");
    const id = b.find(".account small").textContent.split(" ")[1];
    input(a, "input", id);
    await a.press(".search button");
    await a.byText("Добавить");
    await b.byText("Друзья");
    await b.byText("Принять");
    await b.press('[title="Написать"]');
    input(b, "input", "Давай сыграем?");
    await b.press('[aria-label="Отправить"]');
    await a.press("nav button:nth-child(3)");
    await a.press(".dialog .person");
    assert.ok(a.find(".bubble").textContent.includes("Давай сыграем?"));
    const normal = a.w.fetch;
    let sent = false;
    a.w.fetch = async (path, init) => {
      if (JSON.parse(init.body).op === "send") {
        await wait(200);
        sent = true;
      }
      return normal(path, init);
    };
    input(a, "input", "Да!");
    await a.press('[aria-label="Отправить"]');
    assert.ok(a.find(".bubble.out").textContent.includes("Да!"));
    assert.equal(sent, false);
    input(a, "input", "Начинай");
    await a.press('[aria-label="Отправить"]');
    assert.equal(a.d.querySelectorAll(".bubble.out").length, 2);
    await wait(1050);
    assert.equal(b.d.querySelectorAll(".bubble:not(.out)").length, 2);
    assert.equal(a.d.querySelectorAll(".bubble.out").length, 2);
  } finally {
    a.w.close();
    b.w.close();
  }
});
test("new lobby changes clock, music and banter settings", async () => {
  const { w, press, find, byText } = await open(null);
  try {
    await press(".battle");
    await byText("3 мин");
    assert.ok(find(".timeLine .picked").textContent.includes("3 мин"));
    await press(".sound");
    assert.equal(w.localStorage.getItem("arenaMusic"), "false");
    await press('[aria-label="Настройки"]');
    await byText("Реплики после партии");
    assert.equal(w.localStorage.getItem("banter"), "false");
  } finally {
    w.close();
  }
});
test("Aksay profile, optional city and checkmate celebration", async () => {
  const a = await open("mate-A"),
    b = await open("mate-B");
  const refresh = async (player) => {
    player.d.dispatchEvent(new player.w.Event("visibilitychange"));
    await wait(80);
  };
  try {
    assert.match(a.find(".tagline").textContent, /В Аксае/);
    await a.press(".account");
    const field = a.find(".city input");
    Object.getOwnPropertyDescriptor(
      a.w.HTMLInputElement.prototype,
      "value",
    ).set.call(field, "Аксай");
    field.dispatchEvent(new a.w.Event("input", { bubbles: true }));
    await a.byText("Сохранить");
    await b.byText("Рейтинг");
    assert.match(b.find(".dialog").textContent, /Аксай/);
    await b.press(".dialog header button");
    await a.press(".battle");
    await b.press(".battle");
    await a.press(".launch .primary");
    await b.press(".launch .primary");
    await refresh(a);
    const [white, black] = a
      .find(".running")
      .closest(".player")
      .querySelector(".portrait i")
      ? [a, b]
      : [b, a];
    for (const [player, next, from, to] of [
      [white, black, "f2", "f3"],
      [black, white, "e7", "e5"],
      [white, black, "g2", "g4"],
      [black, white, "d8", "h4"],
    ]) {
      await player.press("[aria-label=" + from + "]");
      await player.press("[aria-label=" + to + "]");
      await refresh(next);
    }
    assert.equal(
      black.find(".winLayer .lossHeading").textContent,
      "Шах и мат!",
    );
    assert.equal(
      black.find(".winLayer .lossLine").textContent,
      "«" + black.find(".praise").textContent + "»",
    );
    assert.match(black.find(".praise").textContent, /мат/iu);
    assert.ok(white.find(".roast"));
    assert.equal(white.find(".winLayer"), null);
    assert.equal(black.find(".lossLayer"), null);
    assert.equal(white.find(".lossHeading").textContent, "Тебе поставили мат");
    assert.equal(
      white.find(".lossLine").textContent,
      "«" + white.find(".roast").textContent + "»",
    );
    await refresh(white);
    await wait(2020);
    assert.ok(white.find(".lossLayer"));
    await wait(800);
    assert.equal(white.find(".lossLayer"), null);
    assert.equal(black.find(".winLayer"), null);
    assert.ok(white.find(".roast"));
    await black.press(".brand");
    await white.press("nav [aria-label=Играть]");
    assert.ok(black.find(".lobby"));
    assert.ok(white.find(".lobby"));
    await refresh(black);
    assert.ok(black.find(".lobby"));
  } finally {
    a.w.close();
    b.w.close();
  }
});

test("live message and invitation banners without refreshing", async () => {
  const a = await open("alert-A"),
    b = await open("alert-B");
  try {
    const id = +a.find(".account small").textContent.split(" ")[1];
    const other = +b.find(".account small").textContent.split(" ")[1];
    const send = async (w, body) => {
      const r = await w.fetch("/api", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      assert.ok(r.ok);
      return r.json();
    };
    await send(a.w, { op: "friend", other, action: "add" });
    await send(b.w, { op: "friend", other: id, action: "accept" });
    await b.byText("Рейтинг");
    await send(a.w, { op: "send", other, body: "На блиц?" });
    await wait(640);
    assert.match(b.find(".notice").textContent, /На блиц/);
    await b.press(".peek");
    for (let i = 0; i < 25 && !b.find(".bubble"); i++) await wait(20);
    assert.match(b.find(".bubble").textContent, /На блиц/);
    await send(a.w, { op: "queue", mode: "3+2", other, rated: true });
    await wait(620);
    assert.match(b.find(".notice.challenge").textContent, /3 \+ 2/);
    await b.press(".challenge .mini");
    assert.ok(b.find(".board"));
    assert.equal(b.find(".notice"), null);
    await b.byText("Сдаться");
    await b.press(".dialog .primary");
  } finally {
    a.w.close();
    b.w.close();
  }
});
test("ignore off-turn clicks, allow normal replies and agreed draws", async () => {
  const a = await open("queue1"),
    b = await open("queue2");
  try {
    for (const p of [a, b]) {
      await p.press('[aria-label="Настройки"]');
      assert.doesNotMatch(
        p.find(".dialog").textContent,
        /Предварительные ходы/,
      );
      await p.press(".dialog header button");
      await p.press(".battle");
      await p.press(".launch .primary");
    }
    const refresh = async (p) => {
      p.d.dispatchEvent(new p.w.Event("visibilitychange"));
      await wait(150);
    };
    await refresh(a);
    await refresh(b);
    const [w, k] = a
      .find(".running")
      .closest(".player")
      .querySelector(".portrait i")
      ? [a, b]
      : [b, a];
    for (const sq of ["e7", "e5"]) await k.press("[aria-label=" + sq + "]");
    assert.equal(k.find(".square.selected"), null);
    await w.press("[aria-label=e2]");
    await w.press("[aria-label=e4]");
    await refresh(k);
    await refresh(w);
    assert.equal(w.d.querySelectorAll(".moves button").length, 1);
    assert.equal(k.d.querySelectorAll(".moves button").length, 1);
    await k.press("[aria-label=e7]");
    await k.press("[aria-label=e5]");
    await refresh(w);
    assert.match(w.find(".moves").textContent, /e5/);
    await w.byText("Предложить ничью");
    await refresh(k);
    await k.byText("Принять ничью");
    await refresh(w);
    for (const p of [w, k]) {
      assert.equal(p.find(".lossHeading").textContent, "Ничья");
      assert.ok(p.find(".lossLine"));
    }
  } finally {
    a.w.close();
    b.w.close();
  }
});

test("dedicated navigation and owner gate", async () => {
  const a = await open("route-owner");
  try {
    for (const route of ["friends", "chats", "top", "history", "admin"]) {
      a.w.location.hash = route;
      await wait(90);
      assert.ok(a.find(".routePage ." + route), route);
      assert.equal(a.find(".lobby"), null);
    }
    assert.ok(a.find(".adminForm input[type=password]"));
    await a.press(".brand");
    assert.ok(a.find(".lobby"));
    assert.equal(a.w.location.hash, "");
  } finally {
    a.w.close();
  }
});

test("drag a piece, lose the first move acknowledgement and reconnect without duplicating the move", async () => {
  const a = await open("drag1"),
    b = await open("drag2");
  try {
    for (const p of [a, b]) {
      await p.press(".battle");
      await p.press(".launch .primary");
    }
    await wait(400);
    const [w, k] = a
      .find(".running")
      .closest(".player")
      .querySelector(".portrait i")
      ? [a, b]
      : [b, a];
    const fetch = w.w.fetch;
    let tries = 0;
    w.w.fetch = async (path, init) => {
      const reply = await fetch(path, init);
      if (JSON.parse(init.body).op === "move" && ++tries === 1)
        throw new w.w.TypeError("Network lost");
      return reply;
    };
    const from = w.find("[aria-label=e2]");
    from.setPointerCapture = () => {};
    w.find(".board").getBoundingClientRect = () => ({
      top: 0,
      left: 0,
      width: 400,
      height: 400,
    });
    function pointer(event, y) {
      from.dispatchEvent(
        new w.w.PointerEvent(event, {
          pointerId: 1,
          button: 0,
          isPrimary: true,
          bubbles: true,
          clientX: 225,
          clientY: y,
        }),
      );
    }
    pointer("pointerdown", 325);
    pointer("pointermove", 285);
    await wait(60);
    assert.ok(w.find(".drag"));
    pointer("pointermove", 233);
    assert.match(w.find(".drag").style.transform, /233px/);
    pointer("pointerup", 225);
    await wait(160);
    k.w.dispatchEvent(new k.w.Event("online"));
    await wait(250);
    assert.equal(tries, 2);
    for (const p of [w, k]) {
      assert.equal(p.d.querySelectorAll(".moves button").length, 1);
      assert.equal(p.find(".moves button").textContent, "e4");
      assert.equal(p.find(".drag"), null);
    }
  } finally {
    a.w.close();
    b.w.close();
  }
});
