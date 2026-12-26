#!/usr/bin/env node
/**
 * Standalone Theme API v2 validator and reproducible release digest tool
 * (ADR-0047, ADR-0059 D1). Imports zero WebpageX core modules and zero
 * third-party npm packages.
 */
import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { lstatSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import process from "node:process";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  REGISTERED_POST_TYPE_KEYS,
  STATIC_DOCUMENT_PROFILE,
  THEME_API_VERSION,
  THEME_BLOCK_TYPES,
  THEME_COMPATIBILITY,
  THEME_ELEMENT_NAMES,
  THEME_LAYER_ORDER,
  THEME_PRESET_CATEGORIES,
  THEME_RELEASE_DIGEST_PROFILE,
  THEME_STYLE_CSS_PROPERTIES,
} from "../contract/constants.mjs";
import { validateContentBlock } from "./content-block.mjs";
import { analyzeModuleSource } from "./js-lexer.mjs";

const REGISTERED_POST_TYPES_SET = new Set(REGISTERED_POST_TYPE_KEYS);
const THEME_BLOCK_TYPES_SET = new Set(THEME_BLOCK_TYPES);
const THEME_ELEMENT_NAMES_SET = new Set(THEME_ELEMENT_NAMES);
const THEME_NAME_RE = /^[a-z0-9]+(?:[.-][a-z0-9]+)*$/;
const THEME_SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const LOCALE_TAG_RE = /^(?:default|[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*)$/;
const SEMVER_RE = /^\d+\.\d+\.\d+$/;
const DIGEST43_RE = /^[A-Za-z0-9_-]{43}$/;
const PRESET_REFERENCE_RE = /^var:preset\|(color|gradient|font-family|font-size|spacing|shadow)\|([a-z0-9]+(?:-[a-z0-9]+)*)$/;
const CORE_IMPORT_RE = new RegExp(`\\bapp${"s/"}(?:web${"pagex"}|control-${"plane"})\\/`);
const FORBIDDEN_ALL_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const FORBIDDEN_PROTO_ONLY = new Set(["__proto__"]);
const TEMPLATE_PART_AREAS = new Set(["header", "footer", "sidebar", "uncategorized"]);
const MAX_JSON_DEPTH = 16;

const THEME_STYLE_VOCABULARY = Object.freeze([
  { group: "color", property: "text", cssProperty: "color" },
  { group: "color", property: "background", cssProperty: "background-color" },
  { group: "color", property: "gradient", cssProperty: "background-image" },
  { group: "typography", property: "fontFamily", cssProperty: "font-family" },
  { group: "typography", property: "fontSize", cssProperty: "font-size" },
  { group: "typography", property: "fontWeight", cssProperty: "font-weight" },
  { group: "typography", property: "fontStyle", cssProperty: "font-style" },
  { group: "typography", property: "lineHeight", cssProperty: "line-height" },
  { group: "typography", property: "letterSpacing", cssProperty: "letter-spacing" },
  { group: "typography", property: "textTransform", cssProperty: "text-transform" },
  { group: "spacing", property: "padding", cssProperty: "padding" },
  { group: "spacing", property: "margin", cssProperty: "margin" },
  { group: "spacing", property: "blockGap", cssProperty: "gap" },
  { group: "border", property: "color", cssProperty: "border-color" },
  { group: "border", property: "radius", cssProperty: "border-radius" },
  { group: "border", property: "style", cssProperty: "border-style" },
  { group: "border", property: "width", cssProperty: "border-width" },
  { group: "shadow", property: "shadow", cssProperty: "box-shadow" },
]);

const STYLE_GROUP_KEYS = Object.freeze(["color", "typography", "spacing", "border", "shadow"]);
const ELEMENT_PSEUDO_KEYS = new Set([":hover", ":focus-visible", ":active"]);
const STYLE_PROPS_BY_GROUP = Object.freeze(
  STYLE_GROUP_KEYS.reduce((acc, g) => {
    acc[g] = new Set(THEME_STYLE_VOCABULARY.filter(row => row.group === g).map(row => row.property));
    return acc;
  }, {}),
);

/** Returns true when `metaUrl` is the directly invoked CLI script, resolving npm-bin symlinks. */
export function isCliEntrypoint(metaUrl, argv1 = process.argv[1]) {
  if (typeof argv1 !== "string" || argv1.length === 0) return false;
  try {
    return realpathSync(path.resolve(argv1)) === realpathSync(fileURLToPath(metaUrl));
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Strict object, descriptor & bounded-JSON parity (mirrors core contract-values.ts)
// ---------------------------------------------------------------------------

function isPlainRecord(value, { allowConstructorKey = false } = {}) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return false;
  const banned = allowConstructorKey ? FORBIDDEN_PROTO_ONLY : FORBIDDEN_ALL_KEYS;
  const keys = Reflect.ownKeys(value);
  const descs = Object.getOwnPropertyDescriptors(value);
  for (const key of keys) {
    if (typeof key !== "string" || banned.has(key)) return false;
    const d = descs[key];
    if (!d || !d.enumerable || !Object.hasOwn(d, "value")) return false;
  }
  return true;
}

function isStrictArray(value) {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) return false;
  const keys = Reflect.ownKeys(value);
  if (keys.length !== value.length + 1 || keys.some(k => typeof k !== "string")) return false;
  const descs = Object.getOwnPropertyDescriptors(value);
  for (let i = 0; i < value.length; i += 1) {
    const d = descs[String(i)];
    if (!d || !d.enumerable || !Object.hasOwn(d, "value")) return false;
  }
  return true;
}

function closedRecord(value, required, optional = [], opts = {}) {
  if (!isPlainRecord(value, opts)) return false;
  const presentKeys = Object.keys(value);
  const allowed = new Set([...required, ...optional]);
  return presentKeys.every(k => allowed.has(k)) && required.every(k => Object.hasOwn(value, k));
}

function boundedJsonObject(
  value,
  limits = { depth: 16, nodes: 8192, bytes: 262_144 },
  { allowConstructorKey = false } = {},
) {
  if (!isPlainRecord(value, { allowConstructorKey })) return false;
  let nodes = 0;
  const active = new Set();
  const banned = allowConstructorKey ? FORBIDDEN_PROTO_ONLY : FORBIDDEN_ALL_KEYS;
  const visit = (entry, depth) => {
    nodes += 1;
    if (nodes > limits.nodes || depth > limits.depth) return false;
    if (entry === null || typeof entry === "boolean") return true;
    if (typeof entry === "number") return Number.isFinite(entry);
    if (typeof entry === "string") return entry.length <= limits.bytes && entry.isWellFormed();
    if (typeof entry !== "object" || active.has(entry)) return false;
    if (Array.isArray(entry)) {
      if (!isStrictArray(entry) || entry.length > limits.nodes) return false;
      active.add(entry);
      const valid = entry.every(child => visit(child, depth + 1));
      active.delete(entry);
      return valid;
    }
    if (!isPlainRecord(entry, { allowConstructorKey })) return false;
    const keys = Reflect.ownKeys(entry);
    if (keys.length > limits.nodes) return false;
    for (const k of keys) {
      if (typeof k !== "string" || banned.has(k) || k.length > 256) return false;
    }
    active.add(entry);
    const valid = Object.entries(entry).every(([, child]) => visit(child, depth + 1));
    active.delete(entry);
    return valid;
  };
  if (!visit(value, 0)) return false;
  try {
    return Buffer.byteLength(JSON.stringify(value), "utf8") <= limits.bytes;
  } catch {
    return false;
  }
}

function safeDefineProp(target, key, val) {
  if (key === "__proto__") return;
  Object.defineProperty(target, key, {
    value: val,
    enumerable: true,
    writable: true,
    configurable: true,
  });
}

function cleanClone(value, depth = 0, seen = new Set()) {
  if (depth > MAX_JSON_DEPTH) throw new Error("theme_structure_too_deep");
  if (value === null || typeof value !== "object") return value;
  if (seen.has(value)) throw new Error("theme_structure_cyclic");
  seen.add(value);
  try {
    if (isStrictArray(value)) {
      return value.map(item => cleanClone(item, depth + 1, seen));
    }
    if (!isPlainRecord(value, { allowConstructorKey: true })) {
      throw new Error("theme_structure_invalid");
    }
    const copy = {};
    for (const key of Object.keys(value)) {
      safeDefineProp(copy, key, cleanClone(value[key], depth + 1, seen));
    }
    return copy;
  } finally {
    seen.delete(value);
  }
}

// ---------------------------------------------------------------------------
// Text, Key, Template-Key, Asset Path & CSS Scalar predicates
// ---------------------------------------------------------------------------

function isSafeText(value, max = 512) {
  return typeof value === "string" && value.length <= max && value.isWellFormed();
}

function isSlugKey(value, max = 160) {
  return isSafeText(value, max) && value.length > 0 && THEME_SLUG_RE.test(value);
}

function isThemeNameKey(value, max = 96) {
  return isSafeText(value, max) && value.length > 0 && THEME_NAME_RE.test(value);
}

function isTemplateSegment(value) {
  return (
    typeof value === "string"
    && value.length > 0
    && value.length <= 200
    && !/[\s.%\\/\u0000-\u001f\u007f:?#<>"'`]/u.test(value)
    && value !== "."
    && value !== ".."
  );
}

function isDeclaredTemplateKey(value) {
  return (
    typeof value === "string"
    && value.length > 0
    && value.length <= 240
    && value.isWellFormed()
    && value === value.normalize("NFC")
    && value.split("/").every(isTemplateSegment)
  );
}

function isLogicalTemplateKey(value) {
  if (typeof value !== "string" || value.length === 0 || value.length > 240 || value !== value.normalize("NFC")) {
    return false;
  }
  try {
    return value.split("/").every(segment => {
      const decoded = decodeURIComponent(segment);
      return isTemplateSegment(decoded) && decoded === decoded.normalize("NFC");
    });
  } catch {
    return false;
  }
}

function isSafeAssetPath(value) {
  return (
    isSafeText(value, 256)
    && value.length > 0
    && !value.startsWith("/")
    && !value.includes("\\")
    && !value.includes("\0")
    && value.split("/").every(seg => seg.length > 0 && seg !== "." && seg !== "..")
  );
}

/**
 * True when the `(` at `index` follows `url` and its first non-space character
 * is not a quote, whatever comes before `url`: the content then has to be safe
 * whether the browser reads a url token or an ordinary `(` block.
 */
function unquotedUrlStart(value, index) {
  if (index < 3 || value.slice(index - 3, index).toLowerCase() !== "url") return false;
  const first = /^ *(.?)/.exec(value.slice(index + 1))[1];
  return first !== "\"" && first !== "'";
}

/** Index of the `)` that ends an unquoted url, or -1 when the browser would read a bad url. */
function unquotedUrlEnd(value, from) {
  let index = from;
  while (value[index] === " ") index += 1;
  for (; index < value.length; index += 1) {
    const character = value[index];
    if (character === ")") return index;
    if (character === " ") {
      while (value[index + 1] === " ") index += 1;
      return value[index + 1] === ")" ? index + 1 : -1;
    }
    if (character === "\"" || character === "'" || character === "(" || character === "[" || character === "]" || character === "\\") return -1;
  }
  return -1;
}

/**
 * Matches WebpageX core's `isThemeCssValue` declaration-value check:
 * no `;`, braces, `!` or `@`, no comments (`/*`, `*\/`), no `<` or `>`,
 * no C0/DEL/C1 control characters, quotes closed, `(` and `[` balanced,
 * backslash escape allowed only inside a closed quoted string, and
 * unquoted `url(` holding no quote, `(`, `[`, `]`, backslash or inner space.
 */
export function isThemeCssValue(value, max = 2048) {
  if (!isSafeText(value, max) || value.length === 0) return false;
  if (/[;{}<>!@\u0000-\u001f\u007f-\u009f]/.test(value) || value.includes("/*") || value.includes("*/")) return false;
  const closers = [];
  let quote = null;
  for (let index = 0; index < value.length; index += 1) {
    const character = value[index];
    if (quote !== null) {
      if (character === "\\") {
        if (index + 1 >= value.length) return false;
        index += 1;
      } else if (character === quote) {
        quote = null;
      }
      continue;
    }
    if (character === "\\") return false;
    if (character === "\"" || character === "'") quote = character;
    else if (character === "[") closers.push("]");
    else if (character === "(") {
      if (!unquotedUrlStart(value, index)) closers.push(")");
      else {
        const close = unquotedUrlEnd(value, index + 1);
        if (close < 0) return false;
        index = close;
      }
    } else if (character === ")" || character === "]") {
      if (closers.pop() !== character) return false;
    }
  }
  return quote === null && closers.length === 0;
}

function isSafeCssScalar(value, max = 2048) {
  // Retain the standalone validator's zero-backslash-escape invariant on top of `isThemeCssValue`.
  return isThemeCssValue(value, max) && !value.includes("\\");
}

function sha256Base64Url(bytes) {
  return createHash("sha256").update(bytes).digest("base64url");
}

function canonicalJsonSimple(value) {
  return JSON.stringify(value);
}

// ---------------------------------------------------------------------------
// Source Directory Provenance & Lexer-Backed Inspection (ancestor symlinks ok)
// ---------------------------------------------------------------------------

/**
 * Deterministic source directory digest matching core `product-theme-lock.mjs`:
 * canonical JSON over sorted `[relativePath, sha256Base64Url]` file entries.
 * Refuses `directory` itself being a symlink or any symlink/special file inside
 * `directory`, while permitting symlinked ancestor directories (e.g., `/tmp`).
 */
export function themeSourceDigest(directory) {
  const unresolved = path.resolve(directory);
  let rootStat;
  try {
    rootStat = lstatSync(unresolved);
  } catch {
    throw new Error("theme_source_directory_invalid");
  }
  if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) {
    throw new Error("theme_source_directory_invalid");
  }
  const realDir = realpathSync(unresolved);

  let entryStat;
  try {
    entryStat = lstatSync(path.join(realDir, "theme.ts"));
  } catch {
    throw new Error("theme_source_directory_invalid");
  }
  if (!entryStat.isFile() || entryStat.isSymbolicLink()) {
    throw new Error("theme_source_directory_invalid");
  }

  const files = [];
  const visit = relative => {
    const dir = relative ? path.join(realDir, relative) : realDir;
    for (const name of readdirSync(dir).sort()) {
      if (!name.isWellFormed()) {
        throw new Error("theme_source_entry_invalid:malformed_name");
      }
      const rel = relative ? `${relative}/${name}` : name;
      const abs = path.join(realDir, rel);
      const st = lstatSync(abs);
      if (st.isSymbolicLink()) {
        throw new Error(`theme_source_entry_invalid:${rel}`);
      }
      if (st.isDirectory()) {
        visit(rel);
      } else if (st.isFile()) {
        files.push([rel, sha256Base64Url(readFileSync(abs))]);
      } else {
        throw new Error(`theme_source_entry_invalid:${rel}`);
      }
    }
  };
  visit("");
  return sha256Base64Url(Buffer.from(canonicalJsonSimple(files), "utf8"));
}

function inspectSingleSourceFile(absFile, realThemeDir, displayRel, errors) {
  const source = readFileSync(absFile, "utf8");
  if (CORE_IMPORT_RE.test(source)) {
    errors.push({ code: "theme_core_import_forbidden", message: `${displayRel} references core monorepo paths` });
  }
  const { statics, dynamics, forbiddenCalls } = analyzeModuleSource(source);
  if (dynamics.length > 0) {
    errors.push({ code: "theme_core_import_forbidden", message: `${displayRel} uses forbidden dynamic import()` });
  }
  for (const bad of forbiddenCalls) {
    errors.push({ code: "theme_core_import_forbidden", message: `${displayRel} uses forbidden runtime API "${bad.name}"` });
  }
  for (const imp of statics) {
    const spec = imp.specifier;
    if (spec === "react") continue;
    if (spec === "@webpagex/theme/contract" && imp.isTypeOnly) continue;
    if (spec.includes("domain/theme/") || CORE_IMPORT_RE.test(spec)) {
      errors.push({ code: "theme_core_import_forbidden", message: `${displayRel} imports forbidden core module "${spec}"` });
      continue;
    }
    if (!spec.startsWith(".")) {
      errors.push({ code: "theme_core_import_forbidden", message: `${displayRel} imports forbidden external package "${spec}"` });
      continue;
    }
    const target = path.resolve(path.dirname(absFile), spec);
    const relToTheme = path.relative(realThemeDir, target);
    if (relToTheme.startsWith("..") || path.isAbsolute(relToTheme)) {
      if (/contract\/theme-api(?:\.[cm]?ts|\.[cm]?js)$/.test(spec) && imp.isTypeOnly) {
        continue;
      }
      errors.push({ code: "theme_core_import_forbidden", message: `${displayRel} escapes themeDir via "${spec}"` });
    }
  }
}

function walkAndInspectDir(realRootDir, errors) {
  const inspectedAbs = new Set();
  const visit = relative => {
    const dir = relative ? path.join(realRootDir, relative) : realRootDir;
    for (const name of readdirSync(dir).sort()) {
      const rel = relative ? `${relative}/${name}` : name;
      const abs = path.join(realRootDir, rel);
      const st = lstatSync(abs);
      if (st.isSymbolicLink() || (!st.isDirectory() && !st.isFile())) {
        throw new Error(`theme_source_entry_invalid:${rel}`);
      }
      if (st.isDirectory()) {
        visit(rel);
        continue;
      }
      if (!/\.(?:[cm]?ts|[cm]?js)$/.test(name)) continue;
      inspectedAbs.add(abs);
      inspectSingleSourceFile(abs, realRootDir, rel, errors);
    }
  };
  visit("");
  return inspectedAbs;
}

function inspectThemeSourceFiles(themeDir, errors, { extraEntryFile } = {}) {
  const unresolved = path.resolve(themeDir);
  const rootStat = lstatSync(unresolved);
  if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) {
    throw new Error("theme_source_directory_invalid");
  }
  const realDir = realpathSync(unresolved);
  const inspectedAbs = walkAndInspectDir(realDir, errors);

  if (extraEntryFile !== undefined) {
    const resolvedExtra = path.resolve(extraEntryFile);
    const st = lstatSync(resolvedExtra);
    if (st.isSymbolicLink() || !st.isFile()) {
      throw new Error("theme_source_entry_invalid:entrypoint");
    }
    const realExtra = realpathSync(resolvedExtra);
    if (!inspectedAbs.has(realExtra)) {
      const extraBase = path.dirname(realExtra);
      const extraStat = lstatSync(extraBase);
      if (!extraStat.isDirectory() || extraStat.isSymbolicLink()) {
        throw new Error("theme_source_directory_invalid");
      }
      walkAndInspectDir(realpathSync(extraBase), errors);
    }
  }
}

