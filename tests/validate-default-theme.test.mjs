import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";

import { defaultTheme } from "../src/themes/default/theme.ts";
import {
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
  assert.equal(res1.summary.version, "3.1.0");
  assert.equal(res1.summary.themeApiVersion, "2");
  assert.match(res1.summary.sourceDigest, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(res1.summary.sourceDigest, res2.summary.sourceDigest);
  assert.equal(res1.summary.sourceDigest, themeSourceDigest(DEFAULT_THEME_DIR));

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
    ["theme_required_template_missing", tDef => { delete tDef.templates["page"]; }],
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

  // Hostile symlink + forbidden import inside copied theme directory fails closed.
  const dir = realpathSync(mkdtempSync(path.join(tmpdir(), "wpx-theme-sym-")));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const themeCopy = path.join(dir, "default");
  cpSync(DEFAULT_THEME_DIR, themeCopy, { recursive: true });
  writeFileSync(path.join(themeCopy, "bad-import.ts"), 'import { x } from "left-pad";\nexport const v = x;\n');
  const impRes = validateThemeDefinition(defaultTheme, { themeDir: themeCopy });
  assert.equal(impRes.ok, false);
  assert.ok(impRes.errors.some(e => e.code === "theme_core_import_forbidden"));

  rmSync(path.join(themeCopy, "bad-import.ts"));
  symlinkSync(path.join(themeCopy, "theme.ts"), path.join(themeCopy, "evil-link.ts"));
  assert.throws(() => themeSourceDigest(themeCopy), /theme_source_entry_invalid:evil-link\.ts/);
  const symRes = validateThemeDefinition(defaultTheme, { themeDir: themeCopy });
  assert.equal(symRes.ok, false);
  assert.ok(symRes.errors.some(e => e.code === "theme_source_invalid"));
});

test("wpx-validate-theme CLI runs directly via extensionless symlink, installs cleanly in node_modules, and imports side-effect-free", async t => {
  const dir = realpathSync(mkdtempSync(path.join(tmpdir(), "wpx-theme-cli-")));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const binDir = path.join(dir, "npm bin with spaces");
  mkdirSync(binDir, { recursive: true, mode: 0o700 });
  const linkPath = path.join(binDir, "wpx-validate-theme");
  symlinkSync(VALIDATOR_PATH, linkPath);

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
});
