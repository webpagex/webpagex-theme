#!/usr/bin/env node
/**
 * Enforces the ADR-0059 D1 public-contract boundary across `src/` and `scripts/`:
 * - Zero core monorepo path references
 * - Inside `src/themes/<name>/`: only `"react"`, relative files inside the same
 *   Theme directory, or `import type ... from ".../contract/theme-api.ts"`
 * - Inside `src/contract/constants.mjs`: zero imports; `src/contract/theme-api.ts`:
 *   only re-export from `./constants.mjs`
 * - Inside `src/validator/` & `scripts/`: only `node:*` built-ins & repo-relative
 *   files; no third-party packages; no computed dynamic `import()` outside the CLI loader.
 */
import { lstatSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const DEFAULT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE_FILE_RE = /\.(?:[cm]?ts|[cm]?js)$/;
const FORBIDDEN_CORE_RE = new RegExp(`\\bapp${"s/"}(?:web${"pagex"}|control-${"plane"})\\/`);
const FORBIDDEN_CJS_RE = new RegExp(
  `\\bre${"quire"}\\s*(?:\\(|\\.)|\\bcreateRe${"quire"}\\b|\\bmod${"ule\\.exports"}\\b|\\bex${"ports"}\\.`,
);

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
}

function listFiles(baseDir, label) {
  assertRealDir(baseDir, label);
  const out = [];
  const visit = rel => {
    const dir = rel ? path.join(baseDir, rel) : baseDir;
    for (const name of readdirSync(dir).sort()) {
      const childRel = rel ? `${rel}/${name}` : name;
      const abs = path.join(baseDir, childRel);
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

/**
 * Replaces JS/TS line & block comments with spaces (preserving newlines) in
 * strict O(N) time while respecting string and template literals.
 */
function stripComments(source) {
  let out = "";
  let i = 0;
  const n = source.length;
  while (i < n) {
    const ch = source[i];
    const next = source[i + 1];
    if (ch === "\"" || ch === "'" || ch === "`") {
      const quote = ch;
      out += ch;
      i += 1;
      while (i < n) {
        const c = source[i];
        out += c;
        if (c === "\\" && i + 1 < n) {
          out += source[i + 1];
          i += 2;
          continue;
        }
        i += 1;
        if (c === quote) break;
      }
      continue;
    }
    if (ch === "/" && next === "/") {
      out += "  ";
      i += 2;
      while (i < n && source[i] !== "\n") {
        out += " ";
        i += 1;
      }
      continue;
    }
    if (ch === "/" && next === "*") {
      out += "  ";
      i += 2;
      while (i < n && !(source[i] === "*" && source[i + 1] === "/")) {
        out += source[i] === "\n" ? "\n" : " ";
        i += 1;
      }
      if (i + 1 < n) {
        out += "  ";
        i += 2;
      }
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

function isTypeOnlyImportClause(clause) {
  if (/^type(?:\s+\{|\s+\*\s+as\b|\s+(?!as\b)[A-Za-z_$])/.test(clause)) {
    return true;
  }
  const namedOnly = /^\{([\s\S]*)\}$/.exec(clause);
  if (!namedOnly) return false;
  const parts = namedOnly[1].split(",").map(p => p.trim()).filter(Boolean);
  return parts.length > 0 && parts.every(p => /^type\s+(?!as\b)[A-Za-z_$]/.test(p));
}

function skipWs(str, pos) {
  let i = pos;
  while (i < str.length && /\s/.test(str[i])) i += 1;
  return i;
}

function readStringLiteral(str, pos) {
  const quote = str[pos];
  if (quote !== "\"" && quote !== "'") return null;
  let i = pos + 1;
  let val = "";
  while (i < str.length) {
    const c = str[i];
    if (c === "\\" && i + 1 < str.length) {
      val += str[i + 1];
      i += 2;
      continue;
    }
    if (c === quote) return { value: val, end: i + 1 };
    if (c === "\n") return null;
    val += c;
    i += 1;
  }
  return null;
}

/**
 * Linear O(N) import/export scanner over comment-stripped source:
 * detects static imports (`from "..."` and side-effect `import "..."`) even when
 * chained on one line (`; import ...`) or followed by trailing comments, plus
 * dynamic `import(...)` calls (both literal and computed).
 */
function scanModuleImports(source) {
  const clean = stripComments(source);
  const statics = [];
  const dynamics = [];
  let i = 0;
  const n = clean.length;
  let atStatementStart = true;

  while (i < n) {
    const ch = clean[i];
    if (ch === "\"" || ch === "'" || ch === "`") {
      const quote = ch;
      i += 1;
      while (i < n) {
        if (clean[i] === "\\" && i + 1 < n) {
          i += 2;
          continue;
        }
        const c = clean[i];
        i += 1;
        if (c === quote) break;
      }
      atStatementStart = false;
      continue;
    }

    if (ch === ";" || ch === "\n" || ch === "}") {
      atStatementStart = true;
      i += 1;
      continue;
    }
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }

    const isIdentChar = c => /[A-Za-z0-9_$]/.test(c);
    const prevIsBoundary = i === 0 || !isIdentChar(clean[i - 1]);

    // Check dynamic `import(...)` anywhere at an identifier boundary (excluding `import.meta`)
    if (prevIsBoundary && clean.startsWith("import", i) && !isIdentChar(clean[i + 6] ?? "")) {
      const afterKw = skipWs(clean, i + 6);
      if (clean[afterKw] === "(") {
        const argStart = skipWs(clean, afterKw + 1);
        const strLit = readStringLiteral(clean, argStart);
        if (strLit) {
          const afterLit = skipWs(clean, strLit.end);
          if (clean[afterLit] === ")" || clean[afterLit] === ",") {
            dynamics.push({ computed: false, specifier: strLit.value });
            i = afterLit + 1;
            atStatementStart = false;
            continue;
          }
        }
        dynamics.push({ computed: true, specifier: null });
        i = afterKw + 1;
        atStatementStart = false;
        continue;
      }
    }

    // Check static `import ...` or `export ...` at statement start
    if (atStatementStart && (
      (clean.startsWith("import", i) && /\s|["'{*]/.test(clean[i + 6] ?? ""))
      || (clean.startsWith("export", i) && /\s|\{|\*/.test(clean[i + 6] ?? ""))
    )) {
      const kind = clean.slice(i, i + 6);
      let j = skipWs(clean, i + 6);
      if (kind === "import" && (clean[j] === "\"" || clean[j] === "'")) {
        const lit = readStringLiteral(clean, j);
        if (lit) {
          statics.push({ kind: "import", clause: "", specifier: lit.value, isTypeOnly: false });
          i = lit.end;
          atStatementStart = false;
          continue;
        }
      }

      // Scan ahead up to `;` or unbalanced top-level end within this statement to find `from "..."`
      const clauseStart = j;
      let braceDepth = 0;
      let foundFrom = null;
      while (j < n) {
        const c = clean[j];
        if (c === "\"" || c === "'") {
          const lit = readStringLiteral(clean, j);
          if (!lit) break;
          j = lit.end;
          continue;
        }
        if (c === "{") braceDepth += 1;
        else if (c === "}") {
          if (braceDepth === 0) break;
          braceDepth -= 1;
        } else if (c === ";" && braceDepth === 0) {
          break;
        } else if (c === "\n" && braceDepth === 0) {
          // Stop on newline if statement has no multi-line `{}` block open
          break;
        }
        if (
          braceDepth === 0
          && clean.startsWith("from", j)
          && (j === clauseStart || !isIdentChar(clean[j - 1]))
          && (/\s|["']/.test(clean[j + 4] ?? ""))
        ) {
          const specPos = skipWs(clean, j + 4);
          const lit = readStringLiteral(clean, specPos);
          if (lit) {
            const clause = clean.slice(clauseStart, j).trim();
            foundFrom = { clause, specifier: lit.value, end: lit.end };
            break;
          }
        }
        j += 1;
      }
      if (foundFrom) {
        statics.push({
          kind,
          clause: foundFrom.clause,
          specifier: foundFrom.specifier,
          isTypeOnly: kind === "import" && isTypeOnlyImportClause(foundFrom.clause),
        });
        i = foundFrom.end;
        atStatementStart = false;
        continue;
      }
    }

    atStatementStart = false;
    i += 1;
  }

  return { statics, dynamics };
}

export function verifyThemeBoundary(repoRoot = DEFAULT_ROOT) {
  const root = realpathSync(path.resolve(repoRoot));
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
      const commentStripped = stripComments(source);

      if (FORBIDDEN_CORE_RE.test(source)) {
        violations.push(`${repoRel}: references core monorepo paths`);
      }
      if (FORBIDDEN_CJS_RE.test(commentStripped)) {
        violations.push(`${repoRel}: CommonJS module loader is forbidden`);
      }

      const { statics, dynamics } = scanModuleImports(source);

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
