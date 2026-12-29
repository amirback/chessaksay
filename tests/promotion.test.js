import { JSDOM } from "jsdom";
import { test } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { Chess } from "chess.js";
import { preview, allowed } from "../src/premove.js";
test("promotion picker contains four independent controls and supports underpromotion", async () => {
  const dom = new JSDOM("<main></main>", {
    runScripts: "outside-only",
    pretendToBeVisual: true,
  });
  const w = dom.window;
  try {
    const { outputFiles } = await build({
      stdin: {
        contents: `
 import React from 'react';import {createRoot} from 'react-dom/client';
 import Board from './src/board';import {Chess} from 'chess.js';
 const board=new Chess("4k3/7P/8/8/8/8/8/4K3 w - - 0 1");
 createRoot(document.querySelector("main")).render(<Board board={board} enabled onMove={m=>window.move=m}/>)`,
        loader: "jsx",
        resolveDir: process.cwd(),
      },
      bundle: true,
      write: false,
      define: { "process.env.NODE_ENV": '"production"' },
    });
    w.eval(outputFiles[0].text);
    const wait = () => new Promise((r) => setTimeout(r, 60));
    await wait();
    for (const s of ["h7", "h8"]) {
      w.document.querySelector("[aria-label=" + s + "]").click();
      await wait();
    }
    assert.equal(w.document.querySelectorAll(".promotion button").length, 4);
    w.document.querySelector('[aria-label="Конь"]').click();
    await wait();
    assert.equal(w.move.promotion, "n");
    assert.equal(w.document.querySelector(".promotion"), null);
  } finally {
    w.close();
  }
});
test("cancel an obstructed premove", () => {
  const b = new Chess();
  b.move("e4");
  const m = { from: "e4", to: "e5" };
  assert.ok(preview(b, "w", [m]));
  b.move("e5");
  assert.equal(allowed(b, m), false);
});
