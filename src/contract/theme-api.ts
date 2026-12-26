// Standalone public Theme API v2 contract for external official Themes
// (ADR-0047, ADR-0059 D1, PCV 1.0.0).
// Theme modules may import this file as types only; they receive no Core
// value, port, or helper. Everything a Theme can render arrives in the frozen
// `ThemeRenderModel`, and Core-owned evidence arrives in opaque slots.

import type {
  REGISTERED_POST_TYPE_KEYS,
  THEME_API_VERSION,
  THEME_BLOCK_TYPES,
  THEME_ELEMENT_NAMES,
  THEME_PRESET_CATEGORIES,
  THEME_SLOT_NAMES,
} from "./constants.mjs";

export {
  REGISTERED_POST_TYPE_KEYS,
  STATIC_DOCUMENT_PROFILE,
  THEME_API_VERSION,
  THEME_BLOCK_TYPES,
  THEME_COMPATIBILITY,
  THEME_ELEMENT_NAMES,
  THEME_LAYER_ORDER,
  THEME_PRESET_CATEGORIES,
  THEME_RELEASE_DIGEST_PROFILE,
  THEME_SLOT_NAMES,
  THEME_STYLE_CSS_PROPERTIES,
} from "./constants.mjs";

export type ThemeRendererProfile = "static-document/v1";
export type ThemeSlotName = (typeof THEME_SLOT_NAMES)[number];
export type ThemePostTypeKey = (typeof REGISTERED_POST_TYPE_KEYS)[number];
export type CoreBlockType = (typeof THEME_BLOCK_TYPES)[number];
export type ThemeElementName = (typeof THEME_ELEMENT_NAMES)[number];
export type ThemePresetCategory = (typeof THEME_PRESET_CATEGORIES)[number];

export interface DigestRef {
  readonly profile: string;
  readonly algorithm: string;
  readonly digest: string;
}

export interface ThemeReleaseReference {
  readonly themeId: string;
  readonly version: string;
  readonly releaseDigest: DigestRef;
}

export interface LocalizedText {
  readonly default: string;
  readonly [locale: string]: string;
}

export type ThemeAssetPath = string;
export type ThemeAssets = Readonly<Record<ThemeAssetPath, Uint8Array>>;

export interface ThemeMetadata {
  readonly name: LocalizedText;
  readonly description: LocalizedText;
  readonly author: string;
  readonly authorUri?: string;
  readonly tags: readonly string[];
  readonly screenshot?: ThemeAssetPath;
}

export interface ThemeColorPreset {
  readonly slug: string;
  readonly name: LocalizedText;
  readonly color: string;
}

export interface ThemeGradientPreset {
  readonly slug: string;
  readonly name: LocalizedText;
  readonly gradient: string;
}

export interface ThemeFontFace {
  readonly fontFamily: string;
  readonly fontWeight: string;
  readonly fontStyle: string;
  readonly src: readonly ThemeAssetPath[];
  /** CSS Fonts 4 `<urange>` list, so a subset loads only for the glyphs a page uses. */
  readonly unicodeRange?: string;
}

export interface ThemeFontFamilyPreset {
  readonly slug: string;
  readonly name: LocalizedText;
  readonly fontFamily: string;
  readonly fontFace?: readonly ThemeFontFace[];
}

export interface ThemeFontSizePreset {
  readonly slug: string;
  readonly name: LocalizedText;
  readonly size: string;
  readonly fluid?: false | { readonly min: string; readonly max: string };
}

export interface ThemeSpacingSizePreset {
  readonly slug: string;
  readonly name: LocalizedText;
  readonly size: string;
}

export interface ThemeShadowPreset {
  readonly slug: string;
  readonly name: LocalizedText;
  readonly shadow: string;
}

export interface ThemeColorSettings {
  readonly palette?: readonly ThemeColorPreset[];
  readonly gradients?: readonly ThemeGradientPreset[];
  readonly custom?: boolean;
  readonly customGradient?: boolean;
  readonly background?: boolean;
  readonly text?: boolean;
  readonly link?: boolean;
  readonly heading?: boolean;
  readonly button?: boolean;
}

export interface ThemeTypographySettings {
  readonly fontFamilies?: readonly ThemeFontFamilyPreset[];
  readonly fontSizes?: readonly ThemeFontSizePreset[];
  readonly fluid?: boolean;
  readonly customFontSize?: boolean;
  readonly lineHeight?: boolean;
  readonly letterSpacing?: boolean;
  readonly fontWeight?: boolean;
  readonly fontStyle?: boolean;
  readonly textTransform?: boolean;
}

export interface ThemeSpacingSettings {
  readonly spacingSizes?: readonly ThemeSpacingSizePreset[];
  readonly units?: readonly string[];
  readonly padding?: boolean;
  readonly margin?: boolean;
  readonly blockGap?: boolean;
}

