import type {
  ThemeBlockStyle, ThemeMenuLocation, ThemeMetadata, ThemePattern, ThemePatternBlock, ThemePatternCategory,
  ThemeSettings, ThemeStyles, ThemeStyleVariation, ThemeTemplatePart,
} from "../../contract/theme-api.ts";
import { colorPresets, tokens } from "./tokens.ts";

const text = (value: string) => ({ default: value });
const inline = (value: string) => [{ type: "text" as const, value }];
const paragraph = (value: string, style?: string) => ({
  type: "core/paragraph" as const, version: 1 as const, content: inline(value), ...(style ? { style } : {}),
});
const heading = (value: string, level: 2 | 3 = 2, style?: string) => ({
  type: "core/heading" as const, version: 1 as const, level, content: inline(value), ...(style ? { style } : {}),
});
const group = (style: string, children: readonly ThemePatternBlock[]) => ({ type: "core/group" as const, version: 1 as const, style, children });

export const defaultMetadata: ThemeMetadata = {
  name: text("Default"),
  description: text("A flexible corporate and editorial Theme for marketing sites, product Pages, and stories."),
  author: "WebpageX",
  tags: ["blog", "business", "portfolio", "full-site-editing"],
};

export const defaultSettings: ThemeSettings = {
  color: {
    palette: colorPresets.map(([slug, name, token]) => ({ slug, name: text(name), color: tokens.color[token] })),
    custom: true,
    background: true,
    text: true,
    link: true,
    heading: true,
    button: true,
  },
  typography: {
    fontFamilies: [
      { slug: "sans", name: text("Sans serif"), fontFamily: tokens.font.sans },
      { slug: "mono", name: text("Monospace"), fontFamily: tokens.font.mono },
    ],
    fontSizes: Object.entries(tokens.size).map(([slug, size]) => ({ slug, name: text(slug === "xl" ? "Extra large" : slug.toUpperCase()), size })),
    fluid: true,
    customFontSize: true,
    lineHeight: true,
    letterSpacing: true,
    fontWeight: true,
    fontStyle: true,
    textTransform: true,
  },
  spacing: {
    spacingSizes: Object.entries(tokens.space).map(([slug, size]) => ({ slug, name: text(slug.toUpperCase()), size })),
    units: ["px", "rem", "em", "%", "vw", "vh"],
    padding: true,
    margin: true,
    blockGap: true,
  },
  layout: { contentSize: tokens.measure.reading, wideSize: tokens.measure.page },
  border: { color: true, radius: true, style: true, width: true },
  shadow: { presets: [{ slug: "menu", name: text("Menu"), shadow: tokens.shadow.menu }] },
  custom: {
    shape: tokens.shape,
    measure: tokens.measure,
  },
};

export const defaultStyles: ThemeStyles = {
  root: {
    color: { text: "var:preset|color|ink", background: "var:preset|color|canvas" },
    typography: { fontFamily: "var:preset|font-family|sans", fontSize: "var:preset|font-size|body", lineHeight: "1.5" },
    spacing: { blockGap: "var:preset|spacing|md" },
  },
  // Generated rules sit before the stylesheet in the same layer, so these
  // describe Default's existing defaults rather than add a second look.
  elements: {
    heading: { typography: { fontFamily: "var:preset|font-family|sans", fontWeight: "400" } },
  },
  blocks: {
    "core/heading": {
      typography: { fontFamily: "var:preset|font-family|sans" },
      variations: {
        "section-heading": { typography: { fontSize: "var:preset|font-size|m", letterSpacing: "-0.01em" } },
      },
    },
    "core/group": {
      variations: {
        "feature-tile": { spacing: { padding: tokens.component.cardInset }, color: { background: "var:preset|color|surface" } },
        "linked-tile": { spacing: { padding: tokens.component.cardInset }, color: { background: "var:preset|color|surface" } },
        "illustrated-tile": { spacing: { padding: tokens.component.cardInset }, color: { background: "var:preset|color|canvas" } },
        "figures-band": { spacing: { padding: "2rem 0" }, color: { background: "transparent" }, border: { width: "0", radius: "0" } },
        "image-story": { spacing: { padding: "0" }, color: { background: "transparent" }, border: { width: "0", radius: "0" } },
        "closing-band": { spacing: { padding: "clamp(2rem, 5vw, 5rem)" }, color: { background: "var:preset|color|accent-surface" }, border: { width: "0" } },
        "resource-tile": { spacing: { padding: "0 0 0 0" }, color: { background: "transparent" }, border: { width: "0", radius: "0" } },
        "showcase-tile": { spacing: { padding: tokens.component.cardInset }, color: { background: "var:preset|color|accent-surface" } },
        "setup-card": { spacing: { padding: "0" }, color: { background: "var:preset|color|surface" } },
        "structured-panel": { spacing: { padding: "0" }, color: { background: "transparent" }, border: { width: "0" } },
      },
    },
  },
};