// ---------------------------------------------------------------------------
// Preset & CSS rendering
// ---------------------------------------------------------------------------

function kebab(value) {
  return value
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase();
}

function themePresetVariable(category, slug) {
  return `--wpx--preset--${category}--${slug}`;
}

function parseThemePresetReference(value) {
  const match = PRESET_REFERENCE_RE.exec(value);
  return match ? { category: match[1], slug: match[2] } : null;
}

function themeStyleCssValue(value) {
  const preset = parseThemePresetReference(value);
  return preset ? `var(${themePresetVariable(preset.category, preset.slug)})` : value;
}

function presetRows(settings) {
  if (!isPlainRecord(settings, { allowConstructorKey: true })) return [];
  const rows = [];
  const collect = (arr, category, keyName) => {
    if (!Array.isArray(arr)) return;
    for (const row of arr) {
      if (isPlainRecord(row, { allowConstructorKey: true })) rows.push([category, row.slug, row[keyName]]);
    }
  };
  collect(settings.color?.palette, "color", "color");
  collect(settings.color?.gradients, "gradient", "gradient");
  collect(settings.typography?.fontFamilies, "font-family", "fontFamily");
  collect(settings.typography?.fontSizes, "font-size", "size");
  collect(settings.spacing?.spacingSizes, "spacing", "size");
  collect(settings.shadow?.presets, "shadow", "shadow");
  return rows;
}

function customVariables(value, prefix, output, depth = 0, seen = new Set()) {
  if (!isPlainRecord(value, { allowConstructorKey: true }) || depth > MAX_JSON_DEPTH || seen.has(value)) return;
  seen.add(value);
  try {
    for (const key of Object.keys(value)) {
      if (key === "__proto__") continue;
      const entry = value[key];
      const name = `${prefix}--${kebab(key)}`;
      if (isPlainRecord(entry, { allowConstructorKey: true })) {
        customVariables(entry, name, output, depth + 1, seen);
      } else if (typeof entry === "string" || typeof entry === "number" || typeof entry === "boolean") {
        // Emit all scalar custom values faithfully so rendered CSS checks see everything.
        output.push(`${name}: ${String(entry)};`);
      }
    }
  } finally {
    seen.delete(value);
  }
}

function themeStyleDeclarations(groups) {
  if (!isPlainRecord(groups)) return "";
  const output = [];
  for (const row of THEME_STYLE_VOCABULARY) {
    const group = Object.hasOwn(groups, row.group) ? groups[row.group] : undefined;
    if (!isPlainRecord(group)) continue;
    const value = Object.hasOwn(group, row.property) ? group[row.property] : undefined;
    if (isSafeCssScalar(value, 2048)) {
      output.push(`${row.cssProperty}: ${themeStyleCssValue(value)};`);
    }
  }
  return output.join(" ");
}

function cssRule(selector, groups) {
  const body = themeStyleDeclarations(groups);
  return body ? `${selector} { ${body} }\n` : "";
}

function elementSelector(name) {
  if (name === "link") return "a";
  if (name === "heading") return "h1, h2, h3, h4, h5, h6";
  return name;
}

function stateSelector(selector, state) {
  return selector.split(", ").map(part => `${part}${state}`).join(", ");
}

function themeStyleRules(styles) {
  if (!isPlainRecord(styles)) return "";
  let output = cssRule(":root", styles.root);
  if (isPlainRecord(styles.elements)) {
    for (const [name, value] of Object.entries(styles.elements)) {
      if (!isPlainRecord(value) || !THEME_ELEMENT_NAMES_SET.has(name)) continue;
      const groups = {};
      for (const g of STYLE_GROUP_KEYS) {
        if (Object.hasOwn(value, g)) safeDefineProp(groups, g, value[g]);
      }
      const selector = elementSelector(name);
      output += cssRule(selector, groups);
      for (const state of [":hover", ":focus-visible", ":active"]) {
        if (Object.hasOwn(value, state) && isPlainRecord(value[state])) {
          output += cssRule(stateSelector(selector, state), value[state]);
        }
      }
    }
  }
  if (isPlainRecord(styles.blocks)) {
    for (const [blockType, value] of Object.entries(styles.blocks)) {
      if (!isPlainRecord(value) || !THEME_BLOCK_TYPES_SET.has(blockType)) continue;
      const groups = {};
      for (const g of STYLE_GROUP_KEYS) {
        if (Object.hasOwn(value, g)) safeDefineProp(groups, g, value[g]);
      }
      output += cssRule(`.wp-block-${blockType.replace(/^core\//, "")}`, groups);
      if (isPlainRecord(value.variations)) {
        for (const [name, variation] of Object.entries(value.variations)) {
          if (!isSlugKey(name) || !isPlainRecord(variation)) continue;
          output += cssRule(`.is-style-${name}`, variation);
        }
      }
    }
  }
  return output;
}

function renderVariables(settings, releaseId = "theme", sourceDigest = "local") {
  const output = presetRows(settings)
    .filter(([, slug, val]) => isSlugKey(slug) && isSafeCssScalar(val, 2048))
    .map(([category, slug, val]) => `${themePresetVariable(category, slug)}: ${val};`);
  customVariables(settings?.custom, "--wpx--custom", output);
  if (isSafeCssScalar(settings?.layout?.contentSize, 128)) {
    output.push(`--wpx--style--global--content-size: ${settings.layout.contentSize};`);
  }
  if (isSafeCssScalar(settings?.layout?.wideSize, 128)) {
    output.push(`--wpx--style--global--wide-size: ${settings.layout.wideSize};`);
  }
  const varsBlock = output.length > 0 ? `:root {\n${output.join("\n")}\n}\n` : "";

  const fontFaceRules = [];
  const families = Array.isArray(settings?.typography?.fontFamilies) ? settings.typography.fontFamilies : [];
  for (const family of families) {
    if (!isPlainRecord(family) || !Array.isArray(family.fontFace)) continue;
    for (const face of family.fontFace) {
      if (
        !isPlainRecord(face)
        || !isSafeCssScalar(face.fontFamily, 512)
        || !isSafeCssScalar(face.fontWeight, 64)
        || !isSafeCssScalar(face.fontStyle, 64)
        || !Array.isArray(face.src)
      ) {
        continue;
      }
      const validPaths = face.src.filter(isSafeAssetPath);
      if (validPaths.length === 0) continue;
      const safeRelease = isThemeNameKey(releaseId) ? releaseId : "theme";
      const sources = validPaths
        .map(p => `url("/_theme/${encodeURIComponent(safeRelease)}/${encodeURIComponent(sourceDigest)}/${p.split("/").map(encodeURIComponent).join("/")}")`)
        .join(", ");
      const range = typeof face.unicodeRange === "string" && isValidUnicodeRange(face.unicodeRange) ? ` unicode-range: ${face.unicodeRange};` : "";
      fontFaceRules.push(`@font-face { font-family: ${face.fontFamily}; font-weight: ${face.fontWeight}; font-style: ${face.fontStyle}; font-display: swap; src: ${sources};${range} }`);
    }
  }
  return {
    varsBlock,
    fontsBlock: fontFaceRules.length > 0 ? `${fontFaceRules.join("\n")}\n` : "",
  };
}

