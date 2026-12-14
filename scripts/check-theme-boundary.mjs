#!/usr/bin/env node
/**
 * Enforces the ADR-0059 D1 public-contract boundary across `src/` and `scripts/`:
 * - Zero core monorepo path references
 * - Inside `src/themes/<name>/`: only `"react"`, relative files inside the same
 *   Theme directory, or `import type ... from ".../contract/theme-api.ts"`;
 *   zero dynamic `import()`, zero `eval`/`Function`/`fetch`/`globalThis`/`process`/CJS
 * - Inside `src/contract/constants.mjs`: zero imports; `src/contract/theme-api.ts`:
 *   only re-export from `./constants.mjs`
 * - Inside `src/validator/` & `scripts/`: only `node:*` built-ins & repo-relative
 *   files; no third-party packages; no computed dynamic `import()` outside the CLI loader.
 */
import { lstatSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { analyzeModuleSource } from "../src/validator/js-lexer.mjs";

const DEFAULT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE_FILE_RE = /\.(?:[cm]?ts|[cm]?js)$/;
const FORBIDDEN_CORE_RE = new RegExp(`\\bapp${"s/"}(?:web${"pagex"}|control-${"plane"})\\/`);

function isCliEntrypoint(metaUrl, argv1 = process.argv[1]) {
  if (typeof argv1 !== "string" || argv1.length === 0) return false;
  try {
    return realpathSync(path.resolve(argv1)) === realpathSync(fileURLToPath(metaUrl));
  } catch {
    return false;
  }
}

function assertRealDir(dirPath, label) {
  let st;
  try {
    st = lstatSync(dirPath);
  } catch {
    throw new Error(`boundary_dir_missing:${label}`);
  }
  if (!st.isDirectory() || st.isSymbolicLink()) {
    throw new Error(`boundary_symlink_forbidden:${label}`);
  }
  return realpathSync(dirPath);
}

function listFiles(baseDir, label) {
  const realBase = assertRealDir(baseDir, label);
  const out = [];
  const visit = rel => {
    const dir = rel ? path.join(realBase, rel) : realBase;
    for (const name of readdirSync(dir).sort()) {
      const childRel = rel ? `${rel}/${name}` : name;
      const abs = path.join(realBase, childRel);
      const st = lstatSync(abs);
      if (st.isSymbolicLink()) {
        throw new Error(`boundary_symlink_forbidden:${label}/${childRel}`);
      }
      if (st.isDirectory()) {
        visit(childRel);
      } else if (st.isFile() && SOURCE_FILE_RE.test(name)) {
        out.push(childRel);
      }
    }
  };
  visit("");
  return out;
}

export function verifyThemeBoundary(repoRoot = DEFAULT_ROOT) {
  const unresolvedRoot = path.resolve(repoRoot);
  const rootStat = lstatSync(unresolvedRoot);
  if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) {
    throw new Error("boundary_symlink_forbidden:root");
  }
  const root = realpathSync(unresolvedRoot);
  const violations = [];
  let scannedFiles = 0;

  for (const top of ["src", "scripts"]) {
    const baseDir = path.join(root, top);
    const files = listFiles(baseDir, top);
    for (const rel of files) {
      scannedFiles += 1;
      const repoRel = `${top}/${rel}`;
      const abs = path.join(baseDir, rel);
      const source = readFileSync(abs, "utf8");

      if (FORBIDDEN_CORE_RE.test(source)) {
        violations.push(`${repoRel}: references core monorepo paths`);
      }

      const { statics, dynamics, forbiddenCalls } = analyzeModuleSource(source);
      const cjsHits = forbiddenCalls.filter(c => c.kind === "commonjs");
      if (cjsHits.length > 0) {
        violations.push(`${repoRel}: CommonJS module loader is forbidden (${cjsHits[0].name})`);
      }

      if (repoRel === "src/contract/constants.mjs") {
        if (statics.length > 0 || dynamics.length > 0) {
          violations.push(`${repoRel}: contract constants module must have zero imports`);
        }
        continue;
      }

      if (repoRel.startsWith("src/contract/")) {
        if (dynamics.length > 0) {
          violations.push(`${repoRel}: dynamic import() is forbidden in contract`);
        }
        for (const bad of forbiddenCalls) {
          violations.push(`${repoRel}: forbidden runtime API "${bad.name}"`);
        }
        for (const imp of statics) {
          if (repoRel === "src/contract/theme-api.ts" && imp.specifier === "./constants.mjs") {
            continue;
          }
          violations.push(`${repoRel}: contract modules may only reference ./constants.mjs`);
        }
        continue;
      }

      if (repoRel.startsWith("src/themes/")) {
        if (dynamics.length > 0) {
          violations.push(`${repoRel}: dynamic import() is forbidden in themes`);
        }
        for (const bad of forbiddenCalls) {
          violations.push(`${repoRel}: forbidden ambient/dynamic execution call "${bad.name}"`);
        }
        const parts = repoRel.split("/");
        const themeName = parts[2];
        const themeDir = path.join(root, "src/themes", themeName);
        const contractApiPath = path.join(root, "src/contract/theme-api.ts");

        for (const imp of statics) {
          if (imp.specifier === "react") {
            continue;
          }
          if (!imp.specifier.startsWith(".")) {
            violations.push(`${repoRel}: forbidden external package import "${imp.specifier}"`);
            continue;
          }
          const target = path.resolve(path.dirname(abs), imp.specifier);
          if (target === contractApiPath) {
            if (!imp.isTypeOnly) {
              violations.push(`${repoRel}: must import contract/theme-api.ts as types only (\`import type\`)`);
            }
            continue;
          }
          const relToTheme = path.relative(themeDir, target);
          if (relToTheme.startsWith("..") || path.isAbsolute(relToTheme)) {
            violations.push(`${repoRel}: relative import "${imp.specifier}" escapes theme directory`);
          }
        }
        continue;
      }

      if (!repoRel.startsWith("src/validator/") && !repoRel.startsWith("scripts/")) {
        violations.push(`${repoRel}: unexpected source directory outside contract/themes/validator/scripts`);
        continue;
      }

      // src/validator/** and scripts/**
      for (const dyn of dynamics) {
        if (dyn.computed) {
          // Only validate-theme.mjs CLI may dynamically load the user-provided theme file URL.
          if (repoRel !== "src/validator/validate-theme.mjs") {
            violations.push(`${repoRel}: computed dynamic import() is forbidden`);
          }
          continue;
        }
        if (dyn.specifier.startsWith("node:")) continue;
        if (!dyn.specifier.startsWith(".")) {
          violations.push(`${repoRel}: tooling/validator may not import third-party package "${dyn.specifier}"`);
          continue;
        }
        const target = path.resolve(path.dirname(abs), dyn.specifier);
        const relToRepo = path.relative(root, target);
        if (relToRepo.startsWith("..") || path.isAbsolute(relToRepo)) {
          violations.push(`${repoRel}: relative import "${dyn.specifier}" escapes repository root`);
        }
      }
      for (const imp of statics) {
        if (imp.specifier.startsWith("node:")) continue;
        if (!imp.specifier.startsWith(".")) {
          violations.push(`${repoRel}: tooling/validator may not import third-party package "${imp.specifier}"`);
          continue;
        }
        const target = path.resolve(path.dirname(abs), imp.specifier);
        const relToRepo = path.relative(root, target);
        if (relToRepo.startsWith("..") || path.isAbsolute(relToRepo)) {
          violations.push(`${repoRel}: relative import "${imp.specifier}" escapes repository root`);
        }
      }
    }
  }

  if (violations.length > 0) {
    throw new Error(`theme_boundary_violation:\n${violations.join("\n")}`);
  }
  return { ok: true, scannedFiles };
}

if (isCliEntrypoint(import.meta.url)) {
  try {
    const res = verifyThemeBoundary();
    process.stdout.write(`THEME_BOUNDARY_PASS files=${res.scannedFiles}\n`);
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
