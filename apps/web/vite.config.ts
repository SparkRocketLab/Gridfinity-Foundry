import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
  },
  worker: {
    format: "es",
  },
  optimizeDeps: {
    exclude: ["@gridfinity-studio/geometry", "@gridfinity-studio/vision"],
    include: ["heic2any"],
  },
});