export function renderThemePresetCss(theme, { sourceDigest = "local" } = {}) {
  const settings = isPlainRecord(theme?.settings, { allowConstructorKey: true }) ? theme.settings : {};
  const styles = isPlainRecord(theme?.styles) ? theme.styles : {};
  const { varsBlock, fontsBlock } = renderVariables(settings, theme?.themeId ?? "theme", sourceDigest);
  const generatedRules = themeStyleRules(styles);
  const body = [generatedRules, typeof theme?.stylesheet === "string" ? theme.stylesheet : ""]
    .filter(part => part.length > 0)
    .join("\n");
  const layerBlock = body.length > 0 ? `@layer wpx-theme {\n${body}\n}\n` : "";
  return [`${THEME_LAYER_ORDER}\n`, varsBlock, fontsBlock, layerBlock].filter(part => part.length > 0).join("\n");
}

// ---------------------------------------------------------------------------
// Inheritance merge helpers
// ---------------------------------------------------------------------------

function mergeBySlug(parent, child) {
  const rows = new Map();
  for (const entry of parent ?? []) rows.set(entry.slug, cleanClone(entry));
  for (const entry of child ?? []) rows.set(entry.slug, cleanClone(entry));
  return [...rows.values()].sort((a, b) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
}

function mergeObjects(parent, child, depth = 0) {
  if (depth > MAX_JSON_DEPTH) throw new Error("theme_structure_too_deep");
  const output = cleanClone(parent);
  for (const key of Object.keys(child)) {
    if (key === "__proto__") continue;
    const value = child[key];
    const prev = Object.hasOwn(output, key) ? output[key] : undefined;
    if (
      Array.isArray(value)
      && Array.isArray(prev)
      && value.every(e => isPlainRecord(e, { allowConstructorKey: true }) && typeof e.slug === "string")
      && prev.every(e => isPlainRecord(e, { allowConstructorKey: true }) && typeof e.slug === "string")
    ) {
      safeDefineProp(output, key, mergeBySlug(prev, value));
    } else if (isPlainRecord(value, { allowConstructorKey: true }) && isPlainRecord(prev, { allowConstructorKey: true })) {
      safeDefineProp(output, key, mergeObjects(prev, value, depth + 1));
    } else {
      safeDefineProp(output, key, cleanClone(value));
    }
  }
  return output;
}

function mergeThemeSettings(parent, child) {
  const left = isPlainRecord(parent, { allowConstructorKey: true }) ? parent : {};
  const right = isPlainRecord(child, { allowConstructorKey: true }) ? child : {};
  return mergeObjects(left, right);
}

function mergeBlockStyles(parent, child) {
  const parentRows = isPlainRecord(parent) ? parent : {};
  const childRows = isPlainRecord(child) ? child : {};
  const output = {};
  for (const blockType of new Set([...Object.keys(parentRows), ...Object.keys(childRows)])) {
    if (FORBIDDEN_ALL_KEYS.has(blockType)) continue;
    const left = Object.hasOwn(parentRows, blockType) ? parentRows[blockType] : undefined;
    const right = Object.hasOwn(childRows, blockType) ? childRows[blockType] : undefined;
    if (!left) {
      if (isPlainRecord(right)) safeDefineProp(output, blockType, cleanClone(right));
    } else if (!right) {
      if (isPlainRecord(left)) safeDefineProp(output, blockType, cleanClone(left));
    } else if (isPlainRecord(left) && isPlainRecord(right)) {
      const { variations: leftVar, ...leftGroups } = left;
      const { variations: rightVar, ...rightGroups } = right;
      const variations = isPlainRecord(leftVar) ? cleanClone(leftVar) : {};
      if (isPlainRecord(rightVar)) {
        for (const name of Object.keys(rightVar)) {
          if (FORBIDDEN_ALL_KEYS.has(name)) continue;
          const groups = rightVar[name];
          const prevVar = Object.hasOwn(variations, name) ? variations[name] : undefined;
          safeDefineProp(
            variations,
            name,
            isPlainRecord(prevVar) && isPlainRecord(groups) ? mergeObjects(prevVar, groups) : cleanClone(groups),
          );
        }
      }
      safeDefineProp(output, blockType, {
        ...(isPlainRecord(leftGroups) && isPlainRecord(rightGroups) ? mergeObjects(leftGroups, rightGroups) : cleanClone(rightGroups)),
        ...(Object.keys(variations).length > 0 ? { variations } : {}),
      });
    }
  }
  return output;
}

function mergeThemeStyles(parent, child) {
  const left = isPlainRecord(parent) ? parent : {};
  const right = isPlainRecord(child) ? child : {};
  const merged = mergeObjects(left, right);
  if (isPlainRecord(left.elements) || isPlainRecord(right.elements)) {
    merged.elements = mergeObjects(
      isPlainRecord(left.elements) ? left.elements : {},
      isPlainRecord(right.elements) ? right.elements : {},
    );
  }
  if (isPlainRecord(left.blocks) || isPlainRecord(right.blocks)) {
    merged.blocks = mergeBlockStyles(left.blocks, right.blocks);
  }
  return merged;
}

function collectStyleValues(value, output = [], depth = 0, seen = new Set()) {
  if (depth > MAX_JSON_DEPTH) return output;
  if (typeof value === "string") {
    output.push(value);
    return output;
  }
  if (value === null || typeof value !== "object" || seen.has(value)) return output;
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      for (const item of value) collectStyleValues(item, output, depth + 1, seen);
    } else if (isPlainRecord(value)) {
      for (const entry of Object.values(value)) collectStyleValues(entry, output, depth + 1, seen);
    }
  } finally {
    seen.delete(value);
  }
  return output;
}

function presetsMap(settings) {
  const map = Object.fromEntries(THEME_PRESET_CATEGORIES.map(c => [c, []]));
  for (const [category, slug, val] of presetRows(settings)) {
    if (isSlugKey(slug) && typeof val === "string") {
      map[category].push([slug, val]);
    }
  }
  return map;
}

function isLocalizedText(value) {
  if (!isPlainRecord(value) || !Object.hasOwn(value, "default")) return false;
  const entries = Object.entries(value);
  return entries.length <= 64 && entries.every(([locale, text]) => LOCALE_TAG_RE.test(locale) && isSafeText(text, 512));
}

// ---------------------------------------------------------------------------
// Linear O(N) CSS security & syntax scanners (comments, strings, escapes, urls, var)
// ---------------------------------------------------------------------------

function isCssNewline(c) {
  return c === "\n" || c === "\r" || c === "\f";
}

/**
 * Strips CSS `/* ... *\/` comments while simultaneously detecting unterminated
 * string newlines (raw `\n` / `\r` / `\f` inside `"..."` / `'...'`) and backslash escapes (`\`).
 */
function preprocessCss(css) {
  let stripped = "";
  let hasUnterminatedStringNewline = false;
  let hasEscape = false;
  let i = 0;
  const n = css.length;

  while (i < n) {
    const ch = css[i];
    if (ch === "\"" || ch === "'") {
      const q = ch;
      stripped += ch;
      i += 1;
      while (i < n) {
        const c = css[i];
        if (c === "\\") {
          hasEscape = true;
          stripped += c;
          if (i + 1 < n) {
            stripped += css[i + 1];
            i += 2;
            continue;
          }
          i += 1;
          continue;
        }
        if (isCssNewline(c)) {
          hasUnterminatedStringNewline = true;
          stripped += c;
          i += 1;
          break;
        }
        stripped += c;
        i += 1;
        if (c === q) break;
      }
      continue;
    }
    if (ch === "/" && css[i + 1] === "*") {
      stripped += "  ";
      i += 2;
      while (i < n && !(css[i] === "*" && css[i + 1] === "/")) {
        stripped += css[i] === "\n" ? "\n" : " ";
        i += 1;
      }
      if (i + 1 < n) {
        stripped += "  ";
        i += 2;
      }
      continue;
    }
    if (ch === "\\") {
      hasEscape = true;
    }
    stripped += ch;
    i += 1;
  }

  return { stripped, hasUnterminatedStringNewline, hasEscape };
}

function hasBalancedCssBraces(commentStripped) {
  let depth = 0;
  for (let i = 0; i < commentStripped.length; i += 1) {
    const ch = commentStripped[i];
    if (ch === "\"" || ch === "'") {
      const q = ch;
      i += 1;
      while (i < commentStripped.length) {
        if (commentStripped[i] === "\\" && i + 1 < commentStripped.length) {
          i += 2;
          continue;
        }
        if (isCssNewline(commentStripped[i])) break;
        if (commentStripped[i] === q) break;
        i += 1;
      }
      continue;
    }
    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth < 0) return false;
    }
  }
  return depth === 0;
}

function scanCssDeclarations(commentStripped) {
  const decls = [];
  const customVars = new Set();
  let start = 0;
  let parenDepth = 0;
  let quote = null;

  const flush = end => {
    const raw = commentStripped.slice(start, end);
    const colon = raw.indexOf(":");
    if (colon !== -1) {
      const prop = raw.slice(0, colon).trim();
      const val = raw.slice(colon + 1).trim();
      if (prop.startsWith("--") && /^--[A-Za-z0-9_-]+$/.test(prop)) {
        customVars.add(prop);
        decls.push({ prop, val });
      } else if (/^[A-Za-z-]+$/.test(prop)) {
        decls.push({ prop, val });
      }
    }
    start = end + 1;
  };

  for (let i = 0; i < commentStripped.length; i += 1) {
    const ch = commentStripped[i];
    if (quote) {
      if (ch === "\\" && i + 1 < commentStripped.length) {
        i += 1;
        continue;
      }
      if (ch === quote || isCssNewline(ch)) quote = null;
      continue;
    }
    if (ch === "\"" || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === "(") parenDepth += 1;
    else if (ch === ")" && parenDepth > 0) parenDepth -= 1;
    else if (parenDepth === 0 && (ch === ";" || ch === "{" || ch === "}")) {
      flush(i);
    }
  }
  flush(commentStripped.length);
  return { decls, customVars };
}

function readBalancedParenArgs(text, openParenIdx) {
  let depth = 1;
  let p = openParenIdx + 1;
  while (p < text.length && depth > 0) {
    const ch = text[p];
    if (ch === "\"" || ch === "'") {
      p += 1;
      while (p < text.length) {
        if (text[p] === "\\" && p + 1 < text.length) {
          p += 2;
          continue;
        }
        if (text[p] === ch || isCssNewline(text[p])) break;
        p += 1;
      }
      p += 1;
      continue;
    }
    if (ch === "(") depth += 1;
    else if (ch === ")") depth -= 1;
    p += 1;
  }
  return { inside: text.slice(openParenIdx + 1, depth === 0 ? p - 1 : p), end: p };
}

function extractCssStringLiterals(str) {
  const out = [];
  for (let i = 0; i < str.length; i += 1) {
    if (str[i] === "\"" || str[i] === "'") {
      const q = str[i];
      i += 1;
      const start = i;
      while (i < str.length && str[i] !== q && !isCssNewline(str[i])) {
        if (str[i] === "\\" && i + 1 < str.length) i += 2;
        else i += 1;
      }
      out.push(str.slice(start, i).trim());
    }
  }
  return out;
}

/**
 * Quote-aware CSS function scanner: skips string literals cleanly so `"url("`
 * inside a CSS `content` string never desyncs scanning, and extracts quoted or
 * unquoted URLs from `url(...)` (even with trailing modifiers like `crossorigin()`),
 * `image-set(...)`, `-webkit-image-set(...)`, plus fallback-less `var(--x)`.
 */
