import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vitest/config";

import { themesCss } from "./src/lib/themes.ts";

const THEMES = "virtual:themes.css";

export default defineConfig({
  plugins: [
    svelte(),
    {
      name: "themes",
      resolveId: (id) => (id === THEMES ? `\0${id}` : undefined),
      load: (id) => (id === `\0${THEMES}` ? themesCss() : undefined),
    },
  ],
  clearScreen: false,
  server: { port: 5183, strictPort: true, watch: { ignored: ["**/src-tauri/**"] } },
  // La WebView est celle du système (Edge) : inutile de viser des navigateurs plus anciens.
  build: { target: "es2023" },
  // `css` : `themes.test.ts` relit la feuille de style, que vitest viderait.
  test: { environment: "jsdom", include: ["tests/**/*.test.ts"], css: { include: [/app\.css/] } },
});
