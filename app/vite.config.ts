import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [svelte()],
  clearScreen: false,
  server: { port: 5183, strictPort: true, watch: { ignored: ["**/src-tauri/**"] } },
  // La WebView est celle du système (Edge) : inutile de viser des navigateurs plus anciens.
  build: { target: "es2023" },
  test: { environment: "jsdom", include: ["tests/**/*.test.ts"] },
});