function scanCssFunctionCalls(commentStripped) {
  const urls = [];
  const requiredVars = [];
  const lower = commentStripped.toLowerCase();
  const n = lower.length;

  let i = 0;
  while (i < n) {
    const ch = commentStripped[i];
    if (ch === "\"" || ch === "'") {
      const q = ch;
      i += 1;
      while (i < n) {
        if (commentStripped[i] === "\\" && i + 1 < n) {
          i += 2;
          continue;
        }
        if (commentStripped[i] === q || isCssNewline(commentStripped[i])) {
          i += 1;
          break;
        }
        i += 1;
      }
      continue;
    }

    const atIdentBoundary = i === 0 || !/[A-Za-z0-9_-]/.test(lower[i - 1]);
    if (atIdentBoundary) {
      let matchedFn = null;
      if (lower.startsWith("url(", i)) matchedFn = "url(";
      else if (lower.startsWith("image-set(", i)) matchedFn = "image-set(";
      else if (lower.startsWith("-webkit-image-set(", i)) matchedFn = "-webkit-image-set(";
      else if (lower.startsWith("var(", i)) matchedFn = "var(";

      if (matchedFn) {
        const openIdx = i + matchedFn.length - 1;
        const { inside } = readBalancedParenArgs(commentStripped, openIdx);
        if (matchedFn === "url(") {
          const trimmed = inside.trim();
          if (trimmed.startsWith("\"") || trimmed.startsWith("'")) {
            for (const s of extractCssStringLiterals(trimmed)) urls.push(s);
          } else {
            urls.push(trimmed);
          }
        } else if (matchedFn === "image-set(" || matchedFn === "-webkit-image-set(") {
          for (const s of extractCssStringLiterals(inside)) urls.push(s);
        } else if (matchedFn === "var(") {
          const trimmed = inside.trim();
          const commaIdx = trimmed.indexOf(",");
          const rawName = (commaIdx === -1 ? trimmed : trimmed.slice(0, commaIdx)).trim();
          if (/^--[A-Za-z0-9_-]+$/.test(rawName) && commaIdx === -1) {
            requiredVars.push(rawName);
          }
        }
        // Advance past `matchedFn` so nested `url(...)`/`var(...)` inside args are also visited cleanly.
        i += matchedFn.length;
        continue;
      }
    }
    i += 1;
  }

  return { urls, requiredVars };
}

function scanCssUrls(commentStripped) {
  return scanCssFunctionCalls(commentStripped).urls;
}

function isDisallowedCssUrl(rawUrl) {
  const normalized = rawUrl.replace(/[\s\u0000-\u001f]+/g, "").toLowerCase();
  return (
    normalized.startsWith("http:")
    || normalized.startsWith("https:")
    || normalized.startsWith("//")
    || normalized.startsWith("data:")
    || normalized.startsWith("javascript:")
    || normalized.startsWith("vbscript:")
  );
}

function scanRequiredCustomVarRefs(commentStripped) {
  return scanCssFunctionCalls(commentStripped).requiredVars;
}

function hasCssInjectionInScalar(text, max = 2048) {
  if (!isSafeCssScalar(text, max)) return true;
  const prep = preprocessCss(text);
  if (prep.hasEscape || prep.hasUnterminatedStringNewline) return true;
  if (/@import\b/i.test(prep.stripped) || /@charset\b/i.test(prep.stripped) || /<\/style/i.test(text)) return true;
  if (/!\s*important\b/i.test(prep.stripped)) return true;
  return scanCssUrls(prep.stripped).some(isDisallowedCssUrl);
}

function validateCustomCssLeaves(value, depth = 0) {
  if (depth > MAX_JSON_DEPTH) return false;
  if (value === null || typeof value === "boolean") return true;
  if (typeof value === "number") return Number.isFinite(value);
  if (typeof value === "string") return value === "" || !hasCssInjectionInScalar(value, 8192);
  if (Array.isArray(value)) return value.every(item => validateCustomCssLeaves(item, depth + 1));
  if (isPlainRecord(value, { allowConstructorKey: true })) {
    return Object.entries(value).every(([, v]) => validateCustomCssLeaves(v, depth + 1));
  }
  return false;
}

// ---------------------------------------------------------------------------
// Core-parity Theme structure validators
// ---------------------------------------------------------------------------

function validatePresetArray(arr, requiredKeys, optionalKeys, rowCheck) {
  if (!isStrictArray(arr) || arr.length > 128) return false;
  const seenSlugs = new Set();
  for (const row of arr) {
    if (!isPlainRecord(row)) return false;
    const presentOpt = optionalKeys.filter(k => Object.hasOwn(row, k));
    if (!closedRecord(row, requiredKeys, presentOpt)) return false;
    if (!isSlugKey(row.slug) || seenSlugs.has(row.slug) || !isLocalizedText(row.name)) return false;
    if (!rowCheck(row)) return false;
    seenSlugs.add(row.slug);
  }
  return true;
}

/** A comma-separated list of CSS Fonts 4 `<urange>` values: U+26, U+0-7F, U+4?? . */
function isValidUnicodeRange(value) {
  return typeof value === "string" && value.length <= 2048 && value.split(",").every(part => {
    const match = /^U\+(?:([0-9A-F]{1,6})(?:-([0-9A-F]{1,6}))?|(?=.{1,6}$)([0-9A-F]{0,5})(\?{1,6}))$/i.exec(part.trim());
    if (!match) return false;
    const [, first, last, prefix = "", wildcard = ""] = match;
    const start = Number.parseInt(first ?? prefix + "0".repeat(wildcard.length), 16);
    const end = Number.parseInt(first === undefined ? prefix + "F".repeat(wildcard.length) : last ?? first, 16);
    return start <= end && end <= 0x10FFFF;
  });
}

function validateFontFaces(value) {
  if (!isStrictArray(value) || value.length > 32) return false;
  for (const face of value) {
    if (!isPlainRecord(face)) return false;
    if (!closedRecord(face, ["fontFamily", "fontWeight", "fontStyle", "src"], ["unicodeRange"])) return false;
    if (
      hasCssInjectionInScalar(face.fontFamily, 512)
      || hasCssInjectionInScalar(face.fontWeight, 64)
      || hasCssInjectionInScalar(face.fontStyle, 64)
      || (face.unicodeRange !== undefined && !isValidUnicodeRange(face.unicodeRange))
      || !isStrictArray(face.src)
      || face.src.length === 0
      || face.src.length > 16
    ) {
      return false;
    }
    const seen = new Set();
    for (const p of face.src) {
      if (!isSafeAssetPath(p) || seen.has(p)) return false;
      seen.add(p);
    }
  }
  return true;
}

function optionalBool(obj, key) {
  return !Object.hasOwn(obj, key) || typeof obj[key] === "boolean";
}

function validateDesignSettings(value, depth = 0) {
  if (depth > MAX_JSON_DEPTH || !isPlainRecord(value)) return false;
  const allowedDesign = ["color", "typography", "spacing", "layout", "border", "shadow", "custom"];
  if (!closedRecord(value, [], allowedDesign)) return false;

  if (Object.hasOwn(value, "color")) {
    const c = value.color;
    const bools = ["custom", "customGradient", "background", "text", "link", "heading", "button"];
    if (!closedRecord(c, [], ["palette", "gradients", ...bools])) return false;
    if (Object.hasOwn(c, "palette") && !validatePresetArray(c.palette, ["slug", "name", "color"], [], r => !hasCssInjectionInScalar(r.color, 512))) return false;
    if (Object.hasOwn(c, "gradients") && !validatePresetArray(c.gradients, ["slug", "name", "gradient"], [], r => !hasCssInjectionInScalar(r.gradient, 2048))) return false;
    if (!bools.every(k => optionalBool(c, k))) return false;
  }

  if (Object.hasOwn(value, "typography")) {
    const t = value.typography;
    const bools = ["fluid", "customFontSize", "lineHeight", "letterSpacing", "fontWeight", "fontStyle", "textTransform"];
    if (!closedRecord(t, [], ["fontFamilies", "fontSizes", ...bools])) return false;
    if (Object.hasOwn(t, "fontFamilies") && !validatePresetArray(
      t.fontFamilies,
      ["slug", "name", "fontFamily"],
      ["fontFace"],
      r => !hasCssInjectionInScalar(r.fontFamily, 512) && (!Object.hasOwn(r, "fontFace") || validateFontFaces(r.fontFace)),
    )) {
      return false;
    }
    if (Object.hasOwn(t, "fontSizes") && !validatePresetArray(
      t.fontSizes,
      ["slug", "name", "size"],
      ["fluid"],
      r => {
        if (hasCssInjectionInScalar(r.size, 128)) return false;
        if (!Object.hasOwn(r, "fluid") || r.fluid === false) return true;
        return closedRecord(r.fluid, ["min", "max"]) && !hasCssInjectionInScalar(r.fluid.min, 128) && !hasCssInjectionInScalar(r.fluid.max, 128);
      },
    )) {
      return false;
    }
    if (!bools.every(k => optionalBool(t, k))) return false;
  }

  if (Object.hasOwn(value, "spacing")) {
    const s = value.spacing;
    const bools = ["padding", "margin", "blockGap"];
    if (!closedRecord(s, [], ["spacingSizes", "units", ...bools])) return false;
    if (Object.hasOwn(s, "spacingSizes") && !validatePresetArray(s.spacingSizes, ["slug", "name", "size"], [], r => !hasCssInjectionInScalar(r.size, 128))) return false;
    if (Object.hasOwn(s, "units")) {
      if (!isStrictArray(s.units) || s.units.length > 32 || !s.units.every(u => isSafeText(u, 32)) || new Set(s.units).size !== s.units.length) {
        return false;
      }
    }
    if (!bools.every(k => optionalBool(s, k))) return false;
  }

  if (Object.hasOwn(value, "layout")) {
    const l = value.layout;
    if (!closedRecord(l, [], ["contentSize", "wideSize"])) return false;
    if (Object.hasOwn(l, "contentSize") && hasCssInjectionInScalar(l.contentSize, 128)) return false;
    if (Object.hasOwn(l, "wideSize") && hasCssInjectionInScalar(l.wideSize, 128)) return false;
  }

  if (Object.hasOwn(value, "border")) {
    const b = value.border;
    const bools = ["color", "radius", "style", "width"];
    if (!closedRecord(b, [], bools) || !bools.every(k => optionalBool(b, k))) return false;
  }

  if (Object.hasOwn(value, "shadow")) {
    const sh = value.shadow;
    if (!closedRecord(sh, [], ["presets"])) return false;
    if (Object.hasOwn(sh, "presets") && !validatePresetArray(sh.presets, ["slug", "name", "shadow"], [], r => !hasCssInjectionInScalar(r.shadow, 2048))) return false;
  }

  if (Object.hasOwn(value, "custom")) {
    if (
      !boundedJsonObject(value.custom, { depth: 16, nodes: 8192, bytes: 262_144 }, { allowConstructorKey: true })
      || !validateCustomCssLeaves(value.custom)
    ) {
      return false;
    }
  }

  return true;
}

function validateThemeSettings(value) {
  if (!isPlainRecord(value)) return false;
  if (!boundedJsonObject(value, { depth: 18, nodes: 16384, bytes: 524_288 }, { allowConstructorKey: true })) return false;
  const designPart = {};
  for (const key of Object.keys(value)) {
    if (key !== "blocks") safeDefineProp(designPart, key, value[key]);
  }
  if (!validateDesignSettings(designPart)) return false;
  if (Object.hasOwn(value, "blocks")) {
    if (!isPlainRecord(value.blocks)) return false;
    for (const [blockType, blockSettings] of Object.entries(value.blocks)) {
      if (!THEME_BLOCK_TYPES_SET.has(blockType) || !validateDesignSettings(blockSettings, 1)) return false;
    }
  }
  return true;
}

function validateStyleGroups(value, allowElementStates = false) {
  if (!isPlainRecord(value)) return false;
  const allowed = allowElementStates ? [...STYLE_GROUP_KEYS, ...ELEMENT_PSEUDO_KEYS] : STYLE_GROUP_KEYS;
  if (!closedRecord(value, [], allowed)) return false;
  for (const groupName of STYLE_GROUP_KEYS) {
    if (!Object.hasOwn(value, groupName)) continue;
    const group = value[groupName];
    if (!isPlainRecord(group)) return false;
    const validProps = STYLE_PROPS_BY_GROUP[groupName];
    for (const [propName, propVal] of Object.entries(group)) {
      if (!validProps.has(propName) || hasCssInjectionInScalar(propVal)) return false;
    }
  }
  if (allowElementStates) {
    for (const state of ELEMENT_PSEUDO_KEYS) {
      if (Object.hasOwn(value, state) && !validateStyleGroups(value[state], false)) return false;
    }
  }
  return true;
}

