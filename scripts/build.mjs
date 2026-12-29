import { build } from "esbuild";
import { readFileSync, writeFileSync, mkdirSync, cpSync } from "node:fs";
const bundle = async (entry, opts = {}) =>
  (
    await build({
      entryPoints: [entry],
      bundle: true,
      minify: true,
      write: false,
      loader: { ".woff2": "dataurl", ".webp": "dataurl" },
      define: { "process.env.NODE_ENV": '"production"' },
      ...opts,
    })
  ).outputFiles[0].text;
const binary = (name, mime) => {
  const data = readFileSync("assets/" + name);
  return [data.toString("base64"), mime, data.length];
};
const html = readFileSync("src/index.html", "utf8");
const js = await bundle("src/client.jsx"),
  css = await bundle("src/theme.css", {
    external: ["/kingdom.webp", "/towers.webp"],
  });
mkdirSync("dist/server", { recursive: true });
mkdirSync("dist/.openai", { recursive: true });
cpSync(".openai/hosting.json", "dist/.openai/hosting.json");
cpSync("drizzle", "dist/drizzle", { recursive: true });
const worker = await bundle("src/worker.js", {
  format: "esm",
  banner: {
    js:
      "const assets=" +
      JSON.stringify({
        "/": [html, "text/html"],
        "/kingdom.webp": binary("kingdom.webp", "image/webp"),
        "/champion.webp": binary("champion.webp", "image/webp"),
        "/towers.webp": binary("towers.webp", "image/webp"),
        "/groove.mp3": binary("groove.mp3", "audio/mpeg"),
        "/icon-192.png": binary("icon-192.png", "image/png"),
        "/icon-512.png": binary("icon-512.png", "image/png"),
        "/manifest.webmanifest": [
          readFileSync("src/manifest.webmanifest", "utf8"),
          "application/manifest+json",
        ],
        "/sw.js": [readFileSync("src/sw.js", "utf8"), "text/javascript"],
        "/app.js": [js, "text/javascript"],
        "/style.css": [css, "text/css"],
      }) +
      ";",
  },
});
writeFileSync("dist/server/index.js", worker);

// Netlify serves the same UI and forwards /api to the existing D1-backed Worker.
mkdirSync("dist/web", { recursive: true });
writeFileSync("dist/web/index.html", html);
writeFileSync("dist/web/app.js", js);
writeFileSync("dist/web/style.css", css);
for (const name of [
  "kingdom.webp",
  "towers.webp",
  "champion.webp",
  "groove.mp3",
  "icon-192.png",
  "icon-512.png",
])
  cpSync("assets/" + name, "dist/web/" + name);
for (const name of ["sw.js", "manifest.webmanifest"])
  cpSync("src/" + name, "dist/web/" + name);
