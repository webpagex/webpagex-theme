#!/usr/bin/env node
/**
 * Standalone Theme API v2 validator and reproducible release digest tool
 * (ADR-0047, ADR-0059 D1). Imports zero WebpageX core modules and zero
 * third-party npm packages.
 */
import { createHash } from "node:crypto";
import { lstatSync, readdirSync, readFileSync, realpathSync } from "node:fs";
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

const REGISTERED_POST_TYPES_SET = new Set(REGISTERED_POST_TYPE_KEYS);
const THEME_BLOCK_TYPES_SET = new Set(THEME_BLOCK_TYPES);
const THEME_ELEMENT_NAMES_SET = new Set(THEME_ELEMENT_NAMES);
const THEME_NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const LOCALE_TAG_RE = /^(?:default|[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*)$/;
const SEMVER_RE = /^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/;
const DIGEST43_RE = /^[A-Za-z0-9_-]{43}$/;
const PRESET_REFERENCE_RE = /^var:preset\|(color|gradient|font-family|font-size|spacing|shadow)\|([a-z0-9]+(?:-[a-z0-9]+)*)$/;
const CORE_IMPORT_RE = new RegExp(`\\bapp${"s/"}(?:web${"pagex"}|control-${"plane"})\\/`);
const FORBIDDEN_CJS_RE = new RegExp(
  `\\bre${"quire"}\\s*(?:\\(|\\.)|\\bcreateRe${"quire"}\\b|\\bmod${"ule\\.exports"}\\b|\\bex${"ports"}\\.`,
);
const FORBIDDEN_RECORD_KEYS = new Set(["__proto__", "constructor", "prototype"]);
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

function isPlainRecord(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return false;
  for (const key of Object.keys(value)) {
    if (FORBIDDEN_RECORD_KEYS.has(key)) return false;
  }
  return true;
}

function closedRecord(value, required, optional = []) {
  if (!isPlainRecord(value)) return false;
  const allowed = new Set([...required, ...optional]);
  return (
    Object.keys(value).every(k => allowed.has(k))
    && required.every(k => Object.hasOwn(value, k))
  );
}

function safeDefineProp(target, key, val) {
  if (FORBIDDEN_RECORD_KEYS.has(key)) return;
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
    if (Array.isArray(value)) {
      return value.map(item => cleanClone(item, depth + 1, seen));
    }
    if (!isPlainRecord(value)) {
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

function isSafeText(value, max = 512) {
  return typeof value === "string" && value.length <= max && value.isWellFormed();
}

function isNonEmptyKey(value, max = 160) {
  return isSafeText(value, max) && THEME_NAME_RE.test(value);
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

function isSafeCssScalar(value, max = 2048) {
  return (
    isSafeText(value, max)
    && value.length > 0
    && !value.includes(";")
    && !value.includes("{")
    && !value.includes("}")
    && !value.includes("\r")
    && !value.includes("\n")
    && !/<\/style/i.test(value)
  );
}

function sha256Base64Url(bytes) {
  return createHash("sha256").update(bytes).digest("base64url");
}

function canonicalJsonSimple(value) {
  return JSON.stringify(value);
}

/**
 * Deterministic source directory digest matching core `product-theme-lock.mjs`:
 * canonical JSON over sorted `[relativePath, sha256Base64Url]` file entries.
 * Fails closed on symlinks, special files, malformed paths, or missing `theme.ts`.
 */
export function themeSourceDigest(directory) {
  const resolved = path.resolve(directory);
  let rootStat;
  try {
    rootStat = lstatSync(resolved);
  } catch {
    throw new Error("theme_source_directory_invalid");
  }
  if (!rootStat.isDirectory() || rootStat.isSymbolicLink() || realpathSync(resolved) !== resolved) {
    throw new Error("theme_source_directory_invalid");
  }
  let entryStat;
  try {
    entryStat = lstatSync(path.join(resolved, "theme.ts"));
  } catch {
    throw new Error("theme_source_directory_invalid");
  }
  if (!entryStat.isFile() || entryStat.isSymbolicLink()) {
    throw new Error("theme_source_directory_invalid");
  }

  const files = [];
  const visit = relative => {
    const dir = relative ? path.join(resolved, relative) : resolved;
    for (const name of readdirSync(dir).sort()) {
      if (!name.isWellFormed()) {
        throw new Error("theme_source_entry_invalid:malformed_name");
      }
      const rel = relative ? `${relative}/${name}` : name;
      const abs = path.join(resolved, rel);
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
  if (!isPlainRecord(settings)) return [];
  const rows = [];
  const collect = (arr, category, keyName) => {
    if (!Array.isArray(arr)) return;
    for (const row of arr) {
      if (isPlainRecord(row)) rows.push([category, row.slug, row[keyName]]);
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
  if (!isPlainRecord(value) || depth > MAX_JSON_DEPTH || seen.has(value)) return;
  seen.add(value);
  try {
    for (const key of Object.keys(value)) {
      if (FORBIDDEN_RECORD_KEYS.has(key)) continue;
      const entry = value[key];
      const name = `${prefix}--${kebab(key)}`;
      if (isPlainRecord(entry)) {
        customVariables(entry, name, output, depth + 1, seen);
      } else if (typeof entry === "string" && isSafeCssScalar(entry, 2048)) {
        output.push(`${name}: ${entry};`);
      } else if (typeof entry === "number" || typeof entry === "boolean") {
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
          if (!isNonEmptyKey(name) || !isPlainRecord(variation)) continue;
          output += cssRule(`.is-style-${name}`, variation);
        }
      }
    }
  }
  return output;
}

function renderVariables(settings, releaseId = "theme", sourceDigest = "local") {
  const output = presetRows(settings)
    .filter(([, slug, val]) => isNonEmptyKey(slug) && isSafeCssScalar(val, 2048))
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
      const safeRelease = isNonEmptyKey(releaseId) ? releaseId : "theme";
      const sources = validPaths
        .map(p => `url("/_theme/${encodeURIComponent(safeRelease)}/${encodeURIComponent(sourceDigest)}/${p.split("/").map(encodeURIComponent).join("/")}")`)
        .join(", ");
      fontFaceRules.push(`@font-face { font-family: ${face.fontFamily}; font-weight: ${face.fontWeight}; font-style: ${face.fontStyle}; src: ${sources}; }`);
    }
  }
  return {
    varsBlock,
    fontsBlock: fontFaceRules.length > 0 ? `${fontFaceRules.join("\n")}\n` : "",
  };
}

export function renderThemePresetCss(theme, { sourceDigest = "local" } = {}) {
  const settings = isPlainRecord(theme?.settings) ? theme.settings : {};
  const styles = isPlainRecord(theme?.styles) ? theme.styles : {};
  const { varsBlock, fontsBlock } = renderVariables(settings, theme?.themeId ?? "theme", sourceDigest);
  const generatedRules = themeStyleRules(styles);
  const body = [generatedRules, typeof theme?.stylesheet === "string" ? theme.stylesheet : ""]
    .filter(part => part.length > 0)
    .join("\n");
  const layerBlock = body.length > 0 ? `@layer wpx-theme {\n${body}\n}\n` : "";
  return [`${THEME_LAYER_ORDER}\n`, varsBlock, fontsBlock, layerBlock].filter(part => part.length > 0).join("\n");
}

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
    if (FORBIDDEN_RECORD_KEYS.has(key)) continue;
    const value = child[key];
    const prev = Object.hasOwn(output, key) ? output[key] : undefined;
    if (
      Array.isArray(value)
      && Array.isArray(prev)
      && value.every(e => isPlainRecord(e) && typeof e.slug === "string")
      && prev.every(e => isPlainRecord(e) && typeof e.slug === "string")
    ) {
      safeDefineProp(output, key, mergeBySlug(prev, value));
    } else if (isPlainRecord(value) && isPlainRecord(prev)) {
      safeDefineProp(output, key, mergeObjects(prev, value, depth + 1));
    } else {
      safeDefineProp(output, key, cleanClone(value));
    }
  }
  return output;
}

function mergeThemeSettings(parent, child) {
  const left = isPlainRecord(parent) ? parent : {};
  const right = isPlainRecord(child) ? child : {};
  return mergeObjects(left, right);
}

function mergeBlockStyles(parent, child) {
  const parentRows = isPlainRecord(parent) ? parent : {};
  const childRows = isPlainRecord(child) ? child : {};
  const output = {};
  for (const blockType of new Set([...Object.keys(parentRows), ...Object.keys(childRows)])) {
    if (FORBIDDEN_RECORD_KEYS.has(blockType)) continue;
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
          if (FORBIDDEN_RECORD_KEYS.has(name)) continue;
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
    if (isNonEmptyKey(slug) && typeof val === "string") {
      map[category].push([slug, val]);
    }
  }
  return map;
}

function isLocalizedText(value) {
  if (!isPlainRecord(value) || !Object.hasOwn(value, "default")) return false;
  const entries = Object.entries(value);
  return entries.length <= 64 && entries.every(([locale, text]) => LOCALE_TAG_RE.test(locale) && isSafeText(text, 512) && text.length > 0);
}

// ---------------------------------------------------------------------------
// Linear O(N) CSS & JS source scanners (no backtracking ReDoS regexes)
// ---------------------------------------------------------------------------

function stripCssComments(css) {
  let out = "";
  let i = 0;
  const n = css.length;
  while (i < n) {
    const ch = css[i];
    if (ch === "\"" || ch === "'") {
      const q = ch;
      out += ch;
      i += 1;
      while (i < n) {
        const c = css[i];
        out += c;
        if (c === "\\" && i + 1 < n) {
          out += css[i + 1];
          i += 2;
          continue;
        }
        i += 1;
        if (c === q) break;
      }
      continue;
    }
    if (ch === "/" && css[i + 1] === "*") {
      out += "  ";
      i += 2;
      while (i < n && !(css[i] === "*" && css[i + 1] === "/")) {
        out += css[i] === "\n" ? "\n" : " ";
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

function hasBalancedCssBraces(stylesheet) {
  const clean = stripCssComments(stylesheet);
  let depth = 0;
  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (ch === "\"" || ch === "'") {
      const q = ch;
      i += 1;
      while (i < clean.length) {
        if (clean[i] === "\\" && i + 1 < clean.length) {
          i += 2;
          continue;
        }
        if (clean[i] === q) break;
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

/**
 * Extracts CSS declarations (`prop`, `value`) from comment-stripped CSS in O(N)
 * by splitting statements on `{`, `}`, `;` outside string literals and parens.
 */
function scanCssDeclarations(cssText) {
  const clean = stripCssComments(cssText);
  const decls = [];
  const customVars = new Set();
  let start = 0;
  let parenDepth = 0;
  let quote = null;

  const flush = end => {
    const raw = clean.slice(start, end);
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

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (quote) {
      if (ch === "\\" && i + 1 < clean.length) {
        i += 1;
        continue;
      }
      if (ch === quote) quote = null;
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
  flush(clean.length);
  return { decls, customVars, commentStripped: clean };
}

function scanCssUrls(text) {
  const clean = stripCssComments(text);
  const urls = [];
  const lower = clean.toLowerCase();
  let idx = 0;
  while (idx < lower.length) {
    const pos = lower.indexOf("url(", idx);
    if (pos === -1) break;
    // Ensure `url(` isn't the suffix of another identifier like `my-url(`
    if (pos > 0 && /[A-Za-z0-9_-]/.test(lower[pos - 1])) {
      idx = pos + 4;
      continue;
    }
    let j = pos + 4;
    while (j < clean.length && /\s/.test(clean[j])) j += 1;
    const q = clean[j];
    if (q === "\"" || q === "'") {
      j += 1;
      const start = j;
      while (j < clean.length && clean[j] !== q) {
        if (clean[j] === "\\" && j + 1 < clean.length) j += 2;
        else j += 1;
      }
      urls.push(clean.slice(start, j).trim());
      idx = j + 1;
    } else {
      const start = j;
      while (j < clean.length && clean[j] !== ")" && clean[j] !== "\n") j += 1;
      urls.push(clean.slice(start, j).trim());
      idx = j + 1;
    }
  }
  return urls;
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

function stripJsComments(source) {
  let out = "";
  let i = 0;
  const n = source.length;
  while (i < n) {
    const ch = source[i];
    if (ch === "\"" || ch === "'" || ch === "`") {
      const q = ch;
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
        if (c === q) break;
      }
      continue;
    }
    if (ch === "/" && source[i + 1] === "/") {
      out += "  ";
      i += 2;
      while (i < n && source[i] !== "\n") {
        out += " ";
        i += 1;
      }
      continue;
    }
    if (ch === "/" && source[i + 1] === "*") {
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

function scanJsImports(source) {
  const clean = stripJsComments(source);
  const statics = [];
  const dynamics = [];
  let i = 0;
  const n = clean.length;
  let atStart = true;

  const isIdent = c => /[A-Za-z0-9_$]/.test(c);
  const skipWs = pos => {
    let p = pos;
    while (p < n && /\s/.test(clean[p])) p += 1;
    return p;
  };
  const readLit = pos => {
    const q = clean[pos];
    if (q !== "\"" && q !== "'") return null;
    let p = pos + 1;
    let val = "";
    while (p < n) {
      const c = clean[p];
      if (c === "\\" && p + 1 < n) {
        val += clean[p + 1];
        p += 2;
        continue;
      }
      if (c === q) return { value: val, end: p + 1 };
      if (c === "\n") return null;
      val += c;
      p += 1;
    }
    return null;
  };

  while (i < n) {
    const ch = clean[i];
    if (ch === "\"" || ch === "'" || ch === "`") {
      const q = ch;
      i += 1;
      while (i < n) {
        if (clean[i] === "\\" && i + 1 < n) {
          i += 2;
          continue;
        }
        const c = clean[i];
        i += 1;
        if (c === q) break;
      }
      atStart = false;
      continue;
    }
    if (ch === ";" || ch === "\n" || ch === "}") {
      atStart = true;
      i += 1;
      continue;
    }
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }

    const prevBoundary = i === 0 || !isIdent(clean[i - 1]);
    if (prevBoundary && clean.startsWith("import", i) && !isIdent(clean[i + 6] ?? "")) {
      const afterKw = skipWs(i + 6);
      if (clean[afterKw] === "(") {
        const argStart = skipWs(afterKw + 1);
        const lit = readLit(argStart);
        dynamics.push(lit ? { computed: false, specifier: lit.value } : { computed: true, specifier: null });
        i = afterKw + 1;
        atStart = false;
        continue;
      }
    }

    if (atStart && (
      (clean.startsWith("import", i) && /\s|["'{*]/.test(clean[i + 6] ?? ""))
      || (clean.startsWith("export", i) && /\s|\{|\*/.test(clean[i + 6] ?? ""))
    )) {
      const kind = clean.slice(i, i + 6);
      let j = skipWs(i + 6);
      if (kind === "import" && (clean[j] === "\"" || clean[j] === "'")) {
        const lit = readLit(j);
        if (lit) {
          statics.push({ kind, clause: "", specifier: lit.value, isTypeOnly: false });
          i = lit.end;
          atStart = false;
          continue;
        }
      }
      const clauseStart = j;
      let braceDepth = 0;
      let found = null;
      while (j < n) {
        const c = clean[j];
        if (c === "\"" || c === "'") {
          const lit = readLit(j);
          if (!lit) break;
          j = lit.end;
          continue;
        }
        if (c === "{") braceDepth += 1;
        else if (c === "}") {
          if (braceDepth === 0) break;
          braceDepth -= 1;
        } else if ((c === ";" || c === "\n") && braceDepth === 0) {
          break;
        }
        if (
          braceDepth === 0
          && clean.startsWith("from", j)
          && (j === clauseStart || !isIdent(clean[j - 1]))
          && /\s|["']/.test(clean[j + 4] ?? "")
        ) {
          const lit = readLit(skipWs(j + 4));
          if (lit) {
            const clause = clean.slice(clauseStart, j).trim();
            found = { clause, specifier: lit.value, end: lit.end };
            break;
          }
        }
        j += 1;
      }
      if (found) {
        statics.push({
          kind,
          clause: found.clause,
          specifier: found.specifier,
          isTypeOnly: kind === "import" && isTypeOnlyImportClause(found.clause),
        });
        i = found.end;
        atStart = false;
        continue;
      }
    }
    atStart = false;
    i += 1;
  }
  return { statics, dynamics };
}

function inspectThemeSourceFiles(themeDir, errors) {
  const resolved = path.resolve(themeDir);
  const rootStat = lstatSync(resolved);
  if (!rootStat.isDirectory() || rootStat.isSymbolicLink() || realpathSync(resolved) !== resolved) {
    throw new Error("theme_source_directory_invalid");
  }
  const visit = relative => {
    const dir = relative ? path.join(resolved, relative) : resolved;
    for (const name of readdirSync(dir).sort()) {
      const rel = relative ? `${relative}/${name}` : name;
      const abs = path.join(resolved, rel);
      const st = lstatSync(abs);
      if (st.isSymbolicLink()) {
        throw new Error(`theme_source_entry_invalid:${rel}`);
      }
      if (st.isDirectory()) {
        visit(rel);
        continue;
      }
      if (!st.isFile() || !/\.(?:[cm]?ts|[cm]?js)$/.test(name)) continue;
      const source = readFileSync(abs, "utf8");
      if (CORE_IMPORT_RE.test(source)) {
        errors.push({ code: "theme_core_import_forbidden", message: `${rel} references core monorepo paths` });
      }
      if (FORBIDDEN_CJS_RE.test(stripJsComments(source))) {
        errors.push({ code: "theme_core_import_forbidden", message: `${rel} uses forbidden CommonJS module loader` });
      }
      const { statics, dynamics } = scanJsImports(source);
      if (dynamics.length > 0) {
        errors.push({ code: "theme_core_import_forbidden", message: `${rel} uses forbidden dynamic import()` });
      }
      for (const imp of statics) {
        const spec = imp.specifier;
        if (spec === "react") continue;
        if (spec.includes("domain/theme/") || CORE_IMPORT_RE.test(spec)) {
          errors.push({ code: "theme_core_import_forbidden", message: `${rel} imports forbidden core module "${spec}"` });
          continue;
        }
        if (!spec.startsWith(".")) {
          errors.push({ code: "theme_core_import_forbidden", message: `${rel} imports forbidden external package "${spec}"` });
          continue;
        }
        const target = path.resolve(path.dirname(abs), spec);
        const relToTheme = path.relative(resolved, target);
        if (relToTheme.startsWith("..") || path.isAbsolute(relToTheme)) {
          if (spec.endsWith("/contract/theme-api.ts") || spec.endsWith("contract/theme-api.ts")) {
            if (!imp.isTypeOnly) {
              errors.push({ code: "theme_core_import_forbidden", message: `${rel} must import contract/theme-api.ts as types only` });
            }
          } else {
            errors.push({ code: "theme_core_import_forbidden", message: `${rel} escapes themeDir via "${spec}"` });
          }
        }
      }
    }
  };
  visit("");
}

// ---------------------------------------------------------------------------
// Core-parity Theme structure validators
// ---------------------------------------------------------------------------

function validatePresetArray(arr, requiredKeys, optionalKeys, rowCheck) {
  if (!Array.isArray(arr) || arr.length > 128) return false;
  const seenSlugs = new Set();
  for (const row of arr) {
    if (!isPlainRecord(row)) return false;
    const presentOpt = optionalKeys.filter(k => Object.hasOwn(row, k));
    if (!closedRecord(row, requiredKeys, presentOpt)) return false;
    if (!isNonEmptyKey(row.slug) || seenSlugs.has(row.slug) || !isLocalizedText(row.name)) return false;
    if (!rowCheck(row)) return false;
    seenSlugs.add(row.slug);
  }
  return true;
}

function validateFontFaces(value) {
  if (!Array.isArray(value) || value.length > 32) return false;
  for (const face of value) {
    if (!closedRecord(face, ["fontFamily", "fontWeight", "fontStyle", "src"])) return false;
    if (
      !isSafeCssScalar(face.fontFamily, 512)
      || !isSafeCssScalar(face.fontWeight, 64)
      || !isSafeCssScalar(face.fontStyle, 64)
      || !Array.isArray(face.src)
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
    if (Object.hasOwn(c, "palette") && !validatePresetArray(c.palette, ["slug", "name", "color"], [], r => isSafeCssScalar(r.color, 512))) return false;
    if (Object.hasOwn(c, "gradients") && !validatePresetArray(c.gradients, ["slug", "name", "gradient"], [], r => isSafeCssScalar(r.gradient, 2048))) return false;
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
      r => isSafeCssScalar(r.fontFamily, 512) && (!Object.hasOwn(r, "fontFace") || validateFontFaces(r.fontFace)),
    )) {
      return false;
    }
    if (Object.hasOwn(t, "fontSizes") && !validatePresetArray(
      t.fontSizes,
      ["slug", "name", "size"],
      ["fluid"],
      r => {
        if (!isSafeCssScalar(r.size, 128)) return false;
        if (!Object.hasOwn(r, "fluid") || r.fluid === false) return true;
        return closedRecord(r.fluid, ["min", "max"]) && isSafeCssScalar(r.fluid.min, 128) && isSafeCssScalar(r.fluid.max, 128);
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
    if (Object.hasOwn(s, "spacingSizes") && !validatePresetArray(s.spacingSizes, ["slug", "name", "size"], [], r => isSafeCssScalar(r.size, 128))) return false;
    if (Object.hasOwn(s, "units")) {
      if (!Array.isArray(s.units) || s.units.length > 32 || !s.units.every(u => isSafeText(u, 32)) || new Set(s.units).size !== s.units.length) {
        return false;
      }
    }
    if (!bools.every(k => optionalBool(s, k))) return false;
  }

  if (Object.hasOwn(value, "layout")) {
    const l = value.layout;
    if (!closedRecord(l, [], ["contentSize", "wideSize"])) return false;
    if (Object.hasOwn(l, "contentSize") && !isSafeCssScalar(l.contentSize, 128)) return false;
    if (Object.hasOwn(l, "wideSize") && !isSafeCssScalar(l.wideSize, 128)) return false;
  }

  if (Object.hasOwn(value, "border")) {
    const b = value.border;
    const bools = ["color", "radius", "style", "width"];
    if (!closedRecord(b, [], bools) || !bools.every(k => optionalBool(b, k))) return false;
  }

  if (Object.hasOwn(value, "shadow")) {
    const sh = value.shadow;
    if (!closedRecord(sh, [], ["presets"])) return false;
    if (Object.hasOwn(sh, "presets") && !validatePresetArray(sh.presets, ["slug", "name", "shadow"], [], r => isSafeCssScalar(r.shadow, 2048))) return false;
  }

  if (Object.hasOwn(value, "custom") && !isPlainRecord(value.custom)) {
    return false;
  }

  return true;
}

function validateThemeSettings(value) {
  if (!isPlainRecord(value)) return false;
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
      if (!validProps.has(propName) || !isSafeCssScalar(propVal, 2048)) return false;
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
          if (!isNonEmptyKey(varName) || !validateStyleGroups(groups, false)) return false;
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
export function validateThemeDefinition(theme, { themeDir } = {}) {
  const errors = [];
  const addError = (code, message) => {
    errors.push({ code, message });
  };

  if (!isPlainRecord(theme)) {
    return { ok: false, errors: [{ code: "theme_definition_invalid", message: "Theme definition must be a plain object" }] };
  }

  // 1. Identity, compatibility & closed top-level metadata
  if (!isNonEmptyKey(theme.themeId, 96)) {
    addError("theme_id_invalid", "themeId must be a non-empty kebab-case identifier");
  }
  if (typeof theme.version !== "string" || theme.version.length > 64 || !SEMVER_RE.test(theme.version)) {
    addError("theme_version_invalid", "version must be canonical SemVer M.m.p");
  }
  if (theme.themeApiVersion !== THEME_API_VERSION) {
    addError("theme_api_version_invalid", `themeApiVersion must equal "${THEME_API_VERSION}"`);
  }
  if (
    !Array.isArray(theme.profiles)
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
      && isNonEmptyKey(p.themeId, 96)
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
    !closedRecord(theme.metadata, ["name", "description", "author", "tags"], ["authorUri", "screenshot"])
    || !isLocalizedText(theme.metadata.name)
    || !isLocalizedText(theme.metadata.description)
    || !isSafeText(theme.metadata.author, 200)
    || theme.metadata.author.length === 0
    || (Object.hasOwn(theme.metadata, "authorUri") && !isSafeText(theme.metadata.authorUri, 2048))
    || !Array.isArray(theme.metadata.tags)
    || theme.metadata.tags.length > 64
    || !theme.metadata.tags.every(tag => isNonEmptyKey(tag))
    || new Set(theme.metadata.tags).size !== theme.metadata.tags.length
    || (Object.hasOwn(theme.metadata, "screenshot") && !isSafeAssetPath(theme.metadata.screenshot))
  ) {
    addError("theme_metadata_invalid", "metadata must satisfy closed LocalizedText/author/tags contract");
  }

  // 2. Templates & components
  const templatesValid = isPlainRecord(theme.templates);
  const componentsValid = isPlainRecord(theme.components);
  const templates = templatesValid ? theme.templates : {};
  const components = componentsValid ? theme.components : {};
  if (!templatesValid || !componentsValid) {
    addError("theme_definition_invalid", "templates and components must be plain objects");
  }
  const templateKeys = Object.keys(templates);
  if (templateKeys.length === 0 || templateKeys.length > 512) {
    addError("theme_required_template_missing", "templates must contain between 1 and 512 entries");
  }
  for (const requiredKey of ["front-page", "index", "single", "page"]) {
    if (!Object.hasOwn(templates, requiredKey)) {
      addError("theme_required_template_missing", `templates.${requiredKey} is required`);
    }
  }
  const referencedComponents = new Set();
  for (const [templateKey, componentId] of Object.entries(templates)) {
    if (!isNonEmptyKey(templateKey)) {
      addError("theme_template_key_invalid", `template key "${templateKey}" must be non-empty kebab-case`);
    }
    if (
      typeof componentId !== "string"
      || !isNonEmptyKey(componentId)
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
    if (!isNonEmptyKey(compId) || typeof fn !== "function" || !referencedComponents.has(compId)) {
      addError("theme_component_unused", `component "${compId}" must be a referenced function`);
    }
  }

  if (!Array.isArray(theme.declaredTemplates) || theme.declaredTemplates.length > 128) {
    addError("theme_declared_template_invalid", "declaredTemplates must be an array of at most 128 items");
  } else {
    const seenKeys = new Set();
    for (const entry of theme.declaredTemplates) {
      if (
        !closedRecord(entry, ["key", "title", "postTypes"], ["description"])
        || !isNonEmptyKey(entry.key)
        || seenKeys.has(entry.key)
        || !isLocalizedText(entry.title)
        || (Object.hasOwn(entry, "description") && !isLocalizedText(entry.description))
        || !Array.isArray(entry.postTypes)
        || entry.postTypes.length === 0
        || entry.postTypes.length > 32
        || new Set(entry.postTypes).size !== entry.postTypes.length
      ) {
        addError("theme_declared_template_invalid", `invalid declared template entry: ${String(entry?.key)}`);
        continue;
      }
      seenKeys.add(entry.key);
      for (const pt of entry.postTypes) {
        if (typeof pt !== "string" || !REGISTERED_POST_TYPES_SET.has(pt)) {
          addError("theme_post_type_unregistered", `declared template "${entry.key}" names unregistered PostType "${String(pt)}"`);
        }
      }
      if (!Object.hasOwn(templates, entry.key)) {
        addError("theme_declared_template_unmapped", `declared template "${entry.key}" has no entry in templates map`);
      }
    }
  }

  // Template parts, menu locations, patterns, pattern categories, assets
  if (!Array.isArray(theme.templateParts) || theme.templateParts.length > 256) {
    addError("theme_template_part_invalid", "templateParts must be an array");
  } else {
    const seenParts = new Set();
    for (const part of theme.templateParts) {
      if (
        !closedRecord(part, ["key", "title", "area"])
        || !isNonEmptyKey(part.key)
        || seenParts.has(part.key)
        || !isLocalizedText(part.title)
        || !TEMPLATE_PART_AREAS.has(part.area)
      ) {
        addError("theme_template_part_invalid", `invalid templatePart entry: ${String(part?.key)}`);
        continue;
      }
      seenParts.add(part.key);
      const expectedKey = part.area === "uncategorized" ? `part-${part.key}` : part.key;
      if (!Object.hasOwn(templates, expectedKey)) {
        addError("theme_template_part_unmapped", `templatePart "${part.key}" expects template key "${expectedKey}"`);
      }
    }
  }

  if (!Array.isArray(theme.menuLocations) || theme.menuLocations.length > 64) {
    addError("theme_menu_location_invalid", "menuLocations must be an array");
  } else {
    const seenLocs = new Set();
    for (const loc of theme.menuLocations) {
      if (!closedRecord(loc, ["key", "title"]) || !isNonEmptyKey(loc.key) || seenLocs.has(loc.key) || !isLocalizedText(loc.title)) {
        addError("theme_menu_location_invalid", `invalid menuLocation entry: ${String(loc?.key)}`);
        continue;
      }
      seenLocs.add(loc.key);
    }
  }

  const declaredCategories = new Set();
  if (!Array.isArray(theme.patternCategories) || theme.patternCategories.length > 64) {
    addError("theme_pattern_category_invalid", "patternCategories must be an array");
  } else {
    for (const cat of theme.patternCategories) {
      if (!closedRecord(cat, ["slug", "title"]) || !isNonEmptyKey(cat.slug) || declaredCategories.has(cat.slug) || !isLocalizedText(cat.title)) {
        addError("theme_pattern_category_invalid", `invalid patternCategory: ${String(cat?.slug)}`);
        continue;
      }
      declaredCategories.add(cat.slug);
    }
  }

  if (!Array.isArray(theme.patterns) || theme.patterns.length > 256) {
    addError("theme_pattern_invalid", "patterns must be an array");
  } else {
    const seenPatterns = new Set();
    for (const pat of theme.patterns) {
      if (
        !closedRecord(pat, ["key", "title", "categories", "inserter", "content"], ["description", "postTypes", "blockTypes"])
        || !isNonEmptyKey(pat.key)
        || seenPatterns.has(pat.key)
        || !isLocalizedText(pat.title)
        || (Object.hasOwn(pat, "description") && !isLocalizedText(pat.description))
        || typeof pat.inserter !== "boolean"
        || !Array.isArray(pat.categories)
        || pat.categories.length === 0
        || pat.categories.length > 64
        || new Set(pat.categories).size !== pat.categories.length
        || !pat.categories.every(c => isNonEmptyKey(c) && declaredCategories.has(c))
        || (Object.hasOwn(pat, "postTypes") && (
          !Array.isArray(pat.postTypes) || pat.postTypes.length > 32
          || new Set(pat.postTypes).size !== pat.postTypes.length
          || !pat.postTypes.every(pt => typeof pt === "string" && REGISTERED_POST_TYPES_SET.has(pt))
        ))
        || (Object.hasOwn(pat, "blockTypes") && (
          !Array.isArray(pat.blockTypes) || pat.blockTypes.length > THEME_BLOCK_TYPES.length
          || new Set(pat.blockTypes).size !== pat.blockTypes.length
          || !pat.blockTypes.every(bt => typeof bt === "string" && THEME_BLOCK_TYPES_SET.has(bt))
        ))
        || !Array.isArray(pat.content)
        || pat.content.length > 256
        || !pat.content.every(b => isPlainRecord(b) && THEME_BLOCK_TYPES_SET.has(b.type) && b.version === 1)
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

  if (!Array.isArray(theme.styleVariations) || theme.styleVariations.length > 64) {
    addError("theme_style_variation_invalid", "styleVariations must be an array");
  } else {
    const seenSlugs = new Set();
    for (const variation of theme.styleVariations) {
      if (
        !closedRecord(variation, ["slug", "title"], ["settings", "styles"])
        || !isNonEmptyKey(variation.slug)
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
    } else {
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

  // Render CSS & enforce preset, cascade & CSP checks
  const stylesheet = typeof theme.stylesheet === "string" ? theme.stylesheet : "";
  if (stylesheet.length > 0 && !hasBalancedCssBraces(stylesheet)) {
    addError("theme_css_unbalanced_braces", "stylesheet contains unbalanced { or } braces that could escape @layer wpx-theme");
  }

  const baseDeclared = presetsMap(theme.settings);
  const css = renderThemePresetCss(theme);
  for (const category of ["color", "font-family", "font-size", "spacing"]) {
    for (const [slug] of baseDeclared[category]) {
      if (!css.includes(`var(--wpx--preset--${category}--${slug})`)) {
        addError("theme_preset_unused", `${category} preset "${slug}" is declared in settings but never referenced in CSS`);
      }
    }
  }

  const checkPresetReferences = (settings, styles, scope) => {
    const declared = presetsMap(settings);
    for (const val of collectStyleValues(styles)) {
      if (!val.startsWith("var:preset|")) continue;
      const ref = parseThemePresetReference(val);
      if (!ref) {
        addError("theme_preset_reference_malformed", `${scope}: malformed preset reference "${val}"`);
        continue;
      }
      if (!declared[ref.category].some(([slug]) => slug === ref.slug)) {
        addError("theme_preset_reference_undeclared", `${scope}: preset reference "${val}" is not declared`);
      }
    }
  };
  checkPresetReferences(theme.settings, theme.styles, "base");
  if (Array.isArray(theme.styleVariations)) {
    for (const variation of theme.styleVariations) {
      if (!isPlainRecord(variation) || !isNonEmptyKey(variation.slug)) continue;
      if (Object.hasOwn(variation, "settings") && !isPlainRecord(variation.settings)) continue;
      if (Object.hasOwn(variation, "styles") && !isPlainRecord(variation.styles)) continue;
      try {
        checkPresetReferences(
          mergeThemeSettings(theme.settings, variation.settings),
          mergeThemeStyles(theme.styles, variation.styles),
          `variation:${variation.slug}`,
        );
      } catch {
        addError("theme_style_variation_invalid", `variation "${variation.slug}" has malformed or cyclic structure`);
      }
    }
  }

  const literalLookup = new Map(
    ["color", "gradient", "font-family", "shadow"].flatMap(category =>
      baseDeclared[category].map(([slug, val]) => [val.toLowerCase(), `${category}/${slug}`]),
    ),
  );
  const sheetScan = scanCssDeclarations(stylesheet);
  for (const { prop, val } of sheetScan.decls) {
    if (prop.startsWith("--")) {
      const matchPreset = literalLookup.get(val.toLowerCase());
      if (matchPreset !== undefined) {
        addError("theme_token_literal_copy", `${prop} copies literal of preset "${matchPreset}"; alias its CSS preset variable instead`);
      }
    }
  }

  // 4. Block styles & full CSS cascade / CSP obligations (across BOTH stylesheet & generated CSS)
  const declaredBlockStyleNames = new Set();
  const seenBlockStylePairs = new Set();
  if (!Array.isArray(theme.blockStyles) || theme.blockStyles.length > 256) {
    addError("theme_block_style_type_invalid", "blockStyles must be an array of at most 256 items");
  } else {
    for (const style of theme.blockStyles) {
      if (!closedRecord(style, ["blockType", "name", "title"]) || !THEME_BLOCK_TYPES_SET.has(style.blockType)) {
        addError("theme_block_style_type_invalid", `blockStyle "${String(style?.name)}" uses unknown blockType "${String(style?.blockType)}"`);
        continue;
      }
      if (!isNonEmptyKey(style.name) || !isLocalizedText(style.title)) {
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

  const fullScan = scanCssDeclarations(css);
  if (/@import\b/i.test(fullScan.commentStripped)) {
    addError("theme_css_import_forbidden", "@import cannot appear inside layered Theme stylesheet");
  }
  if (/@charset\b/i.test(fullScan.commentStripped)) {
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
  for (const url of scanCssUrls(css)) {
    if (isDisallowedCssUrl(url)) {
      addError("theme_css_external_url_forbidden", `CSS url("${url}") violates strict same-origin CSP`);
    }
  }

  for (const [, varName] of css.matchAll(/var\(\s*(--[A-Za-z0-9_-]+)/g)) {
    if (!fullScan.customVars.has(varName)) {
      addError("theme_css_unresolved_var", `CSS references undefined custom property "${varName}"`);
    }
  }

  // 5. Optional source directory provenance & boundary checks
  let sourceDigest;
  if (themeDir !== undefined) {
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

function parseCliFlags(argv) {
  const args = new Map();
  let json = false;
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (typeof token !== "string" || !token.startsWith("--")) return null;
    const flag = token.slice(2);
    if (flag === "json") {
      if (json) return null;
      json = true;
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
  return { args, json };
}

function selectThemeExport(mod, exportName) {
  if (exportName !== undefined) {
    return typeof exportName === "string" && Object.hasOwn(mod, exportName) ? mod[exportName] : null;
  }
  if (Object.hasOwn(mod, "defaultTheme") && isPlainRecord(mod.defaultTheme)) return mod.defaultTheme;
  if (Object.hasOwn(mod, "default") && isPlainRecord(mod.default)) return mod.default;
  const candidates = Object.entries(mod).filter(([, val]) => isPlainRecord(val) && typeof val.themeId === "string");
  if (candidates.length === 1) return candidates[0][1];
  return null;
}

export async function runValidateThemeCli(argv, { stdout = process.stdout } = {}) {
  const emit = (payload, exitCode, json) => {
    if (json || !payload.ok) {
      stdout.write(`${JSON.stringify(payload)}\n`);
    } else {
      const s = payload.summary;
      stdout.write(
        `THEME_VALID themeId=${s.themeId} version=${s.version} api=${s.themeApiVersion} templates=${s.templatesCount} digest=${s.sourceDigest ?? "none"}\n`,
      );
    }
    return exitCode;
  };

  try {
    const parsed = parseCliFlags(argv);
    if (!parsed) {
      return emit({ ok: false, errors: [{ code: "cli_arguments_invalid", message: "Usage: wpx-validate-theme --theme <path> [--export <name>] [--theme-dir <dir>] [--json]" }] }, 2, true);
    }
    const { args, json } = parsed;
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

    let mod;
    try {
      mod = await import(pathToFileURL(resolvedThemePath).href);
    } catch (error) {
      return emit({ ok: false, errors: [{ code: "theme_load_failed", message: error instanceof Error ? error.message : "Failed to import theme module" }] }, 1, json);
    }

    const candidate = selectThemeExport(mod, args.get("export"));
    if (!candidate) {
      return emit({ ok: false, errors: [{ code: "theme_export_not_found", message: "Could not locate exported ThemeDefinition" }] }, 1, json);
    }

    const themeDir = args.has("theme-dir") ? path.resolve(args.get("theme-dir")) : path.dirname(resolvedThemePath);
    const result = validateThemeDefinition(candidate, { themeDir });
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
