import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { database } from "./local-db.mjs";
import "./build.mjs";
import app from "../dist/server/index.js";
const DB = database("club.sqlite");
createServer(async (req, res) => {
  try {
    const body = [];
    for await (const chunk of req) body.push(chunk);
    const headers = new Headers(req.headers);
    headers.delete("oai-authenticated-user-id");
    const token =
      req.headers.cookie?.match(/(?:^|; )localid=([a-f0-9-]{36})/)?.[1] ||
      randomUUID();
    res.setHeader(
      "Set-Cookie",
      "localid=" + token + "; Path=/; HttpOnly; SameSite=Lax",
    );
    headers.set("oai-authenticated-user-id", token);
    const reply = await app.fetch(
      new Request("http://" + req.headers.host + req.url, {
        method: req.method,
        headers,
        body: body.length ? Buffer.concat(body) : undefined,
      }),
      { DB },
    );
    res.writeHead(reply.status, Object.fromEntries(reply.headers));
    res.end(Buffer.from(await reply.arrayBuffer()));
  } catch (e) {
    console.error(e);
    res.writeHead(500);
    res.end();
  }
}).listen(
  Number(
    process.argv.includes("--port")
      ? process.argv[process.argv.indexOf("--port") + 1]
      : process.env.PORT,
  ) || 3000,
  process.argv.includes("--host")
    ? process.argv[process.argv.indexOf("--host") + 1]
    : process.env.HOST || "0.0.0.0",
);
