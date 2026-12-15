import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  root: fileURLToPath(new URL("..", import.meta.url)),
  test: {
    include: ["harness/**/*.test.ts", "graders/**/*.test.ts", "judge/**/*.test.ts", "report/**/*.test.ts"],
    environment: "node",
  },
});