function validateThemeStyles(value) {
  if (!boundedJsonObject(value, { depth: 14, nodes: 8192, bytes: 262_144 })) return false;
  if (!closedRecord(value, [], ["root", "elements", "blocks"])) return false;
  if (Object.hasOwn(value, "root") && !validateStyleGroups(value.root, false)) return false;
  if (Object.hasOwn(value, "elements")) {
    if (!isPlainRecord(value.elements)) return false;
    for (const [name, entry] of Object.entries(value.elements)) {
      if (!THEME_ELEMENT_NAMES_SET.has(name) || !validateStyleGroups(entry, true)) return false;
    }
  }
  if (Object.hasOwn(value, "blocks")) {
    if (!isPlainRecord(value.blocks)) return false;
    for (const [blockType, entry] of Object.entries(value.blocks)) {
      if (!THEME_BLOCK_TYPES_SET.has(blockType) || !closedRecord(entry, [], [...STYLE_GROUP_KEYS, "variations"])) {
        return false;
      }
      const groupOnly = {};
      for (const g of STYLE_GROUP_KEYS) {
        if (Object.hasOwn(entry, g)) safeDefineProp(groupOnly, g, entry[g]);
      }
      if (!validateStyleGroups(groupOnly, false)) return false;
      if (Object.hasOwn(entry, "variations")) {
        if (!isPlainRecord(entry.variations)) return false;
        for (const [varName, groups] of Object.entries(entry.variations)) {
          if (!isSlugKey(varName) || !validateStyleGroups(groups, false)) return false;
        }
      }
    }
  }
  return true;
}

function collectAssetRefs(settings, metadata) {
  const refs = new Set();
  const walkDesign = design => {
    if (!isPlainRecord(design) || !Array.isArray(design.typography?.fontFamilies)) return;
    for (const family of design.typography.fontFamilies) {
      if (!isPlainRecord(family) || !Array.isArray(family.fontFace)) continue;
      for (const face of family.fontFace) {
        if (!isPlainRecord(face) || !Array.isArray(face.src)) continue;
        for (const src of face.src) {
          if (typeof src === "string") refs.add(src);
        }
      }
    }
  };
  walkDesign(settings);
  if (isPlainRecord(settings?.blocks)) {
    for (const b of Object.values(settings.blocks)) walkDesign(b);
  }
  if (isPlainRecord(metadata) && typeof metadata.screenshot === "string") {
    refs.add(metadata.screenshot);
  }
  return refs;
}

/**
 * Validates a Theme API v2 `ThemeDefinition` (and optional source directory)
 * against all ADR-0047 & ADR-0059 D1 public contract obligations.
 */
