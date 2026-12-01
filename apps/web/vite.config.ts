import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "path";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": resolve(__dirname, "./src"),
      "@datazen/shared": resolve(__dirname, "../../packages/shared/src"),
      "@corpus/shared": resolve(__dirname, "../../packages/shared/src"),
    },
  },
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: "http://localhost:8180",
        changeOrigin: true,
      },
      "/health": {
        target: "http://localhost:8180",
        changeOrigin: true,
      },
      "/ready": {
        target: "http://localhost:8180",
        changeOrigin: true,
      },
    },
  },
});
