import { defineConfig } from "vitest/config";
import { resolve } from "path";

export default defineConfig({
  resolve: {
    alias: {
      "@datazen/shared": resolve(__dirname, "packages/shared/src"),
      "@corpus/shared": resolve(__dirname, "packages/shared/src"),
    },
  },
  test: {
    include: ["tests/unit/**/*.test.ts"],
    exclude: ["**/node_modules/**", "**/dist/**"],
    environment: "node",
  },
});