export function validateThemeDefinition(theme, { themeDir, _precheckedDigest } = {}) {
  const errors = [];
  const addError = (code, message) => {
    errors.push({ code, message });
  };

  if (
    !closedRecord(theme, [
      "themeId", "version", "themeApiVersion", "compatibility", "parent",
      "profiles", "metadata", "settings", "styles", "styleVariations", "declaredTemplates",
      "templateParts", "menuLocations", "patterns", "patternCategories", "blockStyles", "assets",
      "templates", "components", "stylesheet",
    ])
  ) {
    return { ok: false, errors: [{ code: "theme_definition_invalid", message: "Theme definition must be a closed plain object with exact Theme API v2 keys" }] };
  }

  const isRootTheme = theme.parent === null;

  // 1. Identity, compatibility & closed top-level metadata
  if (!isThemeNameKey(theme.themeId, 96)) {
    addError("theme_id_invalid", "themeId must be a non-empty identifier (lowercase alphanumeric, dots, hyphens)");
  }
  if (typeof theme.version !== "string" || theme.version.length > 64 || !SEMVER_RE.test(theme.version)) {
    addError("theme_version_invalid", "version must match M.m.p");
  }
  if (theme.themeApiVersion !== THEME_API_VERSION) {
    addError("theme_api_version_invalid", `themeApiVersion must equal "${THEME_API_VERSION}"`);
  }
  if (
    !isStrictArray(theme.profiles)
    || theme.profiles.length !== 1
    || theme.profiles[0] !== STATIC_DOCUMENT_PROFILE
  ) {
    addError("theme_profiles_invalid", `profiles must equal ["${STATIC_DOCUMENT_PROFILE}"]`);
  }
  if (
    !closedRecord(theme.compatibility, [
      "platformContractVersion",
      "publicProjectionSchema",
      "bodyFormat",
      "publicSiteBuildContract",
    ])
    || theme.compatibility.platformContractVersion !== THEME_COMPATIBILITY.platformContractVersion
    || theme.compatibility.publicProjectionSchema !== THEME_COMPATIBILITY.publicProjectionSchema
    || theme.compatibility.bodyFormat !== THEME_COMPATIBILITY.bodyFormat
    || theme.compatibility.publicSiteBuildContract !== THEME_COMPATIBILITY.publicSiteBuildContract
  ) {
    addError("theme_compatibility_invalid", "compatibility does not match PCV 1.0.0 Theme API v2 constants");
  }
  if (theme.parent !== null) {
    const p = theme.parent;
    const validParent =
      closedRecord(p, ["themeId", "version", "releaseDigest"])
      && isThemeNameKey(p.themeId, 96)
      && p.themeId !== theme.themeId
      && typeof p.version === "string"
      && p.version.length <= 64
      && SEMVER_RE.test(p.version)
      && closedRecord(p.releaseDigest, ["profile", "algorithm", "digest"])
      && p.releaseDigest.profile === THEME_RELEASE_DIGEST_PROFILE
      && p.releaseDigest.algorithm === "sha-256"
      && typeof p.releaseDigest.digest === "string"
      && DIGEST43_RE.test(p.releaseDigest.digest);
    if (!validParent) {
      addError("theme_parent_invalid", "parent must be null or a valid distinct ThemeReleaseReference");
    }
  }

  // Metadata
  if (
    !boundedJsonObject(theme.metadata, { depth: 8, nodes: 1024, bytes: 65_536 })
    || !closedRecord(theme.metadata, ["name", "description", "author", "tags"], ["authorUri", "screenshot"])
    || !isLocalizedText(theme.metadata.name)
    || !isLocalizedText(theme.metadata.description)
    || !isSafeText(theme.metadata.author, 200)
    || (Object.hasOwn(theme.metadata, "authorUri") && !isSafeText(theme.metadata.authorUri, 2048))
    || !isStrictArray(theme.metadata.tags)
    || theme.metadata.tags.length > 64
    || !theme.metadata.tags.every(tag => isSlugKey(tag))
    || new Set(theme.metadata.tags).size !== theme.metadata.tags.length
    || (Object.hasOwn(theme.metadata, "screenshot") && !isSafeAssetPath(theme.metadata.screenshot))
  ) {
    addError("theme_metadata_invalid", "metadata must satisfy closed LocalizedText/author/tags contract");
  }

  // 2. Templates & components (strict own descriptors, disallow getters/Symbols; root requires `index`)
  const templatesValid = isPlainRecord(theme.templates);
  const componentsValid = isPlainRecord(theme.components);
  const templates = templatesValid ? theme.templates : {};
  const components = componentsValid ? theme.components : {};
  if (!templatesValid || !componentsValid) {
    addError("theme_definition_invalid", "templates and components must be plain enumerable data objects");
  }
  const templateKeys = Object.keys(templates);
  if (templateKeys.length === 0 || templateKeys.length > 512) {
    addError("theme_required_template_missing", "templates must contain between 1 and 512 entries");
  }
  if (isRootTheme && !Object.hasOwn(templates, "index")) {
    addError("theme_required_template_missing", "templates.index is required for non-child themes");
  }
  const referencedComponents = new Set();
  for (const [templateKey, componentId] of Object.entries(templates)) {
    if (!isLogicalTemplateKey(templateKey)) {
      addError("theme_template_key_invalid", `template key "${templateKey}" is not a valid logical template key`);
    }
    if (
      typeof componentId !== "string"
      || !isThemeNameKey(componentId)
      || !Object.hasOwn(components, componentId)
      || typeof components[componentId] !== "function"
    ) {
      addError("theme_template_component_missing", `template "${templateKey}" references missing/non-function component "${String(componentId)}"`);
    } else {
      referencedComponents.add(componentId);
    }
  }
  if (Object.keys(components).length > 512) {
    addError("theme_definition_invalid", "components exceeds limit of 512");
  }
  for (const [compId, fn] of Object.entries(components)) {
    if (!isThemeNameKey(compId) || typeof fn !== "function" || !referencedComponents.has(compId)) {
      addError("theme_component_unused", `component "${compId}" must be a referenced function`);
    }
  }

  if (!isStrictArray(theme.declaredTemplates) || theme.declaredTemplates.length > 128) {
    addError("theme_declared_template_invalid", "declaredTemplates must be an array of at most 128 items");
  } else {
    const seenKeys = new Set();
    for (const entry of theme.declaredTemplates) {
      if (
        !closedRecord(entry, ["key", "title", "postTypes"], ["description"])
        || !isDeclaredTemplateKey(entry.key)
        || seenKeys.has(entry.key)
        || !isLocalizedText(entry.title)
        || (Object.hasOwn(entry, "description") && !isLocalizedText(entry.description))
        || !isStrictArray(entry.postTypes)
        || entry.postTypes.length === 0
        || entry.postTypes.length > 32
        || new Set(entry.postTypes).size !== entry.postTypes.length
      ) {
        addError("theme_declared_template_invalid", `invalid declared template entry: ${String(entry?.key)}`);
        continue;
      }
      seenKeys.add(entry.key);
      for (const pt of entry.postTypes) {
        if (!isThemeNameKey(pt) || !REGISTERED_POST_TYPES_SET.has(pt)) {
          addError("theme_post_type_unregistered", `declared template "${entry.key}" names unregistered PostType "${String(pt)}"`);
        }
      }
      if (!Object.hasOwn(templates, entry.key)) {
        addError("theme_declared_template_unmapped", `declared template "${entry.key}" has no entry in templates map`);
      }
    }
  }

  // Template parts, menu locations, patterns, pattern categories, assets
  if (!isStrictArray(theme.templateParts) || theme.templateParts.length > 256) {
    addError("theme_template_part_invalid", "templateParts must be an array");
  } else {
    const seenParts = new Set();
    for (const part of theme.templateParts) {
      if (
        !closedRecord(part, ["key", "title", "area"])
        || !isSlugKey(part.key)
        || seenParts.has(part.key)
        || !isLocalizedText(part.title)
        || !TEMPLATE_PART_AREAS.has(part.area)
      ) {
        addError("theme_template_part_invalid", `invalid templatePart entry: ${String(part?.key)}`);
        continue;
      }
      seenParts.add(part.key);
      if (isRootTheme) {
        const expectedKey = part.area === "uncategorized" ? `part-${part.key}` : part.key;
        if (!Object.hasOwn(templates, expectedKey)) {
          addError("theme_template_part_unmapped", `templatePart "${part.key}" expects template key "${expectedKey}"`);
        }
      }
    }
  }

  if (!isStrictArray(theme.menuLocations) || theme.menuLocations.length > 64) {
    addError("theme_menu_location_invalid", "menuLocations must be an array");
  } else {
    const seenLocs = new Set();
    for (const loc of theme.menuLocations) {
      if (!closedRecord(loc, ["key", "title"]) || !isSlugKey(loc.key) || seenLocs.has(loc.key) || !isLocalizedText(loc.title)) {
        addError("theme_menu_location_invalid", `invalid menuLocation entry: ${String(loc?.key)}`);
        continue;
      }
      seenLocs.add(loc.key);
    }
  }

  const declaredCategories = new Set();
  if (!isStrictArray(theme.patternCategories) || theme.patternCategories.length > 64) {
    addError("theme_pattern_category_invalid", "patternCategories must be an array");
  } else {
    for (const cat of theme.patternCategories) {
      if (!closedRecord(cat, ["slug", "title"]) || !isSlugKey(cat.slug) || declaredCategories.has(cat.slug) || !isLocalizedText(cat.title)) {
        addError("theme_pattern_category_invalid", `invalid patternCategory: ${String(cat?.slug)}`);
        continue;
      }
      declaredCategories.add(cat.slug);
    }
  }

  if (!isStrictArray(theme.patterns) || theme.patterns.length > 256) {
    addError("theme_pattern_invalid", "patterns must be an array");
  } else {
    const seenPatterns = new Set();
    for (const pat of theme.patterns) {
      if (
        !closedRecord(pat, ["key", "title", "categories", "inserter", "content"], ["description", "postTypes", "blockTypes"])
        || !isSlugKey(pat.key)
        || seenPatterns.has(pat.key)
        || !isLocalizedText(pat.title)
        || (Object.hasOwn(pat, "description") && !isLocalizedText(pat.description))
        || typeof pat.inserter !== "boolean"
        || !isStrictArray(pat.categories)
        || pat.categories.length > 64
        || new Set(pat.categories).size !== pat.categories.length
        || !pat.categories.every(c => isSlugKey(c) && (!isRootTheme || declaredCategories.has(c)))
        || (Object.hasOwn(pat, "postTypes") && (
          !isStrictArray(pat.postTypes) || pat.postTypes.length > 32
          || new Set(pat.postTypes).size !== pat.postTypes.length
          || !pat.postTypes.every(pt => typeof pt === "string" && REGISTERED_POST_TYPES_SET.has(pt))
        ))
        || (Object.hasOwn(pat, "blockTypes") && (
          !isStrictArray(pat.blockTypes) || pat.blockTypes.length > THEME_BLOCK_TYPES.length
          || new Set(pat.blockTypes).size !== pat.blockTypes.length
          || !pat.blockTypes.every(bt => typeof bt === "string" && THEME_BLOCK_TYPES_SET.has(bt))
        ))
        || !isStrictArray(pat.content)
        || pat.content.length > 256
        || !pat.content.every(b => validateContentBlock(b).ok)
      ) {
        addError("theme_pattern_invalid", `invalid pattern entry: ${String(pat?.key)}`);
        continue;
      }
      seenPatterns.add(pat.key);
    }
  }

  // 3. Settings, styles, styleVariations & asset completeness
  if (!validateThemeSettings(theme.settings)) {
    addError("theme_settings_invalid", "settings must satisfy closed ThemeSettings schema");
  }
  if (!validateThemeStyles(theme.styles)) {
    addError("theme_styles_invalid", "styles must satisfy closed ThemeStyles schema");
  }

  if (!isStrictArray(theme.styleVariations) || theme.styleVariations.length > 64) {
    addError("theme_style_variation_invalid", "styleVariations must be an array");
  } else {
    const seenSlugs = new Set();
    for (const variation of theme.styleVariations) {
      if (
        !closedRecord(variation, ["slug", "title"], ["settings", "styles"])
        || !isSlugKey(variation.slug)
        || seenSlugs.has(variation.slug)
        || !isLocalizedText(variation.title)
        || (Object.hasOwn(variation, "settings") && !validateThemeSettings(variation.settings))
        || (Object.hasOwn(variation, "styles") && !validateThemeStyles(variation.styles))
      ) {
        addError("theme_style_variation_invalid", `invalid styleVariation: ${String(variation?.slug)}`);
        continue;
      }
      seenSlugs.add(variation.slug);
    }
  }

  if (!isPlainRecord(theme.assets)) {
    addError("theme_assets_invalid", "assets must be a plain record");
  } else {
    const entries = Object.entries(theme.assets);
    let totalBytes = 0;
    let assetsValid = entries.length <= 512;
    for (const [assetName, bytes] of entries) {
      if (!isSafeAssetPath(assetName) || !(bytes instanceof Uint8Array) || bytes.byteLength > 4_194_304) {
        assetsValid = false;
        break;
      }
      totalBytes += bytes.byteLength;
    }
    if (!assetsValid || totalBytes > 16_777_216) {
      addError("theme_assets_invalid", "assets exceed limits or contain invalid paths/bytes");
    } else if (isRootTheme) {
      const refs = new Set(collectAssetRefs(theme.settings, theme.metadata));
      if (Array.isArray(theme.styleVariations)) {
        for (const v of theme.styleVariations) {
          if (isPlainRecord(v) && isPlainRecord(v.settings)) {
            for (const r of collectAssetRefs(v.settings)) refs.add(r);
          }
        }
      }
      for (const ref of refs) {
        if (!Object.hasOwn(theme.assets, ref)) {
          addError("theme_assets_missing", `referenced asset "${ref}" is missing from theme.assets`);
        }
      }
    }
  }

  if (typeof theme.stylesheet !== "string" || !theme.stylesheet.isWellFormed() || Buffer.byteLength(theme.stylesheet, "utf8") > 1024 * 1024) {
    addError("theme_stylesheet_invalid", "stylesheet must be a well-formed UTF-8 string <= 1 MiB");
  }

  // Render CSS & enforce preset, cascade & CSP checks across BOTH stylesheet & full rendered CSS
  const stylesheet = typeof theme.stylesheet === "string" ? theme.stylesheet : "";
  const baseDeclared = presetsMap(theme.settings);
  const css = renderThemePresetCss(theme);

  if (isRootTheme) {
    for (const category of ["color", "font-family", "font-size", "spacing"]) {
      for (const [slug] of baseDeclared[category]) {
        if (!css.includes(`var(--wpx--preset--${category}--${slug})`)) {
          addError("theme_preset_unused", `${category} preset "${slug}" is declared in settings but never referenced in CSS`);
        }
      }
    }
  }

  const checkPresetReferences = (settings, styles, scope, allowUndeclaredParent) => {
    const declared = presetsMap(settings);
    for (const val of collectStyleValues(styles)) {
      if (!val.startsWith("var:preset|")) continue;
      const ref = parseThemePresetReference(val);
      if (!ref) {
        addError("theme_preset_reference_malformed", `${scope}: malformed preset reference "${val}"`);
        continue;
      }
      if (!allowUndeclaredParent && !declared[ref.category].some(([slug]) => slug === ref.slug)) {
        addError("theme_preset_reference_undeclared", `${scope}: preset reference "${val}" is not declared`);
      }
    }
  };
  checkPresetReferences(theme.settings, theme.styles, "base", !isRootTheme);
  if (Array.isArray(theme.styleVariations)) {
    for (const variation of theme.styleVariations) {
      if (!isPlainRecord(variation) || !isSlugKey(variation.slug)) continue;
      if (Object.hasOwn(variation, "settings") && !isPlainRecord(variation.settings, { allowConstructorKey: true })) continue;
      if (Object.hasOwn(variation, "styles") && !isPlainRecord(variation.styles)) continue;
      try {
        checkPresetReferences(
          mergeThemeSettings(theme.settings, variation.settings),
          mergeThemeStyles(theme.styles, variation.styles),
          `variation:${variation.slug}`,
          !isRootTheme,
        );
      } catch {
        addError("theme_style_variation_invalid", `variation "${variation.slug}" has malformed or cyclic structure`);
      }
    }
  }

  const sheetPrep = preprocessCss(stylesheet);
  const fullPrep = preprocessCss(css);

  if (sheetPrep.hasEscape || fullPrep.hasEscape) {
    addError("theme_css_escape_forbidden", "CSS backslash escape sequences are forbidden");
  }
  if (sheetPrep.hasUnterminatedStringNewline || fullPrep.hasUnterminatedStringNewline) {
    addError("theme_css_unterminated_string", "unescaped newline inside CSS quoted string is forbidden");
  }
  if ((stylesheet.length > 0 && !hasBalancedCssBraces(sheetPrep.stripped)) || !hasBalancedCssBraces(fullPrep.stripped)) {
    addError("theme_css_unbalanced_braces", "CSS contains unbalanced { or } braces that could escape @layer wpx-theme");
  }

  const sheetScan = scanCssDeclarations(sheetPrep.stripped);
  const literalLookup = new Map(
    ["color", "gradient", "font-family", "shadow"].flatMap(category =>
      baseDeclared[category].map(([slug, val]) => [val.toLowerCase(), `${category}/${slug}`]),
    ),
  );
  for (const { prop, val } of sheetScan.decls) {
    if (prop.startsWith("--")) {
      const matchPreset = literalLookup.get(val.toLowerCase());
      if (matchPreset !== undefined) {
        addError("theme_token_literal_copy", `${prop} copies literal of preset "${matchPreset}"; alias its CSS preset variable instead`);
      }
    }
  }

  // 4. Block styles & full CSS cascade / CSP obligations
  const declaredBlockStyleNames = new Set();
  const seenBlockStylePairs = new Set();
  if (!isStrictArray(theme.blockStyles) || theme.blockStyles.length > 256) {
    addError("theme_block_style_type_invalid", "blockStyles must be an array of at most 256 items");
  } else {
    for (const style of theme.blockStyles) {
      if (!closedRecord(style, ["blockType", "name", "title"]) || !THEME_BLOCK_TYPES_SET.has(style.blockType)) {
        addError("theme_block_style_type_invalid", `blockStyle "${String(style?.name)}" uses unknown blockType "${String(style?.blockType)}"`);
        continue;
      }
      if (!isSlugKey(style.name) || !isLocalizedText(style.title)) {
        addError("theme_block_style_type_invalid", `blockStyle "${String(style.name)}" has invalid name or localized title`);
        continue;
      }
      const pair = `${style.blockType}:${style.name}`;
      if (seenBlockStylePairs.has(pair)) {
        addError("theme_block_style_duplicate", `duplicate blockStyle "${pair}"`);
        continue;
      }
      seenBlockStylePairs.add(pair);
      declaredBlockStyleNames.add(style.name);
    }
  }
  const styledBlockNames = new Set([...css.matchAll(/\.is-style-([a-z0-9]+(?:-[a-z0-9]+)*)/g)].map(([, name]) => name));
  if (isRootTheme) {
    for (const name of styledBlockNames) {
      if (!declaredBlockStyleNames.has(name)) {
        addError("theme_block_style_undeclared", `.is-style-${name} is styled in CSS but not declared in blockStyles`);
      }
    }
    for (const name of declaredBlockStyleNames) {
      if (!styledBlockNames.has(name)) {
        addError("theme_block_style_unstyled", `blockStyle "${name}" is declared in blockStyles but never styled in CSS`);
      }
    }
  }

  const fullScan = scanCssDeclarations(fullPrep.stripped);
  if (/@import\b/i.test(fullPrep.stripped)) {
    addError("theme_css_import_forbidden", "@import cannot appear inside layered Theme stylesheet");
  }
  if (/@charset\b/i.test(fullPrep.stripped)) {
    addError("theme_css_charset_forbidden", "@charset cannot appear inside layered Theme stylesheet");
  }
  if (/<\/style/i.test(css)) {
    addError("theme_css_style_tag_forbidden", "</style closing tag sequence cannot appear in Theme CSS");
  }
  for (const { prop, val } of fullScan.decls) {
    if (/!\s*important\b/i.test(val) && THEME_STYLE_CSS_PROPERTIES.has(prop.toLowerCase())) {
      addError("theme_css_important_forbidden", `!important on style-vocabulary property "${prop}" overrides Site layer`);
    }
  }
  for (const url of scanCssUrls(fullPrep.stripped)) {
    if (isDisallowedCssUrl(url)) {
      addError("theme_css_external_url_forbidden", `CSS url("${url}") violates strict same-origin CSP`);
    }
  }

  for (const varName of scanRequiredCustomVarRefs(fullPrep.stripped)) {
    if (!fullScan.customVars.has(varName)) {
      addError("theme_css_unresolved_var", `CSS references undefined custom property "${varName}"`);
    }
  }

  // 5. Optional source directory provenance & boundary checks
  let sourceDigest = _precheckedDigest;
  if (themeDir !== undefined && _precheckedDigest === undefined) {
    try {
      sourceDigest = themeSourceDigest(themeDir);
      inspectThemeSourceFiles(themeDir, errors);
    } catch (error) {
      addError("theme_source_invalid", error instanceof Error ? error.message : "theme_source_directory_invalid");
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }
  return {
    ok: true,
    summary: {
      themeId: theme.themeId,
      version: theme.version,
      themeApiVersion: theme.themeApiVersion,
      templatesCount: templateKeys.length,
      declaredTemplatesCount: theme.declaredTemplates.length,
      blockStylesCount: seenBlockStylePairs.size,
      ...(sourceDigest !== undefined ? { sourceDigest } : {}),
    },
  };
}

const VALIDATOR_FILE = (() => {
  const here = fileURLToPath(import.meta.url);
  try {
    return realpathSync(here);
  } catch {
    return here;
  }
})();
const WORKER_TIMEOUT_MS = 15_000;
const WORKER_MAX_STDIO_BYTES = 256 * 1024;
const WORKER_MAX_IPC_BYTES = 4 * 1024 * 1024;
const WORKER_MAX_OLD_SPACE_MB = 128;
const WORKER_BOOTSTRAP_MAX_BYTES = 8192;
const RESTRICTED_PERMISSION_SCOPES = [
  "fs.write", "child", "worker", "addons",
  "net", "ffi", "wasi", "inspector", "fs.vfs", "openssl-store",
];

function isRestrictedPermissionEnv() {
  const perm = process.permission;
  if (!perm) return false;
  for (const scope of RESTRICTED_PERMISSION_SCOPES) {
    try {
      if (perm.has(scope)) return false;
    } catch {
      // Older Node releases may not recognize every permission scope name.
    }
  }
  return true;
}

function resolveValidatorReact() {
  const resolveRealPath = specifier => realpathSync(fileURLToPath(import.meta.resolve(specifier)));
  const reactDir = path.dirname(resolveRealPath("react/package.json"));
  const reactUrls = Object.create(null);
  reactUrls.react = pathToFileURL(resolveRealPath("react")).href;
  reactUrls["react/jsx-runtime"] = pathToFileURL(resolveRealPath("react/jsx-runtime")).href;
  reactUrls["react/jsx-dev-runtime"] = pathToFileURL(resolveRealPath("react/jsx-dev-runtime")).href;
  return {
    reactDir,
    reactDirPrefix: pathToFileURL(`${reactDir}${path.sep}`).href,
    reactUrls,
  };
}

function collectAllowedReadPaths(resolvedThemePath, resolvedThemeDir, reactDir) {
  const allowed = new Set();
  const validatorPkgRoot = realpathSync(path.resolve(path.dirname(VALIDATOR_FILE), "..", ".."));
  allowed.add(path.join(validatorPkgRoot, "src"));
  allowed.add(path.join(validatorPkgRoot, "package.json"));
  allowed.add(reactDir);
  allowed.add(realpathSync(resolvedThemeDir));
  allowed.add(realpathSync(path.dirname(resolvedThemePath)));
  return [...allowed];
}

function parseCliFlags(argv, { allowInternalWorker = false } = {}) {
  const args = new Map();
  let json = false;
  let internalIpcWorker = false;
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (typeof token !== "string" || !token.startsWith("--")) return null;
    const flag = token.slice(2);
    if (flag === "json") {
      if (json) return null;
      json = true;
      continue;
    }
    if (flag === "internal-ipc-worker") {
      if (!allowInternalWorker || internalIpcWorker) return null;
      internalIpcWorker = true;
      continue;
    }
    if ((flag !== "theme" && flag !== "export" && flag !== "theme-dir") || args.has(flag) || i + 1 >= argv.length) {
      return null;
    }
    const value = argv[i + 1];
    if (!value || value.startsWith("--")) return null;
    args.set(flag, value);
    i += 1;
  }
  if (!args.has("theme")) return null;
  return { args, json, internalIpcWorker };
}

