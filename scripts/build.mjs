#!/usr/bin/env node
/**
 * Builds `dist/` with compiled `.js` + `.d.ts` modules so `@webpagex/theme`
 * can be imported cleanly from `node_modules/` without Node type-stripping
 * or declaration resolution errors.
 */
import { execFileSync } from "node:child_process";
import { cpSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const ROOT = realpathSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."));
const DIST = path.join(ROOT, "dist");
const TSC_BIN = path.join(ROOT, "node_modules", ".bin", "tsc");

function rewriteDeclarationExtensions(dir) {
  for (const name of readdirSync(dir)) {
    const abs = path.join(dir, name);
    const st = lstatSync(abs);
    if (st.isDirectory()) {
      rewriteDeclarationExtensions(abs);
      continue;
    }
    if (!st.isFile() || !name.endsWith(".d.ts")) continue;
    const orig = readFileSync(abs, "utf8");
    const rewritten = orig.replace(/((?:from\s+|import\s*\(\s*)["']\.\.?\/[^"'\n]+)\.ts(["'])/g, "$1.js$2");
    if (rewritten !== orig) {
      writeFileSync(abs, rewritten, "utf8");
    }
  }
}

rmSync(DIST, { recursive: true, force: true });
execFileSync(TSC_BIN, ["-p", path.join(ROOT, "tsconfig.build.json")], {
  cwd: ROOT,
  stdio: "inherit",
});
mkdirSync(path.join(DIST, "contract"), { recursive: true });
cpSync(path.join(ROOT, "src/contract/constants.mjs"), path.join(DIST, "contract/constants.mjs"));
cpSync(path.join(ROOT, "src/contract/constants.d.mts"), path.join(DIST, "contract/constants.d.mts"));
rewriteDeclarationExtensions(DIST);
process.stdout.write("THEME_BUILD_PASS dist=dist\n");
