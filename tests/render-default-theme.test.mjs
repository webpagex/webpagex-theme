import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { defaultTheme } from "../src/themes/default/theme.ts";
import { defaultStyleVariations } from "../src/themes/default/design.ts";
import { tokens } from "../src/themes/default/tokens.ts";

function freezeDeep(value) {
  if (value === null || typeof value !== "object") return value;
  for (const entry of Object.values(value)) freezeDeep(entry);
  return Object.freeze(value);
}

function makeModel({
  locale = "en-US",
  withLogo = false,
  route,
  view,
}) {
  return freezeDeep({
    apiVersion: "2",
    mode: "published",
    site: {
      name: "Acme Cloud",
      tagline: "Composable sites built safely.",
      logo: withLogo ? { src: "/_media/logo.svg", alt: "Acme Cloud", width: 120, height: 32 } : null,
      locale,
      homePath: "/",
      feedPath: "/feed.xml",
      postsPath: "/news/",
      searchPath: "/search",
    },
    menus: {
      primary: [
        { label: "Platform", href: "/platform/", current: false, children: [] },
        { label: "Docs", href: "/docs/", current: false, children: [] },
        { primaryAction: true, label: "Get started", href: "/start/", current: false, children: [] },
      ],
    },
    design: {
      variation: null,
      settings: defaultTheme.settings,
    },
    route,
    view,
  });
}

function renderTemplate(templateKey, model) {
  const componentId = defaultTheme.templates[templateKey];
  assert.ok(componentId, `Missing template mapping for ${templateKey}`);
  const Component = defaultTheme.components[componentId];
  assert.equal(typeof Component, "function");

  const slots = Object.freeze({
    content: createElement("div", { "data-slot": "content" }, "CANONICAL_CONTENT_SLOT"),
    citations: createElement("section", { "data-slot": "citations" }, "CANONICAL_CITATIONS_SLOT"),
    disclosure: createElement("aside", { "data-slot": "disclosure" }, "CANONICAL_DISCLOSURE_SLOT"),
  });

  const part = (name, variant) => {
    const partId =
      (variant ? defaultTheme.templates[`part-${name}-${variant}`] ?? defaultTheme.templates[`${name}-${variant}`] : undefined) ??
      defaultTheme.templates[`part-${name}`] ??
      defaultTheme.templates[name];
    const PartComponent = partId ? defaultTheme.components[partId] : undefined;
    if (!PartComponent) return null;
    return createElement(PartComponent, { model, slots, part, ...(variant ? { variant } : {}) });
  };

  return renderToStaticMarkup(createElement(Component, { model, slots, part }));
}

function assertScriptlessAndEscaped(html, label) {
  assert.doesNotMatch(html, /<script\b/i, `${label}: must emit zero script tags`);
  assert.doesNotMatch(html, /\son[a-z]+\s*=/i, `${label}: must emit zero inline event handlers`);
}