function readWorkerBootstrapFromStdin() {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let settled = false;
    const fail = msg => {
      if (settled) return;
      settled = true;
      reject(new Error(msg));
    };
    process.stdin.on("data", chunk => {
      if (settled) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), "utf8");
      total += buf.length;
      if (total > WORKER_BOOTSTRAP_MAX_BYTES) {
        fail("worker_bootstrap_overflow");
        return;
      }
      chunks.push(buf);
    });
    process.stdin.on("error", err => fail(err instanceof Error ? err.message : "worker_stdin_error"));
    process.stdin.on("end", () => {
      if (settled) return;
      settled = true;
      let parsed;
      try {
        parsed = JSON.parse(Buffer.concat(chunks).toString("utf8").trim());
      } catch {
        reject(new Error("worker_bootstrap_invalid"));
        return;
      }
      if (
        !parsed
        || typeof parsed !== "object"
        || typeof parsed.nonce !== "string"
        || !/^[a-f0-9]{64}$/.test(parsed.nonce)
        || typeof parsed.reactDirPrefix !== "string"
        || typeof parsed.entryDirPrefix !== "string"
        || typeof parsed.themeDirPrefix !== "string"
        || !parsed.reactUrls
        || typeof parsed.reactUrls !== "object"
        || typeof parsed.reactUrls.react !== "string"
        || typeof parsed.reactUrls["react/jsx-runtime"] !== "string"
        || typeof parsed.reactUrls["react/jsx-dev-runtime"] !== "string"
      ) {
        reject(new Error("worker_bootstrap_invalid"));
        return;
      }
      resolve(parsed);
    });
  });
}

async function runSandboxedWorker(resolvedThemePath, exportName) {
  const origJsonStringify = JSON.stringify;
  const origObjectCreate = Object.create;
  const origObjectGetPrototypeOf = Object.getPrototypeOf;
  const origObjectPrototype = Object.prototype;
  const origArrayPrototype = Array.prototype;
  const origUint8ArrayPrototype = Uint8Array.prototype;
  const origBufferPrototype = typeof Buffer !== "undefined" ? Buffer.prototype : null;
  const origReflectOwnKeys = Reflect.ownKeys;
  const origGetOwnPropDesc = Object.getOwnPropertyDescriptor;
  const origObjectHasOwn = Object.hasOwn;
  const origIsArray = Array.isArray;
  const origNumberIsFinite = Number.isFinite;
  const origString = String;
  const origByteLengthGetter = origGetOwnPropDesc(origObjectGetPrototypeOf(Uint8Array.prototype), "byteLength")?.get;
  const origSend = process.send.bind(process);
  const origExit = process.exit.bind(process);
  const origURL = URL;
  const origError = Error;
  const origStartsWith = String.prototype.startsWith;
  const origEndsWith = String.prototype.endsWith;
  const origIncludes = String.prototype.includes;
  const resolvedThemeUrl = pathToFileURL(resolvedThemePath).href;

  const safeErrorMessage = (error, fallback) => {
    if (typeof error === "string") return error;
    if (error && typeof error === "object") {
      const desc = origGetOwnPropDesc(error, "message");
      if (desc && origObjectHasOwn(desc, "value") && typeof desc.value === "string") {
        return desc.value;
      }
    }
    return fallback;
  };

  // Encode using ONLY captured primitives and direct string concatenation so polluted prototypes cannot steal nonce or fake valid output.
  const serializeSnapshotToJson = (value, depth = 0, ancestors = null) => {
    if (value === null) return "null";
    if (typeof value === "boolean") return value ? "true" : "false";
    if (typeof value === "number") return origNumberIsFinite(value) ? origString(value) : '{"$wpx":"nan"}';
    if (typeof value === "string") return origJsonStringify(value);
    if (typeof value === "function") return '{"$wpx":"fn"}';
    if (typeof value === "undefined") return '{"$wpx":"undef"}';
    if (typeof value !== "object") return '{"$wpx":"nonjson"}';
    if (depth > 32) return '{"$wpx":"deep"}';

    for (let cur = ancestors; cur !== null; cur = cur.prev) {
      if (cur.val === value) return '{"$wpx":"cyclic"}';
    }
    const nextAnc = origObjectCreate(null);
    nextAnc.val = value;
    nextAnc.prev = ancestors;

    const proto = origObjectGetPrototypeOf(value);
    if (proto === origUint8ArrayPrototype || (origBufferPrototype !== null && proto === origBufferPrototype)) {
      const len = origByteLengthGetter ? origByteLengthGetter.call(value) : 0;
      return '{"$wpx":"bytes","len":' + origString(origNumberIsFinite(len) ? len : 0) + "}";
    }

    if (origIsArray(value)) {
      if (proto !== origArrayPrototype) return '{"$wpx":"bad_array"}';
      const keys = origReflectOwnKeys(value);
      if (keys.length !== value.length + 1) return '{"$wpx":"bad_array"}';
      for (let i = 0; i < keys.length; i += 1) {
        if (typeof keys[i] !== "string") return '{"$wpx":"bad_array"}';
      }
      let out = "[";
      for (let i = 0; i < value.length; i += 1) {
        const d = origGetOwnPropDesc(value, origString(i));
        if (!d || !d.enumerable || !origObjectHasOwn(d, "value")) {
          return '{"$wpx":"bad_array"}';
        }
        if (i > 0) out += ",";
        out += serializeSnapshotToJson(d.value, depth + 1, nextAnc);
      }
      return out + "]";
    }

    if (proto !== origObjectPrototype && proto !== null) {
      return '{"$wpx":"bad_proto"}';
    }
    const keys = origReflectOwnKeys(value);
    let props = "";
    let count = 0;
    for (let i = 0; i < keys.length; i += 1) {
      const k = keys[i];
      if (typeof k !== "string") return '{"$wpx":"symbol_key"}';
      const d = origGetOwnPropDesc(value, k);
      if (!d || !d.enumerable) return '{"$wpx":"non_enum_key"}';
      if (!origObjectHasOwn(d, "value")) return '{"$wpx":"accessor_key"}';
      if (count > 0) props += ",";
      props += '{"k":' + origJsonStringify(k) + ',"v":' + serializeSnapshotToJson(d.value, depth + 1, nextAnc) + "}";
      count += 1;
    }
    return '{"$wpx":"obj","nullProto":' + (proto === null ? "true" : "false") + ',"props":[' + props + "]}";
  };

  const isPlainObjFast = v => {
    if (v === null || typeof v !== "object" || origIsArray(v)) return false;
    const p = origObjectGetPrototypeOf(v);
    return p === origObjectPrototype || p === null;
  };

  const checkPreferredExport = (mod, key) => {
    if (!origObjectHasOwn(mod, key)) return null;
    const d = origGetOwnPropDesc(mod, key);
    const v = d && origObjectHasOwn(d, "value") ? d.value : mod[key];
    return isPlainObjFast(v) ? v : null;
  };

  const selectThemeExportSafe = mod => {
    if (exportName !== undefined) {
      if (typeof exportName !== "string" || !origObjectHasOwn(mod, exportName)) return null;
      const d = origGetOwnPropDesc(mod, exportName);
      return d && origObjectHasOwn(d, "value") ? d.value : mod[exportName];
    }
    const dt = checkPreferredExport(mod, "defaultTheme");
    if (dt) return dt;
    const def = checkPreferredExport(mod, "default");
    if (def) return def;
    const keys = origReflectOwnKeys(mod);
    let match = null;
    let matches = 0;
    for (let i = 0; i < keys.length; i += 1) {
      const k = keys[i];
      if (typeof k !== "string") continue;
      const d = origGetOwnPropDesc(mod, k);
      if (!d || !d.enumerable) continue;
      const v = origObjectHasOwn(d, "value") ? d.value : mod[k];
      if (!isPlainObjFast(v)) continue;
      const td = origGetOwnPropDesc(v, "themeId");
      if (td && origObjectHasOwn(td, "value") && typeof td.value === "string") {
        match = v;
        matches += 1;
      }
    }
    return matches === 1 ? match : null;
  };

  const sendErrorAndExit = (nonce, code, message) => {
    const raw = '{"nonce":' + origJsonStringify(nonce) + ',"kind":"error","error":{"code":' + origJsonStringify(code) + ',"message":' + origJsonStringify(message) + "}}";
    origSend(raw, () => origExit(1));
  };

  let bootstrap;
  try {
    bootstrap = await readWorkerBootstrapFromStdin();
  } catch (error) {
    process.stderr.write(`${safeErrorMessage(error, "worker_bootstrap_error")}\n`);
    return 1;
  }

  const nonce = bootstrap.nonce;
  const pinnedReactDirPrefix = bootstrap.reactDirPrefix;
  const pinnedEntryDirPrefix = bootstrap.entryDirPrefix;
  const pinnedThemeDirPrefix = bootstrap.themeDirPrefix;
  const pinnedReactUrls = origObjectCreate(null);
  pinnedReactUrls.react = bootstrap.reactUrls.react;
  pinnedReactUrls["react/jsx-runtime"] = bootstrap.reactUrls["react/jsx-runtime"];
  pinnedReactUrls["react/jsx-dev-runtime"] = bootstrap.reactUrls["react/jsx-dev-runtime"];

  registerHooks({
    resolve(specifier, context, nextResolve) {
      if (origObjectHasOwn(pinnedReactUrls, specifier)) {
        return { url: pinnedReactUrls[specifier], format: "commonjs", shortCircuit: true };
      }
      const parentUrl = context ? context.parentURL : undefined;
      if (typeof parentUrl === "string" && origStartsWith.call(parentUrl, pinnedReactDirPrefix)) {
        const resolved = nextResolve(specifier, context);
        if (resolved && typeof resolved.url === "string" && origStartsWith.call(resolved.url, pinnedReactDirPrefix)) {
          return resolved;
        }
        throw new origError("Forbidden dependency resolution outside pinned react");
      }
      if (
        specifier === resolvedThemeUrl
        || origStartsWith.call(specifier, "./")
        || origStartsWith.call(specifier, "../")
      ) {
        const targetUrl = new origURL(specifier, parentUrl || resolvedThemeUrl).href;
        if (
          !origIncludes.call(targetUrl, "?")
          && !origIncludes.call(targetUrl, "#")
          && (origStartsWith.call(targetUrl, pinnedEntryDirPrefix) || origStartsWith.call(targetUrl, pinnedThemeDirPrefix))
        ) {
          if (origEndsWith.call(targetUrl, ".ts") || origEndsWith.call(targetUrl, ".mts")) {
            return { url: targetUrl, format: "module-typescript", shortCircuit: true };
          }
          if (origEndsWith.call(targetUrl, ".js") || origEndsWith.call(targetUrl, ".mjs")) {
            return { url: targetUrl, format: "module", shortCircuit: true };
          }
        }
      }
      throw new origError("Forbidden theme module import: " + origString(specifier));
    },
  });

  let mod;
  try {
    mod = await import(resolvedThemeUrl);
  } catch (error) {
    sendErrorAndExit(nonce, "theme_load_failed", safeErrorMessage(error, "Failed to import theme module"));
    return 1;
  }

  let candidate;
  try {
    candidate = selectThemeExportSafe(mod);
  } catch (error) {
    sendErrorAndExit(nonce, "theme_load_failed", safeErrorMessage(error, "Failed to read theme export"));
    return 1;
  }
  if (!candidate) {
    sendErrorAndExit(nonce, "theme_export_not_found", "Could not locate exported ThemeDefinition");
    return 1;
  }

  let snapshotJson;
  try {
    snapshotJson = serializeSnapshotToJson(candidate);
  } catch (error) {
    sendErrorAndExit(nonce, "theme_validation_failed", safeErrorMessage(error, "Failed to serialize theme definition snapshot"));
    return 1;
  }

  const raw = '{"nonce":' + origJsonStringify(nonce) + ',"kind":"snapshot","snapshot":' + snapshotJson + "}";
  if (raw.length > WORKER_MAX_IPC_BYTES) {
    sendErrorAndExit(nonce, "theme_load_failed", "Serialized theme definition snapshot exceeds IPC size limit");
    return 1;
  }

  origSend(raw, () => origExit(0));
  return 0;
}

