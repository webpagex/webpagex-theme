// Standalone public Theme API v2 runtime constants (ADR-0047, ADR-0059 D1).
// Zero imports so both validators and compiled consumers inside `node_modules/`
// can load these constants without TypeScript type-stripping.

export const THEME_API_VERSION = "2";
export const STATIC_DOCUMENT_PROFILE = "static-document/v1";

export const THEME_SLOT_NAMES = Object.freeze(["content", "citations", "disclosure"]);
export const THEME_RELEASE_DIGEST_PROFILE = "wpx.theme-release.v2";
export const THEME_LAYER_ORDER = "@layer wpx-theme, wpx-site;";

/** Registered PostType keys pinned by `contracts/common/v1/post-type-key.schema.json`. */
export const REGISTERED_POST_TYPE_KEYS = Object.freeze(["article", "page", "short-post"]);

export const THEME_BLOCK_TYPES = Object.freeze([
  "core/paragraph",
  "core/heading",
  "core/list",
  "core/quote",
  "core/code",
  "core/image",
  "core/table",
  "core/separator",
  "core/group",
  "core/hero",
  "core/cta",
  "core/columns",
  "core/card-grid",
  "core/callout",
  "core/embed",
]);

export const THEME_ELEMENT_NAMES = Object.freeze([
  "link",
  "heading",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "button",
  "caption",
  "cite",
]);

export const THEME_COMPATIBILITY = Object.freeze({
  platformContractVersion: "webpagex-theme-platform/v2",
  publicProjectionSchema: "https://schemas.webpagex.dev/projections/static-site/content-page/v1",
  bodyFormat: "webpagex.blocks.v1",
  publicSiteBuildContract: "static-document/v1",
});

const STYLE_CSS_PROPERTIES_SET = new Set([
  "color",
  "background-color",
  "background-image",
  "font-family",
  "font-size",
  "font-weight",
  "font-style",
  "line-height",
  "letter-spacing",
  "text-transform",
  "padding",
  "margin",
  "gap",
  "border-color",
  "border-radius",
  "border-style",
  "border-width",
  "box-shadow",
]);

export const THEME_STYLE_CSS_PROPERTIES = Object.freeze({
  has: value => STYLE_CSS_PROPERTIES_SET.has(value),
  get size() {
    return STYLE_CSS_PROPERTIES_SET.size;
  },
  values: () => STYLE_CSS_PROPERTIES_SET.values(),
  keys: () => STYLE_CSS_PROPERTIES_SET.keys(),
  entries: () => STYLE_CSS_PROPERTIES_SET.entries(),
  forEach: (callbackFn, thisArg) => STYLE_CSS_PROPERTIES_SET.forEach((v, k) => callbackFn.call(thisArg, v, k, THEME_STYLE_CSS_PROPERTIES)),
  [Symbol.iterator]: () => STYLE_CSS_PROPERTIES_SET[Symbol.iterator](),
});

export const THEME_PRESET_CATEGORIES = Object.freeze([
  "color",
  "gradient",
  "font-family",
  "font-size",
  "spacing",
  "shadow",
]);