export const defaultStyleVariations: readonly ThemeStyleVariation[] = [
  {
    slug: "high-contrast",
    title: text("High contrast"),
    settings: {
      color: {
        palette: [
          { slug: "canvas", name: text("Canvas"), color: "#ffffff" },
          { slug: "surface", name: text("Surface"), color: "#f0f0ef" },
          { slug: "ink", name: text("Ink"), color: "#000000" },
          { slug: "muted", name: text("Muted"), color: "#2b2b2b" },
          { slug: "border", name: text("Border"), color: "#6b6b68" },
          { slug: "brand", name: text("Brand"), color: "#c83c05" },
        ],
      },
    },
    styles: { root: { color: { text: "var:preset|color|ink", background: "var:preset|color|canvas" } } },
  },
];

export const defaultTemplateParts: readonly ThemeTemplatePart[] = [
  { key: "header", title: text("Header"), area: "header" },
  { key: "footer", title: text("Footer"), area: "footer" },
  { key: "menu", title: text("Menu"), area: "uncategorized" },
  { key: "entry-list", title: text("Entry list"), area: "uncategorized" },
  { key: "entry-list-section", title: text("Entry list under a section heading"), area: "uncategorized" },
  { key: "pagination", title: text("Pagination"), area: "uncategorized" },
];

export const defaultMenuLocations: readonly ThemeMenuLocation[] = [
  { key: "primary", title: text("Primary navigation") },
];

export const defaultPatternCategories: readonly ThemePatternCategory[] = [
  { slug: "marketing", title: text("Marketing") },
  { slug: "content", title: text("Content") },
  { slug: "call-to-action", title: text("Call to action") },
];

export const defaultPatterns: readonly ThemePattern[] = [
  {
    key: "section-introduction", title: text("Section introduction"),
    description: text("A section heading with a short introductory paragraph."),
    categories: ["marketing", "content"], inserter: true,
    content: [heading("Section heading", 2, "section-heading"), paragraph("Introduce the section and explain why it matters.")],
  },
  {
    key: "feature-tile", title: text("Feature tile"),
    description: text("A compact heading and description card."),
    categories: ["marketing"], inserter: true,
    content: [group("feature-tile", [heading("Feature heading", 3), paragraph("Describe the feature and the value it provides.")])],
  },
  {
    key: "linked-feature-tile", title: text("Linked feature tile"),
    description: text("A feature card whose heading links to more detail."),
    categories: ["marketing"], inserter: true,
    content: [group("linked-tile", [
      { type: "core/heading", version: 1, level: 3, content: [{ type: "link", href: "https://example.com/feature/", text: "Feature heading" }] },
      paragraph("Describe the destination and give readers a reason to continue."),
    ])],
  },
  {
    key: "figures-band", title: text("Figures band"),
    description: text("A full-width band of compact value and caption pairs."),
    categories: ["marketing"], inserter: true,
    content: [group("figures-band", [
      group("figures-band", [heading("One", 3), paragraph("First supporting detail.")]),
      group("figures-band", [heading("Two", 3), paragraph("Second supporting detail.")]),
      group("figures-band", [heading("Three", 3), paragraph("Third supporting detail.")]),
      group("figures-band", [heading("Four", 3), paragraph("Fourth supporting detail.")]),
    ])],
  },
  {
    key: "closing-band", title: text("Closing call to action"),
    description: text("A prominent closing heading, supporting copy, and action."),
    categories: ["call-to-action", "marketing"], inserter: true,
    content: [group("closing-band", [
      heading("Ready to continue?"),
      paragraph("Summarize the next step and what readers can expect."),
      { type: "core/paragraph", version: 1, content: [{ type: "link", href: "https://example.com/start/", text: "Get started" }] },
    ])],
  },
  {
    key: "steps", title: text("Numbered steps"),
    description: text("An ordered sequence for a process or checklist."),
    categories: ["content"], inserter: true,
    content: [{
      type: "core/list", version: 1, ordered: true,
      items: [
        { content: [{ type: "text", value: "First step", bold: true }, { type: "text", value: " Explain the first action." }] },
        { content: [{ type: "text", value: "Second step", bold: true }, { type: "text", value: " Explain the next action." }] },
      ],
    }],
  },
  {
    key: "structured-panel", title: text("Structured panel"),
    description: text("A heading and introduction beside a code sample."),
    categories: ["content"], inserter: true,
    content: [group("structured-panel", [
      heading("Technical detail"),
      paragraph("Explain the example and when to use it."),
      { type: "core/code", version: 1, language: "sh", code: "pnpm install" },
    ])],
  },
];

export const defaultBlockStyles: readonly ThemeBlockStyle[] = [
  { blockType: "core/heading", name: "section-heading", title: text("Section heading") },
  { blockType: "core/group", name: "feature-tile", title: text("Feature tile") },
  { blockType: "core/group", name: "linked-tile", title: text("Linked tile") },
  { blockType: "core/group", name: "illustrated-tile", title: text("Illustrated tile") },
  { blockType: "core/group", name: "figures-band", title: text("Figures band") },
  { blockType: "core/group", name: "image-story", title: text("Image story") },
  { blockType: "core/group", name: "closing-band", title: text("Closing band") },
  { blockType: "core/group", name: "resource-tile", title: text("Resource tile") },
  { blockType: "core/group", name: "showcase-tile", title: text("Showcase tile") },
  { blockType: "core/group", name: "setup-card", title: text("Setup card") },
  { blockType: "core/group", name: "structured-panel", title: text("Structured panel") },
  { blockType: "core/image", name: "lead-image", title: text("Lead image") },
];
