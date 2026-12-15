import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import { loadSkillTexts, loadSuite } from "./suite.ts";

const evalsDir = fileURLToPath(new URL("..", import.meta.url));
const repoDir = fileURLToPath(new URL("../..", import.meta.url));
const settings = process.env.EVAL_SETTINGS ?? "{}";
const live = (JSON.parse(settings) as { mode?: string }).mode === "live";

export default defineConfig({
  root: evalsDir,
  plugins: [
    cloudflareTest({
      wrangler: { configPath: "../workers/mcp/wrangler.jsonc" },
      miniflare: {
        bindings: {
          // The brain's own key stays empty so no dream pass runs: these evals cover the skills, not the dream.
          ANTHROPIC_API_KEY: "",
          WORKOS_API_KEY: "fake-workos-api-key",
          EVAL_SETTINGS: settings,
          EVAL_SUITE: JSON.stringify(loadSuite(evalsDir)),
          EVAL_SKILLS: JSON.stringify(loadSkillTexts(repoDir)),
          EVAL_ANTHROPIC_API_KEY: live ? (process.env.ANTHROPIC_API_KEY ?? "") : "",
        },
      },
    }),
  ],
  test: {
    include: ["harness/run.eval.ts"],
    testTimeout: 6 * 60 * 60_000,
    hookTimeout: 120_000,
    reporters: ["default", "./harness/reporter.ts"],
  },
});
