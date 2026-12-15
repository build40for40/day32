import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: "../../workers/mcp/wrangler.jsonc" },
      miniflare: {
        bindings: { ANTHROPIC_API_KEY: "fake-anthropic-api-key", WORKOS_API_KEY: "fake-workos-api-key" },
      },
    }),
  ],
  test: {
    root: import.meta.dirname,
    include: ["**/*.test.ts"],
  },
});