export interface ThemeLayoutSettings {
  readonly contentSize?: string;
  readonly wideSize?: string;
}

export interface ThemeBorderSettings {
  readonly color?: boolean;
  readonly radius?: boolean;
  readonly style?: boolean;
  readonly width?: boolean;
}

export interface ThemeShadowSettings {
  readonly presets?: readonly ThemeShadowPreset[];
}

export interface ThemeDesignSettings {
  readonly color?: ThemeColorSettings;
  readonly typography?: ThemeTypographySettings;
  readonly spacing?: ThemeSpacingSettings;
  readonly layout?: ThemeLayoutSettings;
  readonly border?: ThemeBorderSettings;
  readonly shadow?: ThemeShadowSettings;
  readonly custom?: Readonly<Record<string, unknown>>;
}

export interface ThemeSettings extends ThemeDesignSettings {
  readonly blocks?: Readonly<Partial<Record<CoreBlockType, ThemeDesignSettings>>>;
}

export type ThemeStyleValue = string;

export interface ThemeStyleGroups {
  readonly color?: { readonly text?: ThemeStyleValue; readonly background?: ThemeStyleValue; readonly gradient?: ThemeStyleValue };
  readonly typography?: {
    readonly fontFamily?: ThemeStyleValue;
    readonly fontSize?: ThemeStyleValue;
    readonly fontWeight?: ThemeStyleValue;
    readonly fontStyle?: ThemeStyleValue;
    readonly lineHeight?: ThemeStyleValue;
    readonly letterSpacing?: ThemeStyleValue;
    readonly textTransform?: ThemeStyleValue;
  };
  readonly spacing?: { readonly padding?: ThemeStyleValue; readonly margin?: ThemeStyleValue; readonly blockGap?: ThemeStyleValue };
  readonly border?: { readonly color?: ThemeStyleValue; readonly radius?: ThemeStyleValue; readonly style?: ThemeStyleValue; readonly width?: ThemeStyleValue };
  readonly shadow?: { readonly shadow?: ThemeStyleValue };
}

export interface ThemeElementStyles extends ThemeStyleGroups {
  readonly ":hover"?: ThemeStyleGroups;
  readonly ":focus-visible"?: ThemeStyleGroups;
  readonly ":active"?: ThemeStyleGroups;
}

export interface ThemeBlockStyleDeclaration extends ThemeStyleGroups {
  readonly variations?: Readonly<Record<string, ThemeStyleGroups>>;
}

export interface ThemeStyles {
  readonly root?: ThemeStyleGroups;
  readonly elements?: Readonly<Partial<Record<ThemeElementName, ThemeElementStyles>>>;
  readonly blocks?: Readonly<Partial<Record<CoreBlockType, ThemeBlockStyleDeclaration>>>;
}

export interface ThemeStyleVariation {
  readonly slug: string;
  readonly title: LocalizedText;
  readonly settings?: ThemeSettings;
  readonly styles?: ThemeStyles;
}

export interface ThemeTemplatePart {
  readonly key: string;
  readonly title: LocalizedText;
  readonly area: "header" | "footer" | "sidebar" | "uncategorized";
}

export interface ThemeMenuLocation {
  readonly key: string;
  readonly title: LocalizedText;
}

export interface ThemePatternBlock {
  readonly type: CoreBlockType;
  readonly version: 1;
  readonly style?: string;
  readonly [key: string]: unknown;
}

export interface ThemePattern {
  readonly key: string;
  readonly title: LocalizedText;
  readonly description?: LocalizedText;
  readonly categories: readonly string[];
  readonly postTypes?: readonly ThemePostTypeKey[];
  readonly blockTypes?: readonly CoreBlockType[];
  readonly inserter: boolean;
  readonly content: readonly ThemePatternBlock[];
}

export interface ThemePatternCategory {
  readonly slug: string;
  readonly title: LocalizedText;
}

export interface ThemeBlockStyle {
  readonly blockType: CoreBlockType;
  readonly name: string;
  readonly title: LocalizedText;
}

export interface SingularTemplateContext {
  readonly postType: string;
  readonly slug: string;
  readonly id: string;
  readonly templateKey?: string;
}

export interface PageTemplateContext extends SingularTemplateContext {
  readonly pageSlugPath?: readonly string[] | null;
}

export type ThemeRouteContext =
  | { readonly kind: "front-page"; readonly page?: PageTemplateContext }
  | { readonly kind: "home" | "search" | "date" | "archive" | "index" }
  | { readonly kind: "single"; readonly content: SingularTemplateContext }
  | { readonly kind: "page" | "privacy-policy"; readonly content: PageTemplateContext }
  | { readonly kind: "post-type-archive"; readonly postType: string }
  | { readonly kind: "taxonomy"; readonly taxonomy: string; readonly slug: string }
  | { readonly kind: "category" | "tag"; readonly slug: string; readonly id: string }
  | { readonly kind: "author"; readonly nicename: string; readonly id?: string }
  | { readonly kind: "attachment"; readonly mimeType: string; readonly content: SingularTemplateContext }
  | { readonly kind: "embed"; readonly format: string; readonly content: SingularTemplateContext }
  | { readonly kind: "404" | "410" | "redirect" };

