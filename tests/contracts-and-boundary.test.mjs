import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

import { verifyContractsLock } from "../scripts/check-contracts-lock.mjs";
import { verifyThemeBoundary } from "../scripts/check-theme-boundary.mjs";

const ROOT = realpathSync(path.resolve(import.meta.dirname, ".."));

test("verifyContractsLock passes on repository and rejects tampered, malformed, symlinked, or extra schemas", t => {
  const realRes = verifyContractsLock({ repoRoot: ROOT });
  assert.equal(realRes.ok, true);
  assert.equal(realRes.checkedFiles, 11);
  assert.equal(realRes.pcv, "1.0.0");
  assert.equal(realRes.themeApiVersion, "2");

  const dir = realpathSync(mkdtempSync(path.join(tmpdir(), "wpx-theme-lock-")));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  cpSync(path.join(ROOT, "contracts"), path.join(dir, "contracts"), { recursive: true });
  mkdirSync(path.join(dir, "src"), { recursive: true });
  cpSync(path.join(ROOT, "src/contract"), path.join(dir, "src/contract"), { recursive: true });

  assert.equal(verifyContractsLock({ repoRoot: dir }).ok, true);

  // Tampered schema file
  const pcvPath = path.join(dir, "contracts/pcv.v1.json");
  const origPcv = readFileSync(pcvPath, "utf8");
  writeFileSync(pcvPath, `${origPcv}\n`);
  assert.throws(() => verifyContractsLock({ repoRoot: dir }), /contracts_lock_digest_mismatch:pcv\.v1\.json/);
  writeFileSync(pcvPath, origPcv);

  // Extra unpinned schema file
  const roguePath = path.join(dir, "contracts/rogue.json");
  writeFileSync(roguePath, "{}");
  assert.throws(() => verifyContractsLock({ repoRoot: dir }), /contracts_lock_inventory_mismatch/);
  rmSync(roguePath);

  // Malformed contracts.lock.json shape & unsafe upstreamPath
  const lockPath = path.join(dir, "contracts/contracts.lock.json");
  const origLock = readFileSync(lockPath, "utf8");
  writeFileSync(lockPath, "{not-json");
  assert.throws(() => verifyContractsLock({ repoRoot: dir }), /contracts_lock_invalid_json/);

  const badUpstream = JSON.parse(origLock);
  badUpstream.files["pcv.v1.json"].upstreamPath = "schemas/evil\0.json";
  writeFileSync(lockPath, JSON.stringify(badUpstream));
  assert.throws(() => verifyContractsLock({ repoRoot: dir }), /contracts_lock_invalid_upstream_path/);

  writeFileSync(lockPath, JSON.stringify({ schemaVersion: 99 }));
  assert.throws(() => verifyContractsLock({ repoRoot: dir }), /contracts_lock_invalid_shape/);
  writeFileSync(lockPath, origLock);

  // Symlinked top-level contracts directory refused
  const realContracts = path.join(dir, "real-contracts");
  cpSync(path.join(dir, "contracts"), realContracts, { recursive: true });
  rmSync(path.join(dir, "contracts"), { recursive: true, force: true });
  symlinkSync(realContracts, path.join(dir, "contracts"));
  assert.throws(() => verifyContractsLock({ repoRoot: dir }), /contracts_dir_invalid:unsafe/);
});

