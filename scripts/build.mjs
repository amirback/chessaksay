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
const html = readFileSync("src/index.html", "utf8");
const js = await bundle("src/client.jsx"),
  css = await bundle("src/style.css");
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
        "/app.js": [js, "text/javascript"],
        "/style.css": [css, "text/css"],
      }) +
      ";",
  },
});
writeFileSync("dist/server/index.js", worker);
