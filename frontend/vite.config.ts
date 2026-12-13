/// <reference types="vitest/config" />
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const target = env.VITE_BACKEND_URL || "http://127.0.0.1:8000";
  return {
    plugins: [react()],
    resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
    // The browser only talks to /api on the dev server; Vite forwards it to FastAPI (no CORS needed, no keys in the browser).
    server: { port: 5173, fs: { allow: [".", "../docs"] }, proxy: { "/api": { target, changeOrigin: true } } },
    preview: { port: 5173, proxy: { "/api": { target, changeOrigin: true } } },
    test: { environment: "jsdom", globals: true, setupFiles: ["./src/test/setup.ts"], css: false },
  };
});