test("all 11 singular templates render Core content, citations, and disclosure slots without scripts", () => {
  const pageTemplates = [
    "page",
    "feature-page",
    "spotlight-page",
    "technical-page",
    "story-page",
    "solution-page",
    "resource-page",
    "showcase-page",
  ];

  const baseSingular = (postType, templateKey) => ({
    kind: "singular",
    postType,
    title: `Heading for ${templateKey ?? postType}`,
    excerpt: "Short summary paragraph.",
    publishedAt: "2026-12-10T08:00:00Z",
    terms: [
      { kind: "category", name: "Engineering", path: "/category/engineering/" },
      { kind: "tag", name: "Release", path: "/tag/release/" },
    ],
    contentDigest: "sha256:test",
    author: { name: "Ada Lovelace", path: "/author/ada/" },
  });

  // Front-page with singular view
  const frontHtml = renderTemplate(
    "front-page",
    makeModel({
      route: { kind: "front-page", page: { postType: "page", slug: "home", id: "id-home" } },
      view: baseSingular("page", "front-page"),
    }),
  );
  assert.match(frontHtml, /CANONICAL_CONTENT_SLOT/);
  assert.match(frontHtml, /CANONICAL_CITATIONS_SLOT/);
  assert.match(frontHtml, /CANONICAL_DISCLOSURE_SLOT/);
  assert.match(frontHtml, /href="\/start\/"/);
  assertScriptlessAndEscaped(frontHtml, "front-page-singular");

  // All 8 Page templates
  for (const key of pageTemplates) {
    const html = renderTemplate(
      key,
      makeModel({
        route: { kind: "page", content: { postType: "page", slug: key, id: `id-${key}`, templateKey: key } },
        view: baseSingular("page", key),
      }),
    );
    assert.match(html, /CANONICAL_CONTENT_SLOT/, key);
    assert.match(html, /CANONICAL_CITATIONS_SLOT/, key);
    assert.match(html, /CANONICAL_DISCLOSURE_SLOT/, key);
    assertScriptlessAndEscaped(html, key);
  }

  // Single Article & ShortPost
  for (const [tmpl, postType] of [["single", "article"], ["single-short-post", "short-post"]]) {
    const html = renderTemplate(
      tmpl,
      makeModel({
        route: { kind: "single", content: { postType, slug: "post-1", id: "id-1" } },
        view: baseSingular(postType, tmpl),
      }),
    );
    assert.match(html, /CANONICAL_CONTENT_SLOT/, tmpl);
    assert.match(html, /CANONICAL_CITATIONS_SLOT/, tmpl);
    assert.match(html, /CANONICAL_DISCLOSURE_SLOT/, tmpl);
    assert.match(html, /2026-12-10/, tmpl);
    assertScriptlessAndEscaped(html, tmpl);
  }
});

test("list templates (index, archive, front-page fallback) omit singular slots and support zh-CN + logo", () => {
  const listView = {
    kind: "list",
    heading: "Latest updates",
    archive: "category",
    entries: [
      {
        title: "First story",
        path: "/news/first/",
        publishedAt: "2026-12-09T00:00:00Z",
        excerpt: "Lead story excerpt.",
      },
      {
        title: "Second story",
        path: "/news/second/",
        publishedAt: "2026-12-08T00:00:00Z",
        excerpt: null,
      },
    ],
    pagination: { page: 1, totalPages: 2, previousPath: null, nextPath: "/news/page/2/" },
    topics: [{ kind: "category", name: "Releases", path: "/category/releases/" }],
  };

  for (const [tmpl, route] of [
    ["index", { kind: "index" }],
    ["archive", { kind: "category", slug: "engineering", id: "cat-1" }],
    ["front-page", { kind: "front-page" }],
  ]) {
    const html = renderTemplate(tmpl, makeModel({ locale: "zh-CN", withLogo: true, route, view: listView }));
    assert.doesNotMatch(html, /CANONICAL_CONTENT_SLOT/, tmpl);
    assert.doesNotMatch(html, /CANONICAL_CITATIONS_SLOT/, tmpl);
    assert.doesNotMatch(html, /CANONICAL_DISCLOSURE_SLOT/, tmpl);
    assert.match(html, /<img[^>]+src="\/_media\/logo\.svg"/, tmpl);
    assert.match(html, /First story/, tmpl);
    if (tmpl === "front-page") {
      assert.match(html, /<h2 class="section__title">.*<h3 class="entry-card__title">/s, tmpl);
      assert.doesNotMatch(html, /<h2 class="entry-card__title">/, tmpl);
    } else {
      assert.match(html, /<h2 class="entry-card__title">/, tmpl);
      assert.doesNotMatch(html, /<h3 class="entry-card__title">/, tmpl);
    }
    assertScriptlessAndEscaped(html, tmpl);
  }
});

