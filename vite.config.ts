import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";

// tauri loads http://localhost:1420 in dev and ./dist when built
export default defineConfig({
  plugins: [react()],
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  clearScreen: false,
  server: { port: 1420, strictPort: true },
  envPrefix: ["VITE_", "TAURI_ENV_"],
  build: { target: "es2021", sourcemap: false, chunkSizeWarningLimit: 900 },
});