export interface DeclaredTemplate {
  readonly key: string;
  readonly title: LocalizedText;
  readonly description?: LocalizedText;
  readonly postTypes: readonly ThemePostTypeKey[];
}

/** Opaque presentation node. Under `wpx.react-tsx/1` this is a React node. */
export type ThemeNode = unknown;

export interface ThemeSite {
  readonly name: string;
  readonly tagline: string | null;
  readonly logo: ThemeCover | null;
  readonly locale: string;
  readonly homePath: string;
  readonly feedPath: string | null;
  readonly postsPath?: string;
  readonly searchPath?: string;
}

export interface ThemeMenuItem {
  readonly primaryAction?: boolean;
  readonly label: string;
  readonly href: string;
  readonly current: boolean;
  readonly children: readonly ThemeMenuItem[];
}

export interface ThemeTerm {
  readonly kind: "category" | "tag";
  readonly name: string;
  readonly path: string | null;
}

export interface ThemeEntry {
  readonly title: string;
  readonly path: string;
  readonly publishedAt: string;
  /** The day of `publishedAt` in the Site's time zone and date format, ready to show. */
  readonly publishedOn?: string;
  readonly excerpt: string | null;
  readonly author?: ThemeByline;
  readonly cover?: ThemeCover;
}

export interface ThemeByline {
  readonly name: string;
  readonly path: string | null;
}

export interface ThemeCover {
  readonly src: string;
  readonly alt: string;
  readonly width: number;
  readonly height: number;
}

export interface ThemePagination {
  readonly page: number;
  readonly totalPages: number;
  readonly previousPath: string | null;
  readonly nextPath: string | null;
}

export interface ThemeSingularView {
  readonly kind: "singular";
  readonly postType: ThemePostTypeKey;
  readonly title: string;
  readonly excerpt: string | null;
  readonly publishedAt: string;
  /** The day of `publishedAt` in the Site's time zone and date format, ready to show. */
  readonly publishedOn?: string;
  readonly terms: readonly ThemeTerm[];
  readonly contentDigest: string;
  readonly author?: ThemeByline;
}

export interface ThemeListView {
  readonly kind: "list";
  readonly heading: string;
  /** A Category or Tag archive's description, as its newest entry was published with it; absent when blank. */
  readonly description?: string;
  readonly archive: "category" | "tag" | "author" | "date" | null;
  readonly entries: readonly ThemeEntry[];
  readonly pagination: ThemePagination;
  readonly topics?: readonly ThemeTerm[];
}

export interface ThemeRenderModel {
  readonly apiVersion: typeof THEME_API_VERSION;
  readonly mode: "published" | "preview";
  readonly site: ThemeSite;
  readonly menus: Readonly<Record<string, readonly ThemeMenuItem[]>>;
  readonly design: {
    readonly variation: string | null;
    readonly settings: ThemeSettings;
  };
  readonly route: ThemeRouteContext;
  readonly view: ThemeSingularView | ThemeListView;
}

export interface ThemeComponentProps {
  readonly model: ThemeRenderModel;
  readonly slots: Readonly<Record<ThemeSlotName, ThemeNode>>;
  part(name: string, variant?: string): ThemeNode;
}

export type ThemeComponent = (props: ThemeComponentProps) => ThemeNode;

export interface ThemeCompatibility {
  readonly platformContractVersion: string;
  readonly publicProjectionSchema: string;
  readonly bodyFormat: string;
  readonly publicSiteBuildContract: string;
}

export interface ThemeDefinition {
  readonly themeId: string;
  readonly version: string;
  readonly themeApiVersion: typeof THEME_API_VERSION;
  readonly compatibility: ThemeCompatibility;
  readonly parent: ThemeReleaseReference | null;
  readonly profiles: readonly ThemeRendererProfile[];
  readonly metadata: ThemeMetadata;
  readonly settings: ThemeSettings;
  readonly styles: ThemeStyles;
  readonly styleVariations: readonly ThemeStyleVariation[];
  readonly declaredTemplates: readonly DeclaredTemplate[];
  readonly templateParts: readonly ThemeTemplatePart[];
  readonly menuLocations: readonly ThemeMenuLocation[];
  readonly patterns: readonly ThemePattern[];
  readonly patternCategories: readonly ThemePatternCategory[];
  readonly blockStyles: readonly ThemeBlockStyle[];
  readonly assets: ThemeAssets;
  readonly templates: Readonly<Record<string, string>>;
  readonly components: Readonly<Record<string, ThemeComponent>>;
  readonly stylesheet: string;
}
