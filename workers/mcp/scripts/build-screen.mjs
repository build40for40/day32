import { build } from "esbuild";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = new URL("../", import.meta.url);
const brand = new URL("../../brand/", root);
const SLOT = "<!-- screen script -->";
const TOKENS_SLOT = "<!-- brand tokens -->";

/** zod, which the MCP Apps SDK validates messages with, bundles every language's error messages. The screen only needs English. */
const englishOnlyZod = {
  name: "english-only-zod",
  setup(build) {
    build.onResolve({ filter: /\/locales\/index\.js$/ }, ({ path, resolveDir }) =>
      resolveDir.includes(`${"/"}zod${"/"}`) ? { path: join(resolveDir, path), namespace: "zod-locales" } : undefined,
    );
    build.onLoad({ filter: /.*/, namespace: "zod-locales" }, ({ path }) => ({
      contents: `export { default as en } from ${JSON.stringify(join(dirname(path), "en.js"))};`,
      resolveDir: dirname(path),
    }));
  },
};

const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL("screen/main.ts", root))],
  bundle: true,
  minify: true,
  format: "iife",
  target: "es2022",
  legalComments: "none",
  plugins: [englishOnlyZod],
  loader: { ".svg": "text" },
  write: false,
});
const script = outputFiles[0].text.replaceAll("</script", "<\\/script");
const template = await readFile(new URL("screen/index.html", root), "utf8");
for (const slot of [TOKENS_SLOT, SLOT]) if (!template.includes(slot)) throw new Error(`screen/index.html has no ${slot}`);
const tokens = await readFile(new URL("tokens.css", brand), "utf8");
const html = template.replace(TOKENS_SLOT, () => `<style>${tokens}</style>`).replace(SLOT, () => `<script>${script}</script>`);

await writeFile(
  new URL("src/mcp/screen-html.generated.ts", root),
  `// Built from screen/ by scripts/build-screen.mjs, which test, typecheck, dev and deploy all run first.\nexport const SCREEN_HTML = ${JSON.stringify(html)};\n`,
);
console.log(`Built the screen: ${Math.round(html.length / 1024)} KB`);
