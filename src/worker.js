import { api } from "./api.js";
export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path === "/api")
      return api(
        request,
        env.DB,
        request.headers.get("oai-authenticated-user-id"),
      );
    const asset = Object.hasOwn(assets, path) ? assets[path] : null;
    if (!asset) return new Response("Not found", { status: 404 });
    return new Response(asset[0], {
      headers: {
        "Content-Type": asset[1] + "; charset=utf-8",
        "Cache-Control": "no-cache",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "same-origin",
        "Content-Security-Policy":
          "default-src 'self'; img-src 'self' data:; font-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; object-src 'none'; base-uri 'self'",
      },
    });
  },
};