test("WCAG contrast requirements hold across Default Theme light/inverse surfaces and actions", () => {
  const luminance = hex => {
    assert.match(hex, /^#[0-9a-f]{6}$/i);
    const [r, g, b] = hex.slice(1).match(/../g).map(pair => {
      const c = Number.parseInt(pair, 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return r * 0.2126 + g * 0.7152 + b * 0.0722;
  };
  const assertContrast = (a, b, min, label) => {
    const lx = luminance(a);
    const ly = luminance(b);
    const ratio = (Math.max(lx, ly) + 0.05) / (Math.min(lx, ly) + 0.05);
    assert.ok(ratio >= min, `${label}: contrast ${ratio.toFixed(2)} < ${min}`);
  };

  const lightSurfaces = ["canvas", "surface", "surfaceHover", "accentSurface", "accentSurfaceHover"];
  const darkSurfaces = ["inverseSurface", "featureSurface"];

  for (const s of lightSurfaces) {
    for (const fg of ["text", "textMuted", "link", "linkHover"]) {
      assertContrast(tokens.color[fg], tokens.color[s], 4.5, `${fg}/${s}`);
    }
    assertContrast(tokens.color.focus, tokens.color[s], 3.0, `focus/${s}`);
  }
  for (const s of darkSurfaces) {
    for (const fg of ["inverseText", "inverseTextMuted"]) {
      assertContrast(tokens.color[fg], tokens.color[s], 4.5, `${fg}/${s}`);
    }
    assertContrast(tokens.color.focusInverse, tokens.color[s], 3.0, `focus/${s}`);
  }
  assertContrast(tokens.color.selectionText, tokens.color.selection, 4.5, "selection");

  for (const [label, actions, surfaces] of [
    ["light", tokens.action, lightSurfaces],
    ["inverse", tokens.inverseAction, darkSurfaces],
  ]) {
    for (const variant of ["primary", "secondary"]) {
      for (const state of ["Background", "Hover", "Pressed"]) {
        for (const s of surfaces) {
          const bg = actions[`${variant}${state}`] === "transparent" ? tokens.color[s] : actions[`${variant}${state}`];
          assertContrast(actions[`${variant}Text`], bg, 4.5, `${label}/${variant}/${state}/${s}`);
        }
      }
    }
  }

  // `high-contrast` style variation text/surface pairs (note: primary button/selection renders
  // `--color-text` #000000 on `--color-brand` #c83c05 = 4.10:1 in upstream core v3.1.0,
  // tracked separately for core v3.1.1 contrast alignment).
  const hc = defaultStyleVariations.find(v => v.slug === "high-contrast");
  assert.ok(hc, "high-contrast variation present");
  const hcColors = Object.fromEntries(hc.settings.color.palette.map(p => [p.slug, p.color]));
  for (const s of ["canvas", "surface"]) {
    for (const fg of ["ink", "muted"]) {
      assertContrast(hcColors[fg], hcColors[s], 4.5, `high-contrast/${fg}/${s}`);
    }
  }
});

test("defaultTheme renders publishedOn when supplied while preserving dateTime and UTC fallback", () => {
  const publishedAt = "2026-09-30T23:30:00Z";
  const singleWith = renderTemplate(
    "single",
    makeModel({
      locale: "zh-CN",
      route: { kind: "single", content: { postType: "article", slug: "post-1", id: "id-1" } },
      view: {
        kind: "singular",
        postType: "article",
        title: "Dated Post",
        excerpt: null,
        publishedAt,
        publishedOn: "2026年10月1日",
        terms: [],
        contentDigest: "sha256:test",
      },
    }),
  );
  assert.match(singleWith, new RegExp(`<time dateTime="${publishedAt}">2026年10月1日</time>`));

  const singleWithout = renderTemplate(
    "single",
    makeModel({
      route: { kind: "single", content: { postType: "article", slug: "post-1", id: "id-1" } },
      view: {
        kind: "singular",
        postType: "article",
        title: "Fallback Post",
        excerpt: null,
        publishedAt,
        terms: [],
        contentDigest: "sha256:test",
      },
    }),
  );
  assert.match(singleWithout, new RegExp(`<time dateTime="${publishedAt}">2026-09-30</time>`));

  const listHtml = renderTemplate(
    "index",
    makeModel({
      locale: "zh-CN",
      route: { kind: "index" },
      view: {
        kind: "list",
        heading: "Latest",
        archive: null,
        entries: [
          { title: "With", path: "/with/", publishedAt, publishedOn: "2026年10月1日", excerpt: null },
          { title: "Without", path: "/without/", publishedAt, excerpt: null },
        ],
        pagination: { page: 1, totalPages: 1, previousPath: null, nextPath: null },
      },
    }),
  );
  assert.match(listHtml, new RegExp(`<time class="entry-card__date" dateTime="${publishedAt}">2026年10月1日</time>`));
  assert.match(listHtml, new RegExp(`<time class="entry-card__date" dateTime="${publishedAt}">2026-09-30</time>`));
});
