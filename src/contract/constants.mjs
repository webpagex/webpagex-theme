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

export const THEME_STYLE_CSS_PROPERTIES = new Set([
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

export const THEME_PRESET_CATEGORIES = Object.freeze([
  "color",
  "gradient",
  "font-family",
  "font-size",
  "spacing",
  "shadow",
]);
