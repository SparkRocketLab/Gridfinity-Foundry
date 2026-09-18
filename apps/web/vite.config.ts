import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const host = process.env.TAURI_DEV_HOST;

export default defineConfig({
  plugins: [react()],
  // Prevent Vite from clearing the terminal so Rust/Tauri errors stay visible.
  clearScreen: false,
  server: {
    port: 5173,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      ignored: ["**/src-tauri/**"],
    },
  },
  envPrefix: ["VITE_", "TAURI_ENV_*"],
  build: {
    target:
      process.env.TAURI_ENV_PLATFORM === "windows" ? "chrome105" : "safari13",
    minify: process.env.TAURI_ENV_DEBUG ? false : "esbuild",
    sourcemap: !!process.env.TAURI_ENV_DEBUG,
  },
  worker: {
    format: "es",
  },
  optimizeDeps: {
    exclude: [
      "@gridfinity-studio/app-core",
      "@gridfinity-studio/document",
      "@gridfinity-studio/exporters",
      "@gridfinity-studio/geometry",
      "@gridfinity-studio/gridfinity",
      "@gridfinity-studio/vision",
      "@gridfinity-studio/labels",
      "replicad",
      "replicad-opencascadejs",
    ],
    include: ["heic2any"],
  },
});
