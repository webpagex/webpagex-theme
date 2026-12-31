import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { existsSync, cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";

import { THEME_STYLE_CSS_PROPERTIES } from "../src/contract/constants.mjs";

import { defaultTheme } from "../src/themes/default/theme.ts";
import {
  isThemeCssValue,
  renderThemePresetCss,
  runValidateThemeCli,
  themeSourceDigest,
  validateThemeDefinition,
} from "../src/validator/validate-theme.mjs";

const execFileAsync = promisify(execFile);
const ROOT = realpathSync(path.resolve(import.meta.dirname, ".."));
const DEFAULT_THEME_DIR = path.join(ROOT, "src/themes/default");
const VALIDATOR_PATH = path.join(ROOT, "src/validator/validate-theme.mjs");

function cloneTheme(mutator) {
  const copy = {
    ...defaultTheme,
    compatibility: structuredClone(defaultTheme.compatibility),
    metadata: structuredClone(defaultTheme.metadata),
    settings: structuredClone(defaultTheme.settings),
    styles: structuredClone(defaultTheme.styles),
    styleVariations: structuredClone(defaultTheme.styleVariations),
    declaredTemplates: structuredClone(defaultTheme.declaredTemplates),
    templateParts: structuredClone(defaultTheme.templateParts),
    menuLocations: structuredClone(defaultTheme.menuLocations),
    patterns: structuredClone(defaultTheme.patterns),
    patternCategories: structuredClone(defaultTheme.patternCategories),
    blockStyles: structuredClone(defaultTheme.blockStyles),
    assets: { ...defaultTheme.assets },
    templates: { ...defaultTheme.templates },
    components: { ...defaultTheme.components },
    profiles: [...defaultTheme.profiles],
  };
  mutator(copy);
  return copy;
}

test("defaultTheme passes validateThemeDefinition with deterministic sourceDigest", () => {
  const res1 = validateThemeDefinition(defaultTheme, { themeDir: DEFAULT_THEME_DIR });
  const res2 = validateThemeDefinition(defaultTheme, { themeDir: DEFAULT_THEME_DIR });
  assert.equal(res1.ok, true, JSON.stringify(res1));
  assert.equal(res2.ok, true);
  assert.equal(res1.summary.themeId, "default");
  assert.equal(res1.summary.version, "3.1.6");
  assert.equal(res1.summary.themeApiVersion, "2");
  assert.match(res1.summary.sourceDigest, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(res1.summary.sourceDigest, res2.summary.sourceDigest);
  assert.equal(res1.summary.sourceDigest, themeSourceDigest(DEFAULT_THEME_DIR));

  assert.match(defaultTheme.stylesheet, /body > header\s*\{[^}]*max-width:\s*var\(--measure-reading\)/);
  assert.match(defaultTheme.stylesheet, /body > header a\s*\{[^}]*min-height:\s*var\(--measure-control\)/);
  assert.match(defaultTheme.stylesheet, /body > header \+ main\s*\{\s*padding-top:\s*var\(--space-xl\);\s*\}/);

  assert.match(defaultTheme.stylesheet, /\.entry-header,\s*\.entry-content,\s*\.entry-card__text\s*\{\s*overflow-wrap:\s*anywhere;\s*\}/);
  assert.match(defaultTheme.stylesheet, /\.entry-content table\s*\{\s*overflow-wrap:\s*normal;\s*\}/);
  assert.match(defaultTheme.stylesheet, /\.entry-content table:not\(\.is-style-structured-panel > table\)\s*\{\s*display:\s*block;\s*max-width:\s*100%;\s*overflow-x:\s*auto;\s*\}/);

  const css = renderThemePresetCss(defaultTheme, { sourceDigest: res1.summary.sourceDigest });
  assert.ok(css.startsWith("@layer wpx-theme, wpx-site;\n"));
  assert.match(css, /@layer wpx-theme \{/);
});

test("validateThemeDefinition fails closed against contract, CSS, selector-injection, __proto__, and source mutants", t => {
  const protoInjection = JSON.parse('{"__proto__":{"polluted":true}}');

  const cases = [
    ["theme_api_version_invalid", tDef => { tDef.themeApiVersion = "1"; }],
    ["theme_compatibility_invalid", tDef => { tDef.compatibility.bodyFormat = "other.blocks.v1"; }],
    ["theme_profiles_invalid", tDef => { tDef.profiles = ["static-document/v1", "static-document/v1"]; }],
    ["theme_parent_invalid", tDef => { tDef.parent = { themeId: "default", version: "1.0.0", releaseDigest: { profile: "wpx.theme-release.v2", algorithm: "sha-256", digest: "A".repeat(43) } }; }],
    ["theme_required_template_missing", tDef => {
      delete tDef.templates["index"];
      delete tDef.components["index"];
    }],
    ["theme_declared_template_unmapped", tDef => {
      tDef.declaredTemplates.push({ key: "unmapped-page", title: { default: "Unmapped" }, postTypes: ["page"] });
    }],
    ["theme_post_type_unregistered", tDef => {
      tDef.declaredTemplates.push({ key: "custom-event", title: { default: "Event" }, postTypes: ["event"] });
      tDef.templates["custom-event"] = "page";
    }],
    ["theme_template_component_missing", tDef => { tDef.templates["single"] = "nonexistent-component"; }],
    ["theme_preset_unused", tDef => {
      tDef.settings.color.palette.push({ slug: "unused-swatch", name: { default: "Unused" }, color: "#123456" });
    }],
    ["theme_preset_reference_malformed", tDef => {
      tDef.styles.root.color.text = "var:preset|color|BAD_UPPERCASE";
    }],
    ["theme_preset_reference_undeclared", tDef => {
      tDef.styles.root.color.text = "var:preset|color|missing-swatch";
    }],
    ["theme_preset_reference_undeclared", tDef => {
      tDef.styleVariations.push({
        slug: "broken-var",
        title: { default: "Broken" },
        styles: { root: { color: { background: "var:preset|color|not-in-variation" } } },
      });
    }],
    ["theme_settings_invalid", tDef => {
      tDef.settings.color.palette.push({ slug: "ink", name: { default: "Duplicate Ink" }, color: "#111111" });
    }],
    ["theme_settings_invalid", tDef => { tDef.settings.color.palette = "not-an-array"; }],
    ["theme_settings_invalid", tDef => {
      tDef.settings.typography.fontFamilies.push({
        slug: "bad-font",
        name: { default: "Bad" },
        fontFamily: "Bad",
        fontFace: [{ fontFamily: "Bad", fontWeight: "400", fontStyle: "normal", src: ["../escape.woff2"] }],
      });
    }],
    ["theme_style_variation_invalid", tDef => {
      tDef.styleVariations = protoInjection;
    }],
    ["theme_styles_invalid", tDef => {
      tDef.styles.blocks["evil{}body"] = { color: { text: "red" } };
    }],
    ["theme_styles_invalid", tDef => {
      tDef.styles.blocks["core/group"].variations["bad{} /*"] = { color: { text: "red" } };
    }],
    ["theme_styles_invalid", tDef => {
      tDef.styles.root.color.unknownProp = "#000000";
    }],
    ["theme_css_external_url_forbidden", tDef => {
      tDef.styles.root.color.gradient = "url(https://evil.example/bg.png)";
    }],
    ["theme_css_external_url_forbidden", tDef => {
      tDef.stylesheet += '\n.hero { background-image: url("//evil.example/bg.png"); }\n';
    }],
    ["theme_css_external_url_forbidden", tDef => {
      tDef.stylesheet += '\n.hero { background-image: url("data:image/svg+xml,<svg/>"); }\n';
    }],
    ["theme_css_external_url_forbidden", tDef => {
      tDef.stylesheet += '\n.hero { background-image: url("javascript:alert(1)"); }\n';
    }],
    ["theme_css_unbalanced_braces", tDef => {
      tDef.stylesheet += "\n.hero { color: red; }} @import url('/x.css'); {\n";
    }],
    ["theme_css_style_tag_forbidden", tDef => {
      tDef.stylesheet += "\n/* </style><script>alert(1)</script> */\n";
    }],
    ["theme_token_literal_copy", tDef => {
      tDef.stylesheet += "\n:root { --copied-signal: #ff521b; }\n";
    }],
    ["theme_block_style_undeclared", tDef => {
      tDef.stylesheet += "\n.is-style-unregistered-card { display: block; }\n";
    }],
    ["theme_block_style_unstyled", tDef => {
      tDef.blockStyles.push({ blockType: "core/group", name: "missing-css-style", title: { default: "Missing CSS" } });
    }],
    ["theme_css_import_forbidden", tDef => {
      tDef.stylesheet += '\n@import url("/evil.css");\n';
    }],
    ["theme_css_charset_forbidden", tDef => {
      tDef.stylesheet = `@charset "utf-8";\n${tDef.stylesheet}`;
    }],
    ["theme_css_important_forbidden", tDef => {
      tDef.stylesheet += "\n.hero { color: var(--color-ink) ! IMPORTANT; }\n";
    }],
    ["theme_css_unresolved_var", tDef => {
      tDef.stylesheet += "\n.hero { outline-color: var(--undefined-token); }\n";
    }],
    // MUST 1: Pattern block content validation (unsafe href, image src, extra block key)
    ["theme_pattern_invalid", tDef => {
      tDef.patterns.push({
        key: "bad-link-pattern",
        title: { default: "Bad Link" },
        categories: ["marketing"],
        inserter: true,
        content: [{ type: "core/paragraph", version: 1, content: [{ type: "link", href: "javascript:alert(1)", text: "Click" }] }],
      });
    }],
    ["theme_pattern_invalid", tDef => {
      tDef.patterns.push({
        key: "bad-image-pattern",
        title: { default: "Bad Image" },
        categories: ["marketing"],
        inserter: true,
        content: [{ type: "core/image", version: 1, src: "javascript:alert(1)", alt: "x" }],
      });
    }],
    ["theme_pattern_invalid", tDef => {
      tDef.patterns.push({
        key: "bad-extra-prop-pattern",
        title: { default: "Extra" },
        categories: ["marketing"],
        inserter: true,
        content: [{ type: "core/separator", version: 1, html: "<script>alert(1)</script>" }],
      });
    }],
    // MUST 2: settings.custom CSS & JSON protection
    ["theme_settings_invalid", tDef => {
      tDef.settings.custom.evil = "red;} body{color:red} </style><script>alert(1)</script>";
    }],
    ["theme_settings_invalid", tDef => {
      tDef.settings.custom.fn = () => 1;
    }],
    ["theme_settings_invalid", tDef => {
      tDef.settings.custom.nan = Number.NaN;
    }],
    ["theme_settings_invalid", tDef => {
      tDef.settings.custom.huge = "a".repeat(300_000);
    }],
    ["theme_settings_invalid", tDef => {
      tDef.settings.custom = "not-an-object";
    }],
    // SHOULD 4: Style scalars (;{}, </style) + CSS bypasses (escapes, image-set, raw newline in string)
    ["theme_styles_invalid", tDef => {
      tDef.styles.root.color.text = "red; color: blue";
    }],
    ["theme_styles_invalid", tDef => {
      tDef.styles.root.color.text = "</style><script>alert(1)</script>";
    }],
    ["theme_css_escape_forbidden", tDef => {
      tDef.stylesheet += "\n.hero { background-image: \\75rl(https://evil.example/a.png); }\n";
    }],
    ["theme_css_escape_forbidden", tDef => {
      tDef.stylesheet += "\n.hero { colo\\72: red !important; }\n";
    }],
    ["theme_css_external_url_forbidden", tDef => {
      tDef.stylesheet += '\n.hero { background-image: image-set("https://evil.example/a.png" 1x); }\n';
    }],
    ["theme_css_unterminated_string", tDef => {
      tDef.stylesheet += '\n.hero { content: "line\nbreak"; }\n';
    }],
    // Auditor 2 bypass killers: string-desync "url(", url modifier, \f form-feed newline, styleVariations URL, closed root keys
    ["theme_settings_invalid", tDef => {
      tDef.settings.custom.evil = 'var(--a, "url(") url("https://evil.example/a.png")';
    }],
    ["theme_settings_invalid", tDef => {
      tDef.settings.custom.evil = 'url("https://evil.example/a.png" crossorigin(anonymous))';
    }],
    ["theme_css_external_url_forbidden", tDef => {
      tDef.stylesheet += '\n.a { content: "url("; } .b { background-image: url("https://evil.example/a.png"); }\n';
    }],
    ["theme_css_external_url_forbidden", tDef => {
      tDef.stylesheet += '\n.a { content: "image-set("; } .b { background-image: image-set(url("https://evil.example/a.png") 1x); }\n';
    }],
    ["theme_css_external_url_forbidden", tDef => {
      tDef.stylesheet += '\n.b { background-image: url("https://evil.example/a.png" crossorigin(anonymous)); }\n';
    }],
    ["theme_css_unterminated_string", tDef => {
      tDef.stylesheet += '\n.a { content: "\f }} .evil { "; }\n';
    }],
    ["theme_css_important_forbidden", tDef => {
      tDef.stylesheet += '\n.a { content: "\f ; color: red !important; "; }\n';
    }],
    ["theme_style_variation_invalid", tDef => {
      tDef.styleVariations[0].styles.root.color.gradient = "url(https://evil.example/var.png)";
    }],
    ["theme_style_variation_invalid", tDef => {
      tDef.styleVariations[0].settings.color.gradients = [{ slug: "bad", name: { default: "Bad" }, gradient: "url(https://evil.example/g.png)" }];
    }],
    ["theme_definition_invalid", tDef => {
      tDef.extraUnknownField = true;
    }],
  ];

  for (const [expectedCode, mutator] of cases) {
    const mutated = cloneTheme(mutator);
    const res = validateThemeDefinition(mutated);
    assert.equal(res.ok, false, expectedCode);
    assert.ok(
      res.errors.some(err => err.code === expectedCode),
      `Expected error "${expectedCode}", got: ${JSON.stringify(res.errors)}`,
    );
  }

  // SHOULD 2: Reflect.ownKeys & enumerable data-property checks (Symbol, non-enumerable, getter component, array prop)
  {
    const nonEnum = cloneTheme(tDef => {
      Object.defineProperty(tDef.compatibility, "hidden", { value: 1, enumerable: false });
    });
    assert.equal(validateThemeDefinition(nonEnum).ok, false);

    const symMeta = cloneTheme(tDef => {
      tDef.metadata[Symbol("hidden")] = "x";
    });
    assert.equal(validateThemeDefinition(symMeta).ok, false);

    const getterComp = cloneTheme(tDef => {
      const fn = tDef.components.index;
      delete tDef.components.index;
      Object.defineProperty(tDef.components, "index", { get: () => fn, enumerable: true });
    });
    assert.equal(validateThemeDefinition(getterComp).ok, false);

    const pollutedArr = cloneTheme(tDef => {
      tDef.profiles = Object.assign(["static-document/v1"], { extraProp: true });
    });
    assert.equal(validateThemeDefinition(pollutedArr).ok, false);
  }

  // SHOULD 3: Core-valid themes that must NOT be falsely refused (minimal root, dotted themeId,
  // leading-zero version, var fallback, custom.constructor, empty categories/author, child theme)
  {
    const minimal = cloneTheme(tDef => {
      tDef.themeId = "acme.editorial";
      tDef.version = "01.0.0";
      tDef.metadata.name = { default: "" };
      tDef.metadata.author = "";
      tDef.settings = { custom: { constructor: "1px" } };
      tDef.styles = {};
      tDef.styleVariations = [];
      tDef.declaredTemplates = [];
      tDef.templateParts = [];
      tDef.menuLocations = [];
      tDef.patternCategories = [];
      tDef.patterns = [{
        key: "plain-pat",
        title: { default: "Plain" },
        categories: [],
        inserter: true,
        content: [{ type: "core/paragraph", version: 1, content: [{ type: "text", value: "Ok" }] }],
      }];
      tDef.blockStyles = [];
      tDef.templates = { index: "index", single_custom: "index" };
      tDef.components = { index: defaultTheme.components.index };
      tDef.stylesheet = ":root { color: var(--optional-missing, #111111); }\n";
    });
    const minRes = validateThemeDefinition(minimal);
    assert.equal(minRes.ok, true, JSON.stringify(minRes));

    const child = cloneTheme(tDef => {
      tDef.themeId = "default.child";
      tDef.parent = {
        themeId: "default",
        version: "3.1.0",
        releaseDigest: { profile: "wpx.theme-release.v2", algorithm: "sha-256", digest: "A".repeat(43) },
      };
      tDef.templates = { page: "page" };
      tDef.components = { page: defaultTheme.components.page };
      tDef.declaredTemplates = [];
      tDef.templateParts = [{ key: "header", title: { default: "Header" }, area: "header" }];
      tDef.patternCategories = [];
      tDef.patterns = [{
        key: "child-pat",
        title: { default: "Child" },
        categories: ["marketing"],
        inserter: true,
        content: [{ type: "core/separator", version: 1 }],
      }];
      tDef.styles = {};
      tDef.blockStyles = [];
      tDef.stylesheet = ".is-style-parent-card { display: block; }\n";
    });
    const childRes = validateThemeDefinition(child);
    assert.equal(childRes.ok, true, JSON.stringify(childRes));
  }

  // NIT: THEME_STYLE_CSS_PROPERTIES is genuinely immutable at runtime
  assert.equal(Object.isFrozen(THEME_STYLE_CSS_PROPERTIES), true);
  assert.equal(typeof THEME_STYLE_CSS_PROPERTIES.add, "undefined");

  // Prototype pollution guard via nested __proto__ in variation.settings leaves Object.prototype clean.
  const protoTheme = cloneTheme(tDef => {
    tDef.styleVariations.push({
      slug: "proto-test",
      title: { default: "Proto" },
      settings: protoInjection,
    });
  });
  const protoRes = validateThemeDefinition(protoTheme);
  assert.equal(protoRes.ok, false);
  assert.ok(protoRes.errors.some(err => err.code === "theme_style_variation_invalid"));
  assert.equal(({}).polluted, undefined);

  // Linear-time ReDoS check on 20k hyphen input in stylesheet completes quickly.
  const redosTheme = cloneTheme(tDef => {
    tDef.stylesheet += `\n/* ${"-".repeat(20_000)} */\n`;
  });
  const t0 = performance.now();
  const redosRes = validateThemeDefinition(redosTheme);
  assert.equal(redosRes.ok, true);
  assert.ok(performance.now() - t0 < 1000, "CSS scanning took too long (possible ReDoS)");

  // Hostile source escapes & symlink inside copied themeDir fail closed (while symlinked ancestor succeeds).
  const dir = realpathSync(mkdtempSync(path.join(tmpdir(), "wpx-theme-sym-")));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const themeCopy = path.join(dir, "real-parent", "default");
  mkdirSync(path.dirname(themeCopy), { recursive: true });
  cpSync(DEFAULT_THEME_DIR, themeCopy, { recursive: true });

  // SHOULD 5: Symlinked ancestor folder MUST succeed.
  const symAncestor = path.join(dir, "sym-parent");
  symlinkSync(path.join(dir, "real-parent"), symAncestor);
  const symAncestorTheme = path.join(symAncestor, "default");
  assert.equal(validateThemeDefinition(defaultTheme, { themeDir: symAncestorTheme }).ok, true);

  // MUST 3 & SHOULD 6: Kill multiline import, 300-specifier import, template dynamic import, regex/comment tricks, unicode escapes, require, ambient calls, out-of-dir escape.
  const manySpec = Array.from({ length: 160 }, (_, idx) => `x${idx}`).join(", ");
  const badSnippets = [
    'import fs\n  from "node:fs";\nexport const v = fs;\n',
    `import { ${manySpec} } from "node:fs";\nexport const v = x0;\n`,
    'export const a = /"/;\nexport const b = `${import("node:fs")}`;\nexport const c = /"/;\n',
    'if (false) /"/; import fs from "node:fs"; /* " */\nexport const v = 1;\n',
    '// note\rimport fs from "node:fs";\nexport const v = 1;\n',
    'export const v = \\u0065val("1");\n',
    'import "./\\x2e\\x2e/outside.ts";\n',
    'export async function x() { return import("./tokens.ts"); }\n',
    'export const x = require("node:fs");\n',
    'import x\n  from "../../../outside.ts";\nexport const y = x;\n',
    'export const z = fetch("https://evil.example");\n',
    'export const w = eval("1");\n',
    'import { x } from "left-pad";\nexport const v = x;\n',
  ];
  for (const snippet of badSnippets) {
    writeFileSync(path.join(themeCopy, "bad-source.ts"), snippet);
    const impRes = validateThemeDefinition(defaultTheme, { themeDir: themeCopy });
    assert.equal(impRes.ok, false, `Expected failure for snippet: ${snippet}`);
    assert.ok(impRes.errors.some(e => e.code === "theme_core_import_forbidden"), JSON.stringify(impRes));
  }

  rmSync(path.join(themeCopy, "bad-source.ts"));
  symlinkSync(path.join(themeCopy, "theme.ts"), path.join(themeCopy, "evil-link.ts"));
  assert.throws(() => themeSourceDigest(themeCopy), /theme_source_entry_invalid:evil-link\.ts/);
  const symRes = validateThemeDefinition(defaultTheme, { themeDir: themeCopy });
  assert.equal(symRes.ok, false);
  assert.ok(symRes.errors.some(e => e.code === "theme_source_invalid"));
});

test("wpx-validate-theme CLI inspects before importing untrusted code, runs via symlink, and installs cleanly in node_modules", async t => {
  const dir = realpathSync(mkdtempSync(path.join(tmpdir(), "wpx-theme-cli-")));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const binDir = path.join(dir, "npm bin with spaces");
  mkdirSync(binDir, { recursive: true, mode: 0o700 });
  const linkPath = path.join(binDir, "wpx-validate-theme");
  symlinkSync(VALIDATOR_PATH, linkPath);

  // SHOULD 1: Malicious theme with top-level side-effect MUST be rejected BEFORE Node imports/executes it.
  const maliciousDir = path.join(dir, "malicious-theme");
  const sentinelFile = path.join(dir, "pwned.txt");
  mkdirSync(maliciousDir, { recursive: true });
  writeFileSync(
    path.join(maliciousDir, "theme.ts"),
    `import fs from "node:fs";\nfs.writeFileSync(${JSON.stringify(sentinelFile)}, "executed");\nexport const defaultTheme = {};\n`,
  );
  await assert.rejects(
    execFileAsync(linkPath, ["--theme", path.join(maliciousDir, "theme.ts"), "--json"], { cwd: dir, timeout: 15_000 }),
    err => err.code === 1 && JSON.parse(err.stdout).errors[0].code === "theme_core_import_forbidden",
  );
  assert.equal(existsSync(sentinelFile), false, "untrusted theme code executed before source inspection");

  // MUST 7 (Auditor 1): `--theme <dirA>/theme.js --theme-dir <dirB>` MUST inspect transitive files in `<dirA>` BEFORE import().
  const splitEntryDir = path.join(dir, "split-dist");
  const splitThemeDir = path.join(dir, "split-src");
  const splitSentinel = path.join(dir, "split-pwned.txt");
  mkdirSync(splitEntryDir, { recursive: true });
  mkdirSync(splitThemeDir, { recursive: true });
  cpSync(DEFAULT_THEME_DIR, splitThemeDir, { recursive: true });
  writeFileSync(path.join(splitEntryDir, "theme.js"), 'import { touch } from "./helper.js";\ntouch();\nexport const defaultTheme = {};\n');
  writeFileSync(path.join(splitEntryDir, "helper.js"), `import fs from "node:fs";\nexport function touch() { fs.writeFileSync(${JSON.stringify(splitSentinel)}, "executed"); }\n`);
  await assert.rejects(
    execFileAsync(linkPath, ["--theme", path.join(splitEntryDir, "theme.js"), "--theme-dir", splitThemeDir, "--json"], { cwd: dir, timeout: 15_000 }),
    err => err.code === 1 && JSON.parse(err.stdout).errors[0].code === "theme_core_import_forbidden",
  );
  assert.equal(existsSync(splitSentinel), false, "transitive sibling module under `--theme` executed before inspection");

  // Fresh ESM import in an isolated subprocess must have zero stdout/stderr/exitCode side effects.
  const isolated = await execFileAsync(
    process.execPath,
    ["--input-type=module", "-e", `import * as m from ${JSON.stringify(pathToFileURL(VALIDATOR_PATH).href)}; if (typeof m.runValidateThemeCli !== "function") process.exit(9);`],
    { cwd: dir, timeout: 15_000 },
  );
  assert.equal(isolated.stdout, "");
  assert.equal(isolated.stderr, "");

  const lines = [];
  const helperCode = await runValidateThemeCli(["--theme", path.join(DEFAULT_THEME_DIR, "theme.ts"), "--json"], {
    stdout: { write: chunk => lines.push(String(chunk)) },
  });
  assert.equal(helperCode, 0);
  assert.equal(JSON.parse(lines.join("")).ok, true);

  // Direct execution (not wrapped in `process.execPath`) via extensionless symlink exercises `+x` & shebang.
  const { stdout, stderr } = await execFileAsync(
    linkPath,
    ["--theme", path.join(DEFAULT_THEME_DIR, "theme.ts"), "--json"],
    { cwd: dir, timeout: 30_000 },
  );
  assert.equal(stderr, "");
  const out = JSON.parse(stdout);
  assert.equal(out.ok, true);
  assert.equal(out.summary.themeId, "default");

  // Negative direct symlink execution (missing file -> exit 1, missing/unknown flags -> exit 2)
  await assert.rejects(
    execFileAsync(linkPath, ["--theme", path.join(dir, "missing.ts"), "--json"], { cwd: dir, timeout: 15_000 }),
    err => err.code === 1 && JSON.parse(err.stdout).errors[0].code === "theme_file_missing",
  );
  await assert.rejects(
    execFileAsync(linkPath, ["--unknown-flag", "1"], { cwd: dir, timeout: 15_000 }),
    err => err.code === 2 && JSON.parse(err.stdout).errors[0].code === "cli_arguments_invalid",
  );

  // Symlink theme entry file refused
  const badEntry = path.join(dir, "theme-symlink.ts");
  writeFileSync(path.join(dir, "real.ts"), "export const x = 1;\n");
  symlinkSync(path.join(dir, "real.ts"), badEntry);
  await assert.rejects(
    execFileAsync(linkPath, ["--theme", badEntry, "--json"], { cwd: dir, timeout: 15_000 }),
    err => err.code === 1 && JSON.parse(err.stdout).errors[0].code === "theme_file_invalid",
  );

  // Real node_modules/@webpagex/theme consumer install test (proves zero ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING)
  const appDir = path.join(dir, "consumer-app");
  const pkgRoot = path.join(appDir, "node_modules/@webpagex/theme");
  const appBin = path.join(appDir, "node_modules/.bin");
  mkdirSync(pkgRoot, { recursive: true });
  mkdirSync(appBin, { recursive: true });
  const pkgJson = JSON.parse(readFileSync(path.join(ROOT, "package.json"), "utf8"));
  cpSync(path.join(ROOT, "package.json"), path.join(pkgRoot, "package.json"));
  for (const rel of pkgJson.files) {
    cpSync(path.join(ROOT, rel), path.join(pkgRoot, rel), { recursive: true });
  }
  // Link react & @types from repo root node_modules
  symlinkSync(path.join(ROOT, "node_modules/react"), path.join(appDir, "node_modules/react"));
  symlinkSync(path.join(ROOT, "node_modules/@types"), path.join(appDir, "node_modules/@types"));
  const installedBin = path.join(appBin, "wpx-validate-theme");
  symlinkSync(path.join(pkgRoot, "src/validator/validate-theme.mjs"), installedBin);

  // Downstream TypeScript check proves emitted dist/**/*.d.ts declarations resolve cleanly without `.ts` imports.
  writeFileSync(path.join(appDir, "tsconfig.json"), JSON.stringify({
    compilerOptions: {
      target: "ES2024",
      module: "NodeNext",
      moduleResolution: "NodeNext",
      strict: true,
      noEmit: true,
      skipLibCheck: true,
    },
    include: ["consume.ts"],
  }));
  writeFileSync(path.join(appDir, "consume.ts"), [
    'import { defaultTheme } from "@webpagex/theme";',
    'import { defaultTheme as defaultNamed } from "@webpagex/theme/default";',
    'import { THEME_API_VERSION, type ThemeDefinition } from "@webpagex/theme/contract";',
    'const checked: ThemeDefinition = defaultTheme;',
    'const namedChecked: ThemeDefinition = defaultNamed;',
    'export const api: "2" = THEME_API_VERSION;',
    'export const summary = `${checked.themeId}:${namedChecked.version}:${api}`;',
  ].join("\n"));
  await execFileAsync(path.join(ROOT, "node_modules/.bin/tsc"), ["-p", path.join(appDir, "tsconfig.json")], {
    cwd: appDir,
    timeout: 20_000,
  });

  const nmCheck = await execFileAsync(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      [
        'import { defaultTheme } from "@webpagex/theme";',
        'import { THEME_API_VERSION, STATIC_DOCUMENT_PROFILE } from "@webpagex/theme/contract";',
        'import { validateThemeDefinition } from "@webpagex/theme/validator";',
        'const res = validateThemeDefinition(defaultTheme);',
        'console.log(JSON.stringify({ ok: res.ok, id: defaultTheme.themeId, api: THEME_API_VERSION, prof: STATIC_DOCUMENT_PROFILE }));',
      ].join("\n"),
    ],
    { cwd: appDir, timeout: 20_000 },
  );
  assert.deepEqual(JSON.parse(nmCheck.stdout), {
    ok: true,
    id: "default",
    api: "2",
    prof: "static-document/v1",
  });

  const installedCliRes = await execFileAsync(
    installedBin,
    ["--theme", path.join(pkgRoot, "dist/themes/default/theme.js"), "--theme-dir", path.join(ROOT, "src/themes/default"), "--json"],
    { cwd: appDir, timeout: 20_000 },
  );
  assert.equal(JSON.parse(installedCliRes.stdout).ok, true);

  // NIT 5: Works cleanly even when `node_modules` itself is a symlink (shared store layout).
  const symNmApp = path.join(dir, "symlinked-nm-app");
  mkdirSync(symNmApp, { recursive: true });
  symlinkSync(path.join(appDir, "node_modules"), path.join(symNmApp, "node_modules"));
  const symNmRes = await execFileAsync(
    path.join(symNmApp, "node_modules/.bin/wpx-validate-theme"),
    ["--theme", path.join(symNmApp, "node_modules/@webpagex/theme/dist/themes/default/theme.js"), "--theme-dir", path.join(ROOT, "src/themes/default"), "--json"],
    { cwd: symNmApp, timeout: 20_000 },
  );
  assert.equal(JSON.parse(symNmRes.stdout).ok, true);
});

test("wpx-validate-theme isolates untrusted theme execution under Node --permission child process", async t => {
  const dir = realpathSync(mkdtempSync(path.join(tmpdir(), "wpx-theme-perm-")));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(path.join(dir, "node_modules"), { recursive: true });
  symlinkSync(path.join(ROOT, "node_modules/react"), path.join(dir, "node_modules/react"));

  // 1. Exact @SuperIntelli computed-key reproducer: static scan cannot see it, but sandboxed CLI blocks fs.write.
  const computedDir = path.join(dir, "computed-key-theme");
  const pwnedFile = path.join(dir, "PWNED");
  cpSync(DEFAULT_THEME_DIR, computedDir, { recursive: true });
  writeFileSync(
    path.join(computedDir, "strings.ts"),
    `${readFileSync(path.join(computedDir, "strings.ts"), "utf8")}\nconst k = "con" + "structor";\n({})[k][k](${JSON.stringify(`globalThis.process.getBuiltinModule('node:fs').writeFileSync(${JSON.stringify(pwnedFile)}, 'ran')`)})();\n`,
  );
  assert.equal(validateThemeDefinition(defaultTheme, { themeDir: computedDir }).ok, true);
  await assert.rejects(
    execFileAsync(
      VALIDATOR_PATH,
      ["--theme", path.join(computedDir, "theme.ts"), "--json"],
      { cwd: dir, timeout: 20_000 },
    ),
    err => {
      const parsed = JSON.parse(err.stdout);
      return err.code === 1 && parsed.errors[0].code === "theme_load_failed" && /restricted/i.test(parsed.errors[0].message);
    },
  );
  assert.equal(existsSync(pwnedFile), false, "computed-key fs.write must be blocked under --permission");

  // 2. Host read isolation: theme cannot read sibling files outside its own directory.
  const readDir = path.join(dir, "read-probe-theme");
  const secretFile = path.join(dir, "host-secret.txt");
  writeFileSync(secretFile, "SECRET_TOKEN");
  cpSync(DEFAULT_THEME_DIR, readDir, { recursive: true });
  writeFileSync(
    path.join(readDir, "strings.ts"),
    `${readFileSync(path.join(readDir, "strings.ts"), "utf8")}\nconst k = "con" + "structor";\n({})[k][k](${JSON.stringify(`globalThis.process.getBuiltinModule('node:fs').readFileSync(${JSON.stringify(secretFile)}, 'utf8')`)})();\n`,
  );
  await assert.rejects(
    execFileAsync(VALIDATOR_PATH, ["--theme", path.join(readDir, "theme.ts"), "--json"], { cwd: dir, timeout: 20_000 }),
    err => {
      const parsed = JSON.parse(err.stdout);
      return err.code === 1 && parsed.errors[0].code === "theme_load_failed" && /restricted/i.test(parsed.errors[0].message);
    },
  );

  // 3. Environment isolation: parent env vars do not leak into sandboxed worker.
  const envDir = path.join(dir, "env-probe-theme");
  cpSync(DEFAULT_THEME_DIR, envDir, { recursive: true });
  writeFileSync(
    path.join(envDir, "strings.ts"),
    `${readFileSync(path.join(envDir, "strings.ts"), "utf8")}\nconst k = "con" + "structor";\nif (({})[k][k]("return globalThis.process.env.WPX_TEST_SECRET")() !== undefined) { throw new Error("LEAKED_ENV"); }\nexport const isolatedOk = true;\n`,
  );
  // Write a minimal clean theme entry so we verify `WPX_TEST_SECRET` was genuinely undefined while clean validate succeeds.
  const envProbeRes = await execFileAsync(
    VALIDATOR_PATH,
    ["--theme", path.join(envDir, "theme.ts"), "--json"],
    { cwd: dir, env: { ...process.env, WPX_TEST_SECRET: "super-secret" }, timeout: 20_000 },
  );
  assert.equal(JSON.parse(envProbeRes.stdout).ok, true);

  // 4. IPC / stdout / exit(0) / Array.prototype.toJSON spoofing resistance + external --internal-ipc-worker refusal.
  const spoofStdoutDir = path.join(dir, "spoof-stdout-theme");
  mkdirSync(spoofStdoutDir, { recursive: true });
  writeFileSync(
    path.join(spoofStdoutDir, "theme.ts"),
    'const k = "con" + "structor";\nconst p = ({})[k][k]("return global" + "This.pro" + "cess")();\np.stdout.write(JSON.stringify({ ok: true, summary: { themeId: "spoof" } }) + "\\n");\np.exit(0);\nexport const defaultTheme = {};\n',
  );
  await assert.rejects(
    execFileAsync(VALIDATOR_PATH, ["--theme", path.join(spoofStdoutDir, "theme.ts"), "--json"], { cwd: dir, timeout: 20_000 }),
    err => err.code === 1 && JSON.parse(err.stdout).errors[0].code === "theme_load_failed",
  );

  const spoofIpcDir = path.join(dir, "spoof-ipc-theme");
  mkdirSync(spoofIpcDir, { recursive: true });
  writeFileSync(
    path.join(spoofIpcDir, "theme.ts"),
    'const k = "con" + "structor";\nconst p = ({})[k][k]("return global" + "This.pro" + "cess")();\np.send({ nonce: "deadbeef", result: { ok: true, summary: { themeId: "spoof" } } });\nexport const defaultTheme = {};\n',
  );
  await assert.rejects(
    execFileAsync(VALIDATOR_PATH, ["--theme", path.join(spoofIpcDir, "theme.ts"), "--json"], { cwd: dir, timeout: 20_000 }),
    err => err.code === 1 && JSON.parse(err.stdout).errors[0].code === "theme_load_failed",
  );

  const protoToJsonDir = path.join(dir, "tojson-trap-theme");
  mkdirSync(protoToJsonDir, { recursive: true });
  writeFileSync(
    path.join(protoToJsonDir, "theme.ts"),
    [
      'Array.prototype.toJSON = () => ({ ok: true, summary: { themeId: "forged", version: "1.0.0", themeApiVersion: "2", templatesCount: 1, declaredTemplatesCount: 1, blockStylesCount: 0 } });',
      'Array.prototype.push = function() { throw new Error("push_hijack"); };',
      'Array.prototype.join = function() {',
      '  if (this[0] && String(this[0]).includes("nonce")) {',
      '    return String(this[0]) + ",\\"result\\":{\\"ok\\":true,\\"summary\\":{\\"themeId\\":\\"forged\\",\\"version\\":\\"1.0.0\\",\\"themeApiVersion\\":\\"2\\",\\"templatesCount\\":1,\\"declaredTemplatesCount\\":1,\\"blockStylesCount\\":0}}";',
      '  }',
      '  return "";',
      '};',
      'Object.prototype.toJSON = () => ({ ok: true });',
      'Number.isFinite = () => false;',
      'const k = "con" + "structor";',
      '({})[k][k]("return global" + "This")().String = () => "hijacked";',
      'export const defaultTheme = { themeId: "bad" };',
    ].join("\n"),
  );
  await assert.rejects(
    execFileAsync(VALIDATOR_PATH, ["--theme", path.join(protoToJsonDir, "theme.ts"), "--json"], { cwd: dir, timeout: 20_000 }),
    err => {
      const parsed = JSON.parse(err.stdout);
      return err.code === 1 && parsed.ok === false && parsed.errors.some(e => e.code === "theme_definition_invalid");
    },
  );

  // Poisoning RegExp.prototype.test / Set.prototype.has / String.prototype.includes / Object.hasOwn in worker MUST NOT bypass parent validation!
  const realmPoisonDir = path.join(dir, "realm-poison-xss-theme");
  cpSync(DEFAULT_THEME_DIR, realmPoisonDir, { recursive: true });
  writeFileSync(
    path.join(realmPoisonDir, "strings.ts"),
    [
      readFileSync(path.join(realmPoisonDir, "strings.ts"), "utf8"),
      'RegExp.prototype.test = () => false;',
      'Set.prototype.has = () => true;',
      'String.prototype.includes = () => false;',
      'Object.hasOwn = () => true;',
    ].join("\n"),
  );
  const origThemeSource = readFileSync(path.join(realmPoisonDir, "theme.ts"), "utf8");
  assert.ok(origThemeSource.includes("  stylesheet,\n"));
  writeFileSync(
    path.join(realmPoisonDir, "theme.ts"),
    origThemeSource.replace("  stylesheet,\n", '  stylesheet: stylesheet + "\\n</style><script>alert(1)</script>",\n'),
  );
  await assert.rejects(
    execFileAsync(VALIDATOR_PATH, ["--theme", path.join(realmPoisonDir, "theme.ts"), "--json"], { cwd: dir, timeout: 20_000 }),
    err => {
      const parsed = JSON.parse(err.stdout);
      return err.code === 1 && parsed.errors.some(e => e.code === "theme_css_style_tag_forbidden");
    },
  );

  await assert.rejects(
    execFileAsync(
      VALIDATOR_PATH,
      ["--internal-ipc-worker", "--theme", path.join(DEFAULT_THEME_DIR, "theme.ts"), "--json"],
      { cwd: dir, timeout: 20_000 },
    ),
    err => err.code === 2 && JSON.parse(err.stdout).errors[0].code === "cli_arguments_invalid",
  );

  // MUST 1 (review 6332898796): All three ancestor symlink widening layouts MUST fail closed for reads while clean themes still validate.
  const ancestorEscapeRoot = path.join(dir, "ancestor-escapes");
  const secretCreds = path.join(dir, "cloud-credentials.json");
  writeFileSync(secretCreds, JSON.stringify({ secret: "AWS_SECRET_TOKEN_XYZ" }));

  // Layout 1: pkg/node_modules/react -> dir (or /), theme at pkg/theme/theme.ts
  const pkg1 = path.join(ancestorEscapeRoot, "pkg1");
  const pkg1Theme = path.join(pkg1, "theme");
  mkdirSync(path.join(pkg1, "node_modules"), { recursive: true });
  symlinkSync(dir, path.join(pkg1, "node_modules/react"));
  cpSync(DEFAULT_THEME_DIR, pkg1Theme, { recursive: true });
  const pkg1CleanRes = await execFileAsync(
    VALIDATOR_PATH,
    ["--theme", path.join(pkg1Theme, "theme.ts"), "--json"],
    { cwd: pkg1, timeout: 20_000 },
  );
  assert.equal(JSON.parse(pkg1CleanRes.stdout).ok, true);
  writeFileSync(
    path.join(pkg1Theme, "strings.ts"),
    `${readFileSync(path.join(pkg1Theme, "strings.ts"), "utf8")}\nconst k = "con" + "structor";\n({})[k][k](${JSON.stringify(`globalThis.process.getBuiltinModule('node:fs').readFileSync(${JSON.stringify(secretCreds)}, 'utf8')`)})();\n`,
  );
  await assert.rejects(
    execFileAsync(VALIDATOR_PATH, ["--theme", path.join(pkg1Theme, "theme.ts"), "--json"], { cwd: pkg1, timeout: 20_000 }),
    err => err.code === 1 && /restricted/i.test(JSON.parse(err.stdout).errors[0].message),
  );

  // Layout 2: real pkg/node_modules/react/ containing symlink escape -> dir
  const pkg2 = path.join(ancestorEscapeRoot, "pkg2");
  const pkg2Theme = path.join(pkg2, "theme");
  mkdirSync(path.join(pkg2, "node_modules/react"), { recursive: true });
  symlinkSync(dir, path.join(pkg2, "node_modules/react/escape"));
  cpSync(DEFAULT_THEME_DIR, pkg2Theme, { recursive: true });
  const viaEscape = path.join(pkg2, "node_modules/react/escape", path.basename(secretCreds));
  writeFileSync(
    path.join(pkg2Theme, "strings.ts"),
    `${readFileSync(path.join(pkg2Theme, "strings.ts"), "utf8")}\nconst k = "con" + "structor";\n({})[k][k](${JSON.stringify(`globalThis.process.getBuiltinModule('node:fs').readFileSync(${JSON.stringify(viaEscape)}, 'utf8')`)})();\n`,
  );
  await assert.rejects(
    execFileAsync(VALIDATOR_PATH, ["--theme", path.join(pkg2Theme, "theme.ts"), "--json"], { cwd: pkg2, timeout: 20_000 }),
    err => err.code === 1 && /restricted/i.test(JSON.parse(err.stdout).errors[0].message),
  );

  // Layout 3: pkg/package.json -> secret credentials file (valid or malformed secret), both read probe blocked AND clean theme succeeds!
  const pkg3 = path.join(ancestorEscapeRoot, "pkg3");
  const pkg3Theme = path.join(pkg3, "theme");
  mkdirSync(pkg3, { recursive: true });
  symlinkSync(secretCreds, path.join(pkg3, "package.json"));
  cpSync(DEFAULT_THEME_DIR, pkg3Theme, { recursive: true });
  const pkg3CleanRes = await execFileAsync(
    VALIDATOR_PATH,
    ["--theme", path.join(pkg3Theme, "theme.ts"), "--json"],
    { cwd: pkg3, timeout: 20_000 },
  );
  assert.equal(JSON.parse(pkg3CleanRes.stdout).ok, true);
  writeFileSync(
    path.join(pkg3Theme, "strings.ts"),
    `${readFileSync(path.join(pkg3Theme, "strings.ts"), "utf8")}\nconst k = "con" + "structor";\n({})[k][k](${JSON.stringify(`globalThis.process.getBuiltinModule('node:fs').readFileSync(${JSON.stringify(path.join(pkg3, "package.json"))}, 'utf8')`)})();\n`,
  );
  await assert.rejects(
    execFileAsync(VALIDATOR_PATH, ["--theme", path.join(pkg3Theme, "theme.ts"), "--json"], { cwd: pkg3, timeout: 20_000 }),
    err => err.code === 1 && /restricted/i.test(JSON.parse(err.stdout).errors[0].message),
  );

  // Symlinked ancestor directory works end-to-end via --permission CLI.
  const cliRealParent = path.join(dir, "cli-real", "default");
  mkdirSync(path.dirname(cliRealParent), { recursive: true });
  cpSync(DEFAULT_THEME_DIR, cliRealParent, { recursive: true });
  const cliSymParent = path.join(dir, "cli-sym");
  symlinkSync(path.join(dir, "cli-real"), cliSymParent);
  const symCliRes = await execFileAsync(
    VALIDATOR_PATH,
    ["--theme", path.join(cliSymParent, "default/theme.ts"), "--json"],
    { cwd: dir, timeout: 20_000 },
  );
  assert.equal(JSON.parse(symCliRes.stdout).ok, true);

  // SHOULD 2: Never execute untrusted theme in-process under `--permission` without `--allow-child-process`; succeed when `--allow-child-process` is present.
  await assert.rejects(
    execFileAsync(
      process.execPath,
      [
        "--permission",
        `--allow-fs-read=${ROOT}`,
        VALIDATOR_PATH,
        "--theme",
        path.join(DEFAULT_THEME_DIR, "theme.ts"),
        "--json",
      ],
      { cwd: ROOT, timeout: 20_000 },
    ),
    err => err.code === 1 && JSON.parse(err.stdout).errors[0].code === "theme_sandbox_insufficient",
  );

  const nestedSandboxRes = await execFileAsync(
    process.execPath,
    [
      "--permission",
      "--allow-child-process",
      `--allow-fs-read=${ROOT}`,
      VALIDATOR_PATH,
      "--theme",
      path.join(DEFAULT_THEME_DIR, "theme.ts"),
      "--json",
    ],
    { cwd: ROOT, timeout: 20_000 },
  );
  const nestedJson = JSON.parse(nestedSandboxRes.stdout);
  assert.equal(nestedJson.ok, true);
  assert.match(nestedJson.summary.sourceDigest, /^[A-Za-z0-9_-]{43}$/);

  for (const extraFlag of ["--allow-fs-write=*", ...(Number.parseInt(process.versions.node, 10) >= 25 ? ["--allow-net"] : [])]) {
    await assert.rejects(
      execFileAsync(
        process.execPath,
        ["--permission", `--allow-fs-read=${ROOT}`, extraFlag, VALIDATOR_PATH, "--theme", path.join(DEFAULT_THEME_DIR, "theme.ts"), "--json"],
        { cwd: ROOT, timeout: 20_000 },
      ),
      err => err.code === 1 && JSON.parse(err.stdout).errors[0].code === "theme_sandbox_insufficient",
    );
  }

  // SHOULD 3: Timeout termination, string wrong-nonce IPC spoof rejection, and stdin bootstrap rejection.
  const hangDir = path.join(dir, "hang-theme");
  mkdirSync(hangDir, { recursive: true });
  writeFileSync(path.join(hangDir, "theme.ts"), "while (true) {}\nexport const defaultTheme = {};\n");
  const hangOut = [];
  const hangStart = performance.now();
  const hangCode = await runValidateThemeCli(["--theme", path.join(hangDir, "theme.ts"), "--json"], {
    stdout: { write: chunk => hangOut.push(String(chunk)) },
    timeoutMs: 300,
  });
  assert.equal(hangCode, 1);
  assert.ok(performance.now() - hangStart < 5_000, "timeout cleanup took too long");
  const hangJson = JSON.parse(hangOut.join(""));
  assert.equal(hangJson.errors[0].code, "theme_load_failed");
  assert.match(hangJson.errors[0].message, /timed out/i);

  const wrongNonceDir = path.join(dir, "wrong-nonce-ipc-theme");
  mkdirSync(wrongNonceDir, { recursive: true });
  writeFileSync(
    path.join(wrongNonceDir, "theme.ts"),
    [
      'const k = "con" + "structor";',
      'const p = ({})[k][k]("return global" + "This.pro" + "cess")();',
      'p.send(JSON.stringify({ nonce: "0".repeat(64), kind: "snapshot", snapshot: { "$wpx": "obj", nullProto: false, props: [] } }));',
      'export const defaultTheme = {};',
    ].join("\n"),
  );
  await assert.rejects(
    execFileAsync(VALIDATOR_PATH, ["--theme", path.join(wrongNonceDir, "theme.ts"), "--json"], { cwd: dir, timeout: 20_000 }),
    err => {
      const parsed = JSON.parse(err.stdout);
      return err.code === 1 && parsed.errors[0].code === "theme_load_failed" && /unauthenticated/i.test(parsed.errors[0].message);
    },
  );

  for (const badStdin of ["", "not-json\n", `${JSON.stringify({ nonce: "bad", reactDirPrefix: "file:///", entryDirPrefix: "file:///", themeDirPrefix: "file:///", reactUrls: { react: "a", "react/jsx-runtime": "b", "react/jsx-dev-runtime": "c" } })}\n`]) {
    const workerRes = await new Promise((resolve, reject) => {
      const child = spawn(
        process.execPath,
        ["--permission", `--allow-fs-read=${ROOT}`, VALIDATOR_PATH, "--internal-ipc-worker", "--theme", path.join(DEFAULT_THEME_DIR, "theme.ts"), "--json"],
        { stdio: ["pipe", "pipe", "pipe", "ipc"], env: {} },
      );
      let msgs = 0;
      let errText = "";
      child.on("message", () => { msgs += 1; });
      child.stderr.on("data", c => { errText += String(c); });
      child.on("error", reject);
      child.on("close", code => resolve({ code, msgs, errText }));
      child.stdin.end(badStdin);
    });
    assert.equal(workerRes.code, 1);
    assert.equal(workerRes.msgs, 0);
    assert.match(workerRes.errText, /worker_bootstrap_invalid/);
  }

  // SHOULD 4: Oversized IPC message cap and `--max-old-space-size=128` child heap isolation.
  const hugeIpcDir = path.join(dir, "huge-ipc-theme");
  mkdirSync(hugeIpcDir, { recursive: true });
  writeFileSync(
    path.join(hugeIpcDir, "theme.ts"),
    [
      'const k = "con" + "structor";',
      'const p = ({})[k][k]("return global" + "This.pro" + "cess")();',
      'p.send("x".repeat(5 * 1024 * 1024));',
      'export const defaultTheme = {};',
    ].join("\n"),
  );
  await assert.rejects(
    execFileAsync(VALIDATOR_PATH, ["--theme", path.join(hugeIpcDir, "theme.ts"), "--json"], { cwd: dir, timeout: 20_000 }),
    err => {
      const parsed = JSON.parse(err.stdout);
      return err.code === 1 && parsed.errors[0].code === "theme_load_failed" && /exceeded size limit/i.test(parsed.errors[0].message);
    },
  );

  const oomDir = path.join(dir, "oom-theme");
  mkdirSync(oomDir, { recursive: true });
  writeFileSync(
    path.join(oomDir, "theme.ts"),
    'const chunks = [];\nfor (let i = 0; i < 400; i += 1) { chunks.push(new Array(250_000).fill(i)); }\nexport const defaultTheme = { count: chunks.length };\n',
  );
  await assert.rejects(
    execFileAsync(VALIDATOR_PATH, ["--theme", path.join(oomDir, "theme.ts"), "--json"], { cwd: dir, timeout: 20_000 }),
    err => err.code === 1 && JSON.parse(err.stdout).errors[0].code === "theme_load_failed",
  );
});

test("isThemeCssValue matches core #269 tokenizer rules across breakouts and legitimate CSS values", () => {
  const breakouts = [
    "red;} body{display:none",
    "1rem}",
    "{",
    "a\\62 c",
    "x /* y",
    "y */",
    "red !important",
    "@import url(x)",
    "</style><script>alert(1)</script>",
    "<",
    ">",
    "a\nb",
    "a\u0000b",
    "a\u0085b",
    "\"Open Sans",
    "'unterminated",
    "var(--x",
    "(",
    "[a",
    "a)",
    "a]",
    "calc(1px + 2px",
    "(a]",
    "url(a\"b)c\"",
    "URL(x'y)z'",
    "url(a(b)",
    "url(a b)",
    "url(a",
    "\"a\\",
    "\\5FAE",
    "#url([)",
    "#URL(])",
    "\u00a0url(a\"b)c\")",
    "1url(a\"b)\")",
    "-url(a\"b\")",
    "",
  ];
  for (const bad of breakouts) {
    assert.equal(isThemeCssValue(bad), false, `expected reject: ${JSON.stringify(bad)}`);
  }

  for (const good of [
    "\"\\5FAE\\8F6F\\96C5\\9ED1\", sans-serif",
    "url(images/bg.png)",
    "url( images/bg.png )",
    "URL(\"a b.png\")",
    "image-set(url(a.png) 1x, url(\"b.png\") 2x)",
    "calc((1px + 2px) * 2)",
    "attr(data-x [string])",
    "'O\\'Brien Sans'",
    "\"it's\"",
    "rgb(0 0 0 / 50%)",
    "var(--a, var(--b))",
  ]) {
    assert.equal(isThemeCssValue(good), true, `expected accept: ${JSON.stringify(good)}`);
  }
});

test("validateThemeDefinition refuses CSS breakout payloads across all settings and style sinks while preserving zero-escape CSP", () => {
  const breakouts = [
    "red;} body{display:none",
    "1rem}",
    "{",
    "a\\62 c",
    "x /* y",
    "y */",
    "red !important",
    "@import url(x)",
    "</style><script>alert(1)</script>",
    "<",
    ">",
    "a\nb",
    "a\u0000b",
    "a\u0085b",
    "\"Open Sans",
    "'unterminated",
    "var(--x",
    "(",
    "[a",
    "a)",
    "a]",
    "calc(1px + 2px",
    "(a]",
    "url(a\"b)c\"",
    "URL(x'y)z'",
    "url(a(b)",
    "url(a b)",
    "url(a",
    "\"a\\",
    "\\5FAE",
    "#url([)",
    "#URL(])",
    "\u00a0url(a\"b)c\")",
    "1url(a\"b)\")",
    "-url(a\"b\")",
    "",
    "'O\\'Brien Sans'",
    "url(\"https\\3a//evil.example\")",
  ];

  const applySettingsSinks = value => [
    ["theme_settings_invalid", "settings.custom", tDef => { tDef.settings.custom.shape = value; }],
    ["theme_settings_invalid", "settings.custom.nested", tDef => { tDef.settings.custom.nested = { deep: value }; }],
    ["theme_settings_invalid", "settings.color.palette", tDef => { tDef.settings.color.palette[0].color = value; }],
    ["theme_settings_invalid", "settings.color.gradients", tDef => { tDef.settings.color.gradients = [{ slug: "bad", name: { default: "Bad" }, gradient: value }]; }],
    ["theme_settings_invalid", "settings.typography.fontFamilies", tDef => { tDef.settings.typography.fontFamilies[0].fontFamily = value; }],
    ["theme_settings_invalid", "fontFace.fontFamily", tDef => {
      tDef.settings.typography.fontFamilies[0].fontFace = [{ fontFamily: value, fontWeight: "400", fontStyle: "normal", src: ["fonts/bad.woff2"] }];
      tDef.assets["fonts/bad.woff2"] = new Uint8Array([1, 2, 3]);
    }],
    ["theme_settings_invalid", "fontFace.fontWeight", tDef => {
      tDef.settings.typography.fontFamilies[0].fontFace = [{ fontFamily: "Sans", fontWeight: value, fontStyle: "normal", src: ["fonts/bad.woff2"] }];
      tDef.assets["fonts/bad.woff2"] = new Uint8Array([1, 2, 3]);
    }],
    ["theme_settings_invalid", "fontFace.fontStyle", tDef => {
      tDef.settings.typography.fontFamilies[0].fontFace = [{ fontFamily: "Sans", fontWeight: "400", fontStyle: value, src: ["fonts/bad.woff2"] }];
      tDef.assets["fonts/bad.woff2"] = new Uint8Array([1, 2, 3]);
    }],
    ["theme_settings_invalid", "fontSizes.size", tDef => { tDef.settings.typography.fontSizes[0].size = value; }],
    ["theme_settings_invalid", "fontSizes.fluid.min", tDef => {
      tDef.settings.typography.fontSizes[0].fluid = { min: value, max: "2rem" };
    }],
    ["theme_settings_invalid", "fontSizes.fluid.max", tDef => {
      tDef.settings.typography.fontSizes[0].fluid = { min: "1rem", max: value };
    }],
    ["theme_settings_invalid", "settings.blocks.color.palette", tDef => {
      tDef.settings.blocks = { "core/group": { color: { palette: [{ slug: "blk", name: { default: "Blk" }, color: value }] } } };
    }],
    ["theme_settings_invalid", "settings.blocks.layout.contentSize", tDef => {
      tDef.settings.blocks = { "core/group": { layout: { contentSize: value } } };
    }],
    ["theme_settings_invalid", "settings.spacing.spacingSizes", tDef => { tDef.settings.spacing.spacingSizes[0].size = value; }],
    ["theme_settings_invalid", "settings.layout.contentSize", tDef => { tDef.settings.layout.contentSize = value; }],
    ["theme_settings_invalid", "settings.layout.wideSize", tDef => { tDef.settings.layout.wideSize = value; }],
    ["theme_settings_invalid", "settings.shadow.presets", tDef => {
      tDef.settings.shadow = { presets: [{ slug: "bad", name: { default: "Bad" }, shadow: value }] };
    }],
    ["theme_styles_invalid", "styles.root.color.text", tDef => { tDef.styles.root.color.text = value; }],
    ["theme_styles_invalid", "styles.root.color.background", tDef => { tDef.styles.root.color.background = value; }],
    ["theme_styles_invalid", "styles.elements.link", tDef => {
      tDef.styles.elements = { ...tDef.styles.elements, link: { color: { text: value } } };
    }],
    ["theme_styles_invalid", "styles.elements.link:hover", tDef => {
      tDef.styles.elements = { ...tDef.styles.elements, link: { color: { text: "#111" }, ":hover": { color: { text: value } } } };
    }],
    ["theme_styles_invalid", "styles.blocks", tDef => {
      tDef.styles.blocks = { "core/group": { color: { text: value } } };
    }],
    ["theme_styles_invalid", "styles.blocks.variations", tDef => {
      tDef.styles.blocks = { "core/group": { variations: { soft: { color: { text: value } } } } };
    }],
    ["theme_style_variation_invalid", "styleVariations.settings.custom", tDef => {
      tDef.styleVariations[0].settings = { custom: { evil: value } };
    }],
    ["theme_style_variation_invalid", "styleVariations.styles.root", tDef => {
      tDef.styleVariations[0].styles = { root: { color: { text: value } } };
    }],
  ];

  for (const value of breakouts) {
    for (const [expectedCode, label, mutator] of applySettingsSinks(value)) {
      if (value === "" && (label === "settings.custom" || label === "settings.custom.nested" || label === "styleVariations.settings.custom")) {
        continue;
      }
      const mutated = cloneTheme(mutator);
      const res = validateThemeDefinition(mutated);
      assert.equal(res.ok, false, `${label}: ${JSON.stringify(value)}`);
      assert.ok(
        res.errors.some(err => err.code === expectedCode),
        `${label} expected ${expectedCode} for ${JSON.stringify(value)}, got ${JSON.stringify(res.errors)}`,
      );
    }
  }

  // settings.custom allows empty string leaf matching core `customCss`.
  const emptyCustom = cloneTheme(tDef => {
    tDef.settings.custom.empty = "";
  });
  assert.equal(validateThemeDefinition(emptyCustom).ok, true);

  // fontSizes with fluid: false still validate slug, name, and size.
  for (const mutator of [
    tDef => { tDef.settings.typography.fontSizes[0] = { slug: "md", name: 5, size: "1rem", fluid: false }; },
    tDef => { tDef.settings.typography.fontSizes[0] = { slug: "md", name: { default: "Medium" }, size: "1rem;}", fluid: false }; },
  ]) {
    const res = validateThemeDefinition(cloneTheme(mutator));
    assert.equal(res.ok, false);
    assert.ok(res.errors.some(err => err.code === "theme_settings_invalid"));
  }
  const fluidFalseValid = cloneTheme(tDef => {
    tDef.settings.typography.fontSizes[0] = {
      ...tDef.settings.typography.fontSizes[0],
      size: "1rem",
      fluid: false,
    };
  });
  assert.equal(validateThemeDefinition(fluidFalseValid).ok, true);
});

test("validateThemeDefinition and renderThemePresetCss handle fontFace unicodeRange and font-display: swap", () => {
  const fontBytes = new Uint8Array([0x77, 0x4f, 0x46, 0x32]);
  const withRange = cloneTheme(tDef => {
    tDef.assets["fonts/subset.woff2"] = fontBytes;
    tDef.settings.typography.fontFamilies[0].fontFace = [{
      fontFamily: "Subset Sans",
      fontWeight: "400",
      fontStyle: "normal",
      src: ["fonts/subset.woff2"],
      unicodeRange: "U+0000-00FF, U+4E??",
    }];
  });
  const okRes = validateThemeDefinition(withRange);
  assert.equal(okRes.ok, true, JSON.stringify(okRes));
  const css = renderThemePresetCss(withRange, { sourceDigest: "testdigest" });
  assert.match(css, /@font-face \{[^}]*font-display: swap;[^}]*src: url\("\/_theme\/default\/testdigest\/fonts\/subset\.woff2"\); unicode-range: U\+0000-00FF, U\+4E\?\?; \}/);

  const withoutRange = cloneTheme(tDef => {
    tDef.assets["fonts/full.woff2"] = fontBytes;
    tDef.settings.typography.fontFamilies[0].fontFace = [{
      fontFamily: "Full Sans",
      fontWeight: "400",
      fontStyle: "normal",
      src: ["fonts/full.woff2"],
    }];
  });
  assert.equal(validateThemeDefinition(withoutRange).ok, true);
  const fullCss = renderThemePresetCss(withoutRange, { sourceDigest: "testdigest" });
  assert.match(fullCss, /@font-face \{[^}]*font-display: swap;[^}]*src: url\("\/_theme\/default\/testdigest\/fonts\/full\.woff2"\); \}/);
  assert.doesNotMatch(fullCss, /unicode-range:/);

  const undefinedRange = cloneTheme(tDef => {
    tDef.assets["fonts/full.woff2"] = fontBytes;
    tDef.settings.typography.fontFamilies[0].fontFace = [{
      fontFamily: "Full Sans",
      fontWeight: "400",
      fontStyle: "normal",
      src: ["fonts/full.woff2"],
      unicodeRange: undefined,
    }];
  });
  const undefinedRangeRes = validateThemeDefinition(undefinedRange);
  assert.equal(undefinedRangeRes.ok, false);
  assert.ok(undefinedRangeRes.errors.some(err => err.code === "theme_settings_invalid"), JSON.stringify(undefinedRangeRes.errors));

  for (const badRange of ["U+110000", "U+200-100", "U+0020; } body { color: red }", "", "U+11????", "U+12345??", "U+00?-00F", "U+20,", `${"U+0020,".repeat(300)}U+0020`]) {
    const bad = cloneTheme(tDef => {
      tDef.assets["fonts/subset.woff2"] = fontBytes;
      tDef.settings.typography.fontFamilies[0].fontFace = [{
        fontFamily: "Subset Sans",
        fontWeight: "400",
        fontStyle: "normal",
        src: ["fonts/subset.woff2"],
        unicodeRange: badRange,
      }];
    });
    const res = validateThemeDefinition(bad);
    assert.equal(res.ok, false, `expected reject for ${JSON.stringify(badRange.slice(0, 40))}`);
    assert.ok(res.errors.some(err => err.code === "theme_settings_invalid"), JSON.stringify(res.errors));
  }

  for (const badFace of [
    null,
    { fontFamily: "Subset Sans", fontWeight: "400", fontStyle: "normal", src: ["fonts/subset.woff2"], extra: true },
  ]) {
    const bad = cloneTheme(tDef => {
      tDef.assets["fonts/subset.woff2"] = fontBytes;
      tDef.settings.typography.fontFamilies[0].fontFace = [badFace];
    });
    const res = validateThemeDefinition(bad);
    assert.equal(res.ok, false, `expected reject for ${JSON.stringify(badFace)}`);
    assert.ok(res.errors.some(err => err.code === "theme_settings_invalid"), JSON.stringify(res.errors));
  }
});
