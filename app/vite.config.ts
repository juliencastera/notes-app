import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vitest/config";

import { themesCss } from "./src/lib/themes.ts";

const THEMES = "virtual:themes.css";

export default defineConfig(({ mode }) => ({
  plugins: [
    svelte(),
    {
      name: "themes",
      resolveId: (id) => (id === THEMES ? `\0${id}` : undefined),
      load: (id) => (id === `\0${THEMES}` ? themesCss() : undefined),
    },
  ],
  // Sans quoi les essais recevraient la version de Svelte faite pour un serveur, qui n'affiche rien.
  resolve: mode === "test" ? { conditions: ["browser"] } : {},
  clearScreen: false,
  server: { port: 5183, strictPort: true, watch: { ignored: ["**/src-tauri/**"] } },
  // La WebView est celle du système (Edge) : inutile de viser des navigateurs plus anciens.
  build: { target: "es2023" },
  test: {
    environment: "jsdom",
    include: ["tests/**/*.test.ts"],
    // `themes.test.ts` relit la feuille de style, que vitest viderait.
    css: { include: [/app\.css/] },
    // Ne sert qu'à arrêter un essai bloqué : les machines de GitHub sont bien plus lentes qu'un PC.
    testTimeout: 60_000,
  },
}));