function hydrateWorkerSnapshot(node, depth = 0) {
  if (depth > 64) {
    throw new Error("Malformed worker snapshot depth");
  }
  if (node === null || typeof node === "boolean" || typeof node === "number" || typeof node === "string") {
    return node;
  }
  if (Array.isArray(node)) {
    return node.map(item => hydrateWorkerSnapshot(item, depth + 1));
  }
  if (typeof node !== "object" || !Object.hasOwn(node, "$wpx")) {
    throw new Error("Malformed worker snapshot node");
  }
  switch (node.$wpx) {
    case "nan":
      return Number.NaN;
    case "undef":
      return undefined;
    case "nonjson":
      return Symbol("nonjson");
    case "fn":
      return () => null;
    case "bytes": {
      if (!Number.isInteger(node.len) || node.len < 0) {
        throw new Error("Malformed worker snapshot bytes length");
      }
      return Object.defineProperty(new Uint8Array(0), "byteLength", { value: node.len, configurable: true });
    }
    case "bad_array":
      return [undefined, ,];
    case "bad_proto":
      return Object.create({ invalidThemePrototype: true });
    case "symbol_key":
      return { [Symbol("trap")]: true };
    case "non_enum_key":
      return Object.defineProperty({}, "hidden", { value: true, enumerable: false, configurable: true });
    case "accessor_key":
      return Object.defineProperty({}, "accessor", { enumerable: true, get() { return undefined; }, configurable: true });
    case "cyclic":
    case "deep": {
      const cyc = {};
      cyc.self = cyc;
      return cyc;
    }
    case "obj": {
      if (typeof node.nullProto !== "boolean" || !Array.isArray(node.props)) {
        throw new Error("Malformed worker snapshot object");
      }
      const out = node.nullProto ? Object.create(null) : {};
      for (const prop of node.props) {
        if (!prop || typeof prop !== "object" || typeof prop.k !== "string") {
          throw new Error("Malformed worker snapshot property");
        }
        Object.defineProperty(out, prop.k, {
          value: hydrateWorkerSnapshot(prop.v, depth + 1),
          enumerable: true,
          writable: true,
          configurable: true,
        });
      }
      return out;
    }
    default:
      throw new Error(`Unknown worker snapshot tag: ${String(node.$wpx)}`);
  }
}

function normalizeWorkerMessage(raw) {
  if (!raw || typeof raw !== "object") return null;
  if (raw.kind === "error") {
    if (!raw.error || typeof raw.error !== "object" || typeof raw.error.code !== "string" || typeof raw.error.message !== "string") {
      return null;
    }
    return {
      kind: "error",
      errors: [{ code: raw.error.code, message: raw.error.message }],
    };
  }
  if (raw.kind === "snapshot" && Object.hasOwn(raw, "snapshot")) {
    return { kind: "snapshot", snapshot: raw.snapshot };
  }
  return null;
}

function runThemeInSandboxedChild({ resolvedThemePath, resolvedThemeDir, exportName, timeoutMs }) {
  return new Promise(resolve => {
    let validatorReact;
    try {
      validatorReact = resolveValidatorReact();
    } catch (error) {
      resolve({
        kind: "error",
        errors: [{ code: "theme_load_failed", message: error instanceof Error ? error.message : "Failed to resolve validator react dependency" }],
      });
      return;
    }

    const nonce = randomBytes(32).toString("hex");
    const allowReadArgs = collectAllowedReadPaths(resolvedThemePath, resolvedThemeDir, validatorReact.reactDir)
      .map(p => `--allow-fs-read=${p}`);
    const childArgs = [
      "--permission",
      `--max-old-space-size=${WORKER_MAX_OLD_SPACE_MB}`,
      ...allowReadArgs,
      VALIDATOR_FILE,
      "--internal-ipc-worker",
      "--theme",
      resolvedThemePath,
      ...(exportName !== undefined ? ["--export", exportName] : []),
      "--json",
    ];
    const bootstrapPayload = JSON.stringify({
      nonce,
      reactDirPrefix: validatorReact.reactDirPrefix,
      reactUrls: validatorReact.reactUrls,
      entryDirPrefix: pathToFileURL(`${realpathSync(path.dirname(resolvedThemePath))}${path.sep}`).href,
      themeDirPrefix: pathToFileURL(`${realpathSync(resolvedThemeDir)}${path.sep}`).href,
    });

    const child = spawn(process.execPath, childArgs, {
      stdio: ["pipe", "pipe", "pipe", "ipc"],
      env: {},
    });

    let stderrText = "";
    let totalBytes = 0;
    let settled = false;
    let authPayload = null;
    let killEscalationTimer = null;

    const killChild = () => {
      try {
        if (!child.killed) child.kill("SIGTERM");
      } catch {
        // Ignore already-exited child.
      }
      if (!killEscalationTimer) {
        killEscalationTimer = setTimeout(() => {
          try {
            child.kill("SIGKILL");
          } catch {
            // Ignore.
          }
        }, 500);
        killEscalationTimer.unref?.();
      }
    };

    const failEarly = (code, message) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutTimer);
      killChild();
      resolve({ kind: "error", errors: [{ code, message }] });
    };

    const timeoutTimer = setTimeout(() => {
      failEarly("theme_load_failed", `Sandboxed theme validation timed out after ${timeoutMs}ms`);
    }, timeoutMs);
    timeoutTimer.unref?.();

    const onStdioChunk = (chunk, isStderr) => {
      const text = Buffer.isBuffer(chunk) ? chunk.toString("utf8") : String(chunk);
      totalBytes += Buffer.byteLength(text, "utf8");
      if (totalBytes > WORKER_MAX_STDIO_BYTES) {
        failEarly("theme_load_failed", "Sandboxed theme output exceeded limit");
        return;
      }
      if (isStderr) stderrText += text;
    };

    child.stdout?.on("data", chunk => onStdioChunk(chunk, false));
    child.stderr?.on("data", chunk => onStdioChunk(chunk, true));
    child.stdin?.on("error", () => {});
    child.stdin?.end(`${bootstrapPayload}\n`);

    child.on("message", msg => {
      if (settled) return;
      if (authPayload !== null) {
        failEarly("theme_load_failed", "Duplicate IPC response from sandboxed theme worker");
        return;
      }
      if (typeof msg !== "string") {
        failEarly("theme_load_failed", "Malformed non-string IPC response from sandboxed theme worker");
        return;
      }
      if (msg.length > WORKER_MAX_IPC_BYTES) {
        failEarly("theme_load_failed", "Sandboxed theme worker IPC message exceeded size limit");
        return;
      }
      let envelope;
      try {
        envelope = JSON.parse(msg);
      } catch {
        failEarly("theme_load_failed", "Invalid JSON IPC response from sandboxed theme worker");
        return;
      }
      if (!envelope || typeof envelope !== "object" || envelope.nonce !== nonce) {
        failEarly("theme_load_failed", "Untrusted or unauthenticated IPC message from theme module");
        return;
      }
      const normalized = normalizeWorkerMessage(envelope);
      if (!normalized) {
        failEarly("theme_load_failed", "Malformed validation envelope from sandboxed theme worker");
        return;
      }
      authPayload = normalized;
    });

    child.on("error", err => {
      failEarly("theme_load_failed", err instanceof Error ? err.message : "Failed to spawn sandboxed theme worker");
    });

    child.on("close", (code, signal) => {
      clearTimeout(timeoutTimer);
      if (killEscalationTimer) clearTimeout(killEscalationTimer);
      if (settled) return;
      settled = true;
      if (authPayload?.kind === "error") {
        resolve(authPayload);
        return;
      }
      if (authPayload?.kind === "snapshot" && code === 0 && signal === null) {
        resolve(authPayload);
        return;
      }
      const detail = stderrText.trim().slice(0, 1024);
      resolve({
        kind: "error",
        errors: [
          {
            code: "theme_load_failed",
            message: detail || `Sandboxed theme worker exited without valid result (code=${String(code)}, signal=${String(signal)})`,
          },
        ],
      });
    });
  });
}

export async function runValidateThemeCli(argv, { stdout = process.stdout, timeoutMs = WORKER_TIMEOUT_MS } = {}) {
  const origJsonStringify = JSON.stringify;
  const emit = (payload, exitCode, json) => {
    if (json || !payload.ok) {
      stdout.write(`${origJsonStringify(payload)}\n`);
    } else {
      const s = payload.summary;
      stdout.write(
        `THEME_VALID themeId=${s.themeId} version=${s.version} api=${s.themeApiVersion} templates=${s.templatesCount} digest=${s.sourceDigest ?? "none"}\n`,
      );
    }
    return exitCode;
  };

  try {
    const allowInternalWorker = isRestrictedPermissionEnv() && typeof process.send === "function";
    const parsed = parseCliFlags(argv, { allowInternalWorker });
    if (!parsed) {
      return emit({ ok: false, errors: [{ code: "cli_arguments_invalid", message: "Usage: wpx-validate-theme --theme <path> [--export <name>] [--theme-dir <dir>] [--json]" }] }, 2, true);
    }
    const { args, json, internalIpcWorker } = parsed;
    const rawThemePath = path.resolve(args.get("theme"));
    let resolvedThemePath;
    try {
      const st = lstatSync(rawThemePath);
      if (st.isSymbolicLink() || !st.isFile()) {
        return emit({ ok: false, errors: [{ code: "theme_file_invalid", message: "theme entrypoint must be a regular non-symlink file" }] }, 1, json);
      }
      resolvedThemePath = realpathSync(rawThemePath);
    } catch {
      return emit({ ok: false, errors: [{ code: "theme_file_missing", message: `Cannot stat theme file: ${rawThemePath}` }] }, 1, json);
    }

    if (internalIpcWorker) {
      return await runSandboxedWorker(resolvedThemePath, args.get("export"));
    }

    const themeDir = args.has("theme-dir") ? path.resolve(args.get("theme-dir")) : path.dirname(resolvedThemePath);

    // SHOULD 1: Static source inspection and digest check MUST run BEFORE `import()` executes theme code.
    const preErrors = [];
    let precheckedDigest;
    try {
      precheckedDigest = themeSourceDigest(themeDir);
      inspectThemeSourceFiles(themeDir, preErrors, { extraEntryFile: resolvedThemePath });
    } catch (error) {
      preErrors.push({ code: "theme_source_invalid", message: error instanceof Error ? error.message : "theme_source_directory_invalid" });
    }
    if (preErrors.length > 0) {
      return emit({ ok: false, errors: preErrors }, 1, json);
    }

    if (process.permission !== undefined && !process.permission.has("child")) {
      return emit({
        ok: false,
        errors: [
          {
            code: "theme_sandbox_insufficient",
            message: "Refusing to import theme in-process; child process isolation requires --allow-child-process when running under --permission",
          },
        ],
      }, 1, json);
    }

    const workerOutcome = await runThemeInSandboxedChild({
      resolvedThemePath,
      resolvedThemeDir: realpathSync(themeDir),
      exportName: args.get("export"),
      timeoutMs,
    });
    if (workerOutcome.kind !== "snapshot") {
      return emit({ ok: false, errors: workerOutcome.errors }, 1, json);
    }

    let candidate;
    try {
      candidate = hydrateWorkerSnapshot(workerOutcome.snapshot);
    } catch (error) {
      return emit({ ok: false, errors: [{ code: "theme_validation_failed", message: error instanceof Error ? error.message : "Invalid worker snapshot" }] }, 1, json);
    }

    const result = validateThemeDefinition(candidate, { themeDir, _precheckedDigest: precheckedDigest });
    return emit(result, result.ok ? 0 : 1, json);
  } catch (error) {
    return emit({ ok: false, errors: [{ code: "theme_validation_failed", message: error instanceof Error ? error.message : "Unexpected validation error" }] }, 1, true);
  }
}

if (isCliEntrypoint(import.meta.url)) {
  runValidateThemeCli(process.argv.slice(2)).then(code => {
    process.exitCode = code;
  });
}