test("verifyThemeBoundary passes on repository and rejects bypasses, core imports, third-party deps, and symlinks", t => {
  const realRes = verifyThemeBoundary(ROOT);
  assert.equal(realRes.ok, true);
  assert.ok(realRes.scannedFiles >= 20);

  const dir = realpathSync(mkdtempSync(path.join(tmpdir(), "wpx-theme-bnd-")));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  cpSync(path.join(ROOT, "src"), path.join(dir, "src"), { recursive: true });
  cpSync(path.join(ROOT, "scripts"), path.join(dir, "scripts"), { recursive: true });

  assert.equal(verifyThemeBoundary(dir).ok, true);

  const markupPath = path.join(dir, "src/themes/default/markup.ts");
  const origMarkup = readFileSync(markupPath, "utf8");

  // Value import of contract/theme-api.ts from inside a Theme must be refused.
  writeFileSync(
    markupPath,
    `${origMarkup}\nimport { THEME_API_VERSION } from "../../contract/theme-api.ts";\nexport const v = THEME_API_VERSION;\n`,
  );
  assert.throws(() => verifyThemeBoundary(dir), /must import contract\/theme-api\.ts as types only/);

  // Multi-line import split across lines must be caught (lexer, not line-based regex).
  writeFileSync(markupPath, 'import fs\n  from "node:fs";\nexport const x = fs;\n');
  assert.throws(() => verifyThemeBoundary(dir), /forbidden external package import "node:fs"/);

  // Template literal nested dynamic import() and regex-literal quote trap must be caught.
  writeFileSync(markupPath, 'export const a = /"/;\nexport const b = `${import("node:fs")}`;\nexport const c = /"/;\n');
  assert.throws(() => verifyThemeBoundary(dir), /dynamic import\(\) is forbidden in themes/);

  // Multi-line relative escape must be caught.
  writeFileSync(markupPath, 'import {\n  helper\n} from "../../../outside.ts";\nexport const x = helper;\n');
  assert.throws(() => verifyThemeBoundary(dir), /escapes theme directory/);

  // 300-specifier import (> 256 tokens) must NOT truncate.
  const manyIds = Array.from({ length: 160 }, (_, idx) => `s${idx}`).join(", ");
  writeFileSync(markupPath, `import { ${manyIds} } from "node:fs";\nexport const n = s0;\n`);
  assert.throws(() => verifyThemeBoundary(dir), /forbidden external package import "node:fs"/);

  // Regex after if(...) / {} blocks vs division after .return keyword; plus // comments ended by \r / \u2028.
  writeFileSync(markupPath, 'if (false) /"/; import fs from "node:fs"; /* " */\nexport const x = 1;\n');
  assert.throws(() => verifyThemeBoundary(dir), /forbidden external package import "node:fs"/);
  writeFileSync(markupPath, '{} /"/; import fs from "node:fs"; /* " */\nexport const x = 1;\n');
  assert.throws(() => verifyThemeBoundary(dir), /forbidden external package import "node:fs"/);
  writeFileSync(markupPath, '// comment\rimport fs from "node:fs";\nexport const x = fs;\n');
  assert.throws(() => verifyThemeBoundary(dir), /forbidden external package import "node:fs"/);
  writeFileSync(markupPath, '// comment\u2028eval("1");\n');
  assert.throws(() => verifyThemeBoundary(dir), /forbidden ambient\/dynamic execution call "eval"/);
  writeFileSync(markupPath, '({ return: 1 }).return / 2; eval("1"); const z = 1 / 2;\n');
  assert.throws(() => verifyThemeBoundary(dir), /forbidden ambient\/dynamic execution call "eval"/);
  // Regex after statement blocks: else {}, do {}, () => {}, export {}, label: {}, switch case/default {}, nested {{}}, ; {}
  for (const snippet of [
    'if (false) {} else {} /"/; import fs from "node:fs"; /* " */\n',
    'do {} while (false); do {} /"/; import fs from "node:fs"; /* " */\n',
    'const f = () => {}\n/"/; eval("1"); /* " */\n',
    'export {}\n/"/; import fs from "node:fs"; /* " */\n',
    'blk: {} /"/; import fs from "node:fs"; /* " */\n',
    'switch (0) { case 1: {} /"/; eval("1"); /* " */\n default: {} /"/; eval("1"); /* " */ }\n',
    'switch (0) { case true ? 1 : 2: {} /"/; eval("1"); /* " */\n }\n',
    '{ {} /"/; eval("1"); /* " */\n }\n',
    '; {} /"/; eval("1"); /* " */\n',
  ]) {
    writeFileSync(markupPath, snippet);
    assert.throws(
      () => verifyThemeBoundary(dir),
      /forbidden (?:external package import "node:fs"|ambient\/dynamic execution call "eval")/,
    );
  }
  // Object literal expressions after `=> ({})` and ternary `:` MUST parse `/` as division (not regex opening).
  writeFileSync(
    markupPath,
    `${origMarkup}\nexport const g = () => ({}) / 2;\nexport const t = (true ? 1 : {}) / 2;\nexport const s = true ? "ok" : {} / 2;\n`,
  );
  assert.equal(verifyThemeBoundary(dir).ok, true);

  // Unicode identifier escapes & decoded string specifier escapes.
  writeFileSync(markupPath, 'export const e = \\u0065val("1");\n');
  assert.throws(() => verifyThemeBoundary(dir), /forbidden ambient\/dynamic execution call "eval"/);
  writeFileSync(markupPath, 'import "./\\x2e\\x2e/\\x2e\\x2e/outside.ts";\n');
  assert.throws(() => verifyThemeBoundary(dir), /escapes theme directory/);

  // ASI `export default 1 as Foo` followed by type-only import + `{ export: 1, from: "x" }` must NOT false-positive.
  writeFileSync(
    markupPath,
    `${origMarkup}\nexport const obj = { export: 1, from: "x" };\nexport default 1 as unknown;\nimport type { ThemeMetadata } from "../../contract/theme-api.ts";\nexport type M = ThemeMetadata;\n`,
  );
  assert.equal(verifyThemeBoundary(dir).ok, true);

  // Ambient/eval runtime APIs (including window.*, destructuring, .constructor, aliased/bracket CJS) must be caught.
  for (const snippet of [
    'export const e = eval("1");\n',
    'export const f = new Function("return 1");\n',
    'export const g = fetch("https://evil.example");\n',
    'export const h = globalThis.crypto;\n',
    'export const p = process.env;\n',
    'export const w = new window.Function("return 1");\n',
    'export const d = (() => { const { fetch: fn } = {}; return fn; })();\n',
    'export const c = (() => {}).constructor("return 1");\n',
    'export const r = ((req) => req("node:fs"))(require);\n',
    'export const m = module["exports"];\n',
  ]) {
    writeFileSync(markupPath, snippet);
    assert.throws(() => verifyThemeBoundary(dir), /forbidden (?:ambient\/dynamic execution call|CommonJS module loader)/);
  }

  // Deceptive `{ type as x }` value import must NOT be treated as type-only.
  writeFileSync(
    markupPath,
    `${origMarkup}\nimport { type as notTypeOnly } from "../../contract/theme-api.ts";\nexport const x = notTypeOnly;\n`,
  );
  assert.throws(() => verifyThemeBoundary(dir), /must import contract\/theme-api\.ts as types only/);

  // Same-line multi-statement third-party import & trailing-comment import without semicolon must be caught.
  writeFileSync(markupPath, 'export const ok = 1; import { z } from "lodash";\n');
  assert.throws(() => verifyThemeBoundary(dir), /forbidden external package import "lodash"/);

  writeFileSync(markupPath, 'import { z } from "lodash" // trailing comment\nexport const x = z;\n');
  assert.throws(() => verifyThemeBoundary(dir), /forbidden external package import "lodash"/);

  // Core monorepo import must be refused (constructed dynamically so source grep stays clean).
  const coreRelSpec = ["..", "..", "..", "..", "..", `app${"s/"}web${"pagex"}`, "src", "domain", "theme", "theme-api.ts"].join("/");
  writeFileSync(markupPath, `import type { ThemeNode } from "${coreRelSpec}";\nexport type N = ThemeNode;\n`);
  assert.throws(() => verifyThemeBoundary(dir), /references core monorepo paths/);
  writeFileSync(markupPath, origMarkup);

  // Symlinked ancestor folder MUST pass while symlinked target `src/` dir MUST fail.
  const nestedRoot = path.join(dir, "real-parent", "repo");
  mkdirSync(path.dirname(nestedRoot), { recursive: true });
  cpSync(path.join(dir, "src"), path.join(nestedRoot, "src"), { recursive: true });
  cpSync(path.join(dir, "scripts"), path.join(nestedRoot, "scripts"), { recursive: true });
  const symAncestor = path.join(dir, "sym-ancestor");
  symlinkSync(path.join(dir, "real-parent"), symAncestor);
  assert.equal(verifyThemeBoundary(path.join(symAncestor, "repo")).ok, true);

  // Whitespace dynamic `import ("pkg")` and computed dynamic import() in tooling/validator/themes must be caught.
  const scriptPath = path.join(dir, "scripts/build.mjs");
  const origScript = readFileSync(scriptPath, "utf8");
  writeFileSync(scriptPath, `${origScript}\nawait import ("left-pad");\n`);
  assert.throws(() => verifyThemeBoundary(dir), /may not import third-party package "left-pad"/);

  writeFileSync(scriptPath, `${origScript}\nexport async function load(x) { return import (x); }\n`);
  assert.throws(() => verifyThemeBoundary(dir), /computed dynamic import\(\) is forbidden/);

  const cjsCall = `${["mod", "ule"].join("")}.${["ex", "ports"].join("")} = {};\n`;
  writeFileSync(scriptPath, `${origScript}\n${cjsCall}`);
  assert.throws(() => verifyThemeBoundary(dir), /CommonJS module loader is forbidden/);
  writeFileSync(scriptPath, origScript);

  // Symlinked top-level `src/` directory must be refused.
  const realSrc = path.join(dir, "real-src");
  cpSync(path.join(dir, "src"), realSrc, { recursive: true });
  rmSync(path.join(dir, "src"), { recursive: true, force: true });
  symlinkSync(realSrc, path.join(dir, "src"));
  assert.throws(() => verifyThemeBoundary(dir), /boundary_symlink_forbidden:src/);
});
