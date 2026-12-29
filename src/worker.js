import { api } from "./api.js";
export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path === "/api") return api(request, env.DB);
    if (
      path === "/night.mp3" ||
      path.endsWith(".png") ||
      path.endsWith(".webp")
    ) {
      const file = assets[path];
      if (!file) return new Response("Not found", { status: 404 });
      const size = Number(file[2]);
      const range = request.headers.get("range")?.match(/^bytes=(\d+)-(\d*)$/);
      const start = range ? Number(range[1]) : 0,
        end =
          range && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
      if (start > end)
        return new Response(null, {
          status: 416,
          headers: { "Content-Range": "bytes */" + size },
        });
      const headers = {
        "Content-Type": file[1],
        "Accept-Ranges": "bytes",
        "Content-Length": String(end - start + 1),
        "Cache-Control": "public,max-age=86400",
      };
      if (range)
        headers["Content-Range"] = "bytes " + start + "-" + end + "/" + size;
      const base = Math.floor(start / 3);
      const binary = atob(
        file[0].slice(base * 4, Math.ceil((end + 1) / 3) * 4),
      );
      const buf = new Uint8Array(end - start + 1);
      for (let i = 0; i < buf.length; i++)
        buf[i] = binary.charCodeAt(i + start - base * 3);
      return new Response(request.method === "HEAD" ? null : buf, {
        status: range ? 206 : 200,
        headers,
      });
    }
    const asset = Object.hasOwn(assets, path) ? assets[path] : null;
    if (!asset) return new Response("Not found", { status: 404 });
    return new Response(asset[0], {
      headers: {
        "Content-Type": asset[1] + "; charset=utf-8",
        "Cache-Control": "no-cache",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "same-origin",
        "Content-Security-Policy":
          "default-src 'self'; media-src 'self' blob:; worker-src 'self'; img-src 'self' data:; font-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; object-src 'none'; base-uri 'self'",
      },
    });
  },
};
