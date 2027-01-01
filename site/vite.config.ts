import { brotliCompressSync, constants, gzipSync } from "node:zlib";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { createServer, defineConfig, type Plugin, type ViteDevServer } from "vite";

import { themesCss } from "../app/src/lib/themes.ts";

/** Les vraies couleurs de l'application, pour la partie qui montre ses thèmes. */
const themes: Plugin = {
  name: "themes",
  enforce: "pre",
  transform: {
    filter: { id: /site\.css$/ },
    handler: (css) => css.replace("/* @themes */", () => themesCss().replace(/^(?!\[data-theme).*$/gm, "").trim()),
  },
};

/** Svelte ne sert qu'ici : la page part en HTML, et le navigateur ne reçoit que `main.ts`. */
function prerender(): Plugin {
  let server: ViteDevServer | undefined;
  return {
    name: "prerender",
    configureServer: (dev) => void (server = dev),
    async transformIndexHtml(html, { path }) {
      const own = server ? undefined : await createServer({ server: { middlewareMode: true, ws: false }, appType: "custom", logLevel: "error" });
      try {
        const { page, lost } = (await (server ?? own)!.ssrLoadModule("/src/page.ts")) as typeof import("./src/page.ts");
        const { head, body } = path.endsWith("/404.html") ? lost() : page();
        return html.replace("<!--head-->", () => head).replace("<!--page-->", () => body);
      } finally {
        await own?.close();
      }
    },
    handleHotUpdate({ file, server }) {
      if (/\.svelte$|content\.ts$/.test(file)) server.ws.send({ type: "full-reload" });
    },
  };
}

/** Le serveur envoie ces copies telles quelles, sans recompresser à chaque visite. */
const compressed: Plugin = {
  name: "compressed",
  apply: "build",
  writeBundle() {
    const out = join(import.meta.dirname, "dist");
    for (const file of readdirSync(out, { recursive: true, encoding: "utf8" })) {
      if (!/\.(html|css|js|svg|xml|txt|webmanifest)$/.test(file)) continue;
      const data = readFileSync(join(out, file));
      writeFileSync(join(out, `${file}.gz`), gzipSync(data, { level: 9 }));
      writeFileSync(join(out, `${file}.br`), brotliCompressSync(data, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }));
    }
  },
};

export default defineConfig({
  plugins: [svelte(), themes, prerender(), compressed],
  server: { port: 5184, strictPort: true, fs: { allow: [".."] } },
  preview: { port: 5185, strictPort: true },
  build: { target: "es2022", modulePreload: { polyfill: false }, assetsInlineLimit: 0, rolldownOptions: { input: ["index.html", "404.html"] } },
});
