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
    exclude: [
      "@gridfinity-studio/app-core",
      "@gridfinity-studio/document",
      "@gridfinity-studio/exporters",
      "@gridfinity-studio/geometry",
      "@gridfinity-studio/gridfinity",
      "@gridfinity-studio/packing",
      "@gridfinity-studio/vision",
      "replicad",
      "replicad-opencascadejs",
    ],
    include: ["heic2any"],
  },
});
