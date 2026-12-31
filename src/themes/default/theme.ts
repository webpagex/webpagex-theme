// Default serves corporate marketing sites with a campaign homepage,
// product and solution Pages, and a news area. This is its closed template map.
import type { ThemeDefinition } from "../../contract/theme-api.ts";
import { EntryList, SectionEntryList } from "./parts/entry-list.ts";
import { Footer } from "./parts/footer.ts";
import { Header } from "./parts/header.ts";
import { Menu } from "./parts/menu.ts";
import { Pagination } from "./parts/pagination.ts";
import { stylesheet } from "./stylesheet.ts";
import {
  defaultBlockStyles, defaultMenuLocations, defaultMetadata, defaultPatternCategories, defaultPatterns,
  defaultSettings, defaultStyles, defaultStyleVariations, defaultTemplateParts,
} from "./design.ts";
import { Archive } from "./templates/archive.ts";
import { FrontPage } from "./templates/front-page.ts";
import { Index } from "./templates/index.ts";
import { FeaturePage, Page, ResourcePage, ShortPost, ShowcasePage, Single, SolutionPage, SpotlightPage, StoryPage, TechnicalPage } from "./templates/singular.ts";

export const defaultTheme: ThemeDefinition = {
  themeId: "default",
  version: "3.1.6",
  themeApiVersion: "2",
  compatibility: {
    platformContractVersion: "webpagex-theme-platform/v2",
    publicProjectionSchema: "https://schemas.webpagex.dev/projections/static-site/content-page/v1",
    bodyFormat: "webpagex.blocks.v1",
    publicSiteBuildContract: "static-document/v1",
  },
  parent: null,
  metadata: defaultMetadata,
  settings: defaultSettings,
  styles: defaultStyles,
  styleVariations: defaultStyleVariations,
  templateParts: defaultTemplateParts,
  menuLocations: defaultMenuLocations,
  patterns: defaultPatterns,
  patternCategories: defaultPatternCategories,
  blockStyles: defaultBlockStyles,
  assets: {},
  declaredTemplates: [
    { key: "feature-page", title: { default: "Feature page" }, description: { default: "A product introduction with a capability strip." }, postTypes: ["page"] },
    { key: "spotlight-page", title: { default: "Spotlight page" }, description: { default: "An asymmetric spotlight layout for a focused story." }, postTypes: ["page"] },
    { key: "technical-page", title: { default: "Technical page" }, description: { default: "A technical introduction with a command-led opening." }, postTypes: ["page"] },
    { key: "story-page", title: { default: "Story page" }, description: { default: "A narrative Page with an asymmetric lead image." }, postTypes: ["page"] },
    { key: "solution-page", title: { default: "Solution page" }, description: { default: "A solution Page with an optional split hero image." }, postTypes: ["page"] },
    { key: "resource-page", title: { default: "Resource page" }, description: { default: "A compact directory of resources and links." }, postTypes: ["page"] },
    { key: "showcase-page", title: { default: "Showcase page" }, description: { default: "A gallery-like Page for illustrated choices." }, postTypes: ["page"] },
  ],
  profiles: ["static-document/v1"],
  templates: {
    // Templates, most generic last in the hierarchy.
    "front-page": "front-page",
    "index": "index",
    "archive": "archive",
    "singular": "single",
    "single": "single",
    "single-short-post": "short-post",
    "page": "page",
    "feature-page": "feature-page",
    "spotlight-page": "spotlight-page",
    "technical-page": "technical-page",
    "story-page": "story-page",
    "solution-page": "solution-page",
    "resource-page": "resource-page",
    "showcase-page": "showcase-page",
    // Layout slots and template parts.
    "header": "header",
    "footer": "footer",
    "part-menu": "menu",
    "part-entry-list": "entry-list",
    "part-entry-list-section": "entry-list-section",
    "part-pagination": "pagination",
  },
  components: {
    "front-page": FrontPage,
    "index": Index,
    "archive": Archive,
    "single": Single,
    "short-post": ShortPost,
    "page": Page,
    "feature-page": FeaturePage,
    "spotlight-page": SpotlightPage,
    "technical-page": TechnicalPage,
    "story-page": StoryPage,
    "solution-page": SolutionPage,
    "resource-page": ResourcePage,
    "showcase-page": ShowcasePage,
    "header": Header,
    "footer": Footer,
    "menu": Menu,
    "entry-list": EntryList,
    "entry-list-section": SectionEntryList,
    "pagination": Pagination,
  },
  stylesheet,
};
