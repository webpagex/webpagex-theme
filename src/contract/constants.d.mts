export declare const THEME_API_VERSION = "2";
export declare const STATIC_DOCUMENT_PROFILE = "static-document/v1";

export declare const THEME_SLOT_NAMES: readonly ["content", "citations", "disclosure"];
export declare const THEME_RELEASE_DIGEST_PROFILE = "wpx.theme-release.v2";
export declare const THEME_LAYER_ORDER = "@layer wpx-theme, wpx-site;";

export declare const REGISTERED_POST_TYPE_KEYS: readonly ["article", "page", "short-post"];

export declare const THEME_BLOCK_TYPES: readonly [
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
];

export declare const THEME_ELEMENT_NAMES: readonly [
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
];

export declare const THEME_COMPATIBILITY: {
  readonly platformContractVersion: "webpagex-theme-platform/v2";
  readonly publicProjectionSchema: "https://schemas.webpagex.dev/projections/static-site/content-page/v1";
  readonly bodyFormat: "webpagex.blocks.v1";
  readonly publicSiteBuildContract: "static-document/v1";
};

export declare const THEME_STYLE_CSS_PROPERTIES: ReadonlySet<string>;

export declare const THEME_PRESET_CATEGORIES: readonly [
  "color",
  "gradient",
  "font-family",
  "font-size",
  "spacing",
  "shadow",
];
