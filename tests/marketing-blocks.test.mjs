import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

import { THEME_BLOCK_TYPES } from "../src/contract/constants.mjs";
import { validateContentBlock } from "../src/validator/content-block.mjs";
import { validateThemeDefinition } from "../src/validator/validate-theme.mjs";
import { defaultTheme } from "../src/themes/default/theme.ts";

const ROOT = path.resolve(import.meta.dirname, "..");
const MEDIA_REF = {
  mediaId: "018f0000-0000-7000-8000-000000000105",
  mediaBytesDigest: {
    profile: "wpx.media-bytes.v1",
    algorithm: "sha-256",
    digest: "DDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD",
  },
  alt: "Sample artwork",
};

test("THEME_BLOCK_TYPES matches both vendored schemas with all 15 blocks", () => {
  const customization = JSON.parse(
    readFileSync(path.join(ROOT, "contracts/resources/v1/theme-customization.schema.json"), "utf8"),
  );
  const effectiveContext = JSON.parse(
    readFileSync(path.join(ROOT, "contracts/themes/v1/effective-context.schema.json"), "utf8"),
  );
  const expected = customization.$defs.styles.properties.blocks.propertyNames.enum;
  assert.equal(THEME_BLOCK_TYPES.length, 15);
  assert.deepEqual([...THEME_BLOCK_TYPES], expected);
  assert.deepEqual([...THEME_BLOCK_TYPES], effectiveContext.properties.patterns.items.properties.blockTypes.items.enum);
  assert.equal(effectiveContext.properties.patterns.items.properties.blockTypes.maxItems, 15);
});

test("validateContentBlock accepts all 6 ADR-0062 marketing blocks", () => {
  const validBlocks = [
    {
      type: "core/hero",
      version: 1,
      headline: "Launch",
      subtitle: "Subtitle",
      layout: "split",
      media: MEDIA_REF,
      actions: [
        { label: "Start", variant: "primary", internalPath: "/start" },
        { label: "Docs", variant: "secondary", href: "https://example.com/docs" },
      ],
    },
    {
      type: "core/cta",
      version: 1,
      heading: "Ready?",
      summary: "Summary",
      emphasis: "strong",
      actions: [{ label: "Go", internalPath: "/go" }],
    },
    {
      type: "core/columns",
      version: 1,
      columns: [
        { children: [{ type: "core/paragraph", version: 1, content: [{ type: "text", value: "Left" }] }] },
        { children: [{ type: "core/paragraph", version: 1, content: [{ type: "text", value: "Right" }] }] },
      ],
    },
    {
      type: "core/card-grid",
      version: 1,
      cards: [
        { title: "One", summary: "Desc", media: MEDIA_REF, action: { label: "Read", internalPath: "/one" } },
        { title: "Two" },
      ],
    },
    {
      type: "core/callout",
      version: 1,
      tone: "highlight",
      title: "Note",
      content: [{ type: "text", value: "Body" }],
      children: [{ type: "core/paragraph", version: 1, content: [{ type: "text", value: "Detail" }] }],
    },
    {
      type: "core/embed",
      version: 1,
      href: "https://example.com/post",
      title: "Preview",
      summary: "Static card",
      providerName: "Example",
      media: MEDIA_REF,
    },
  ];
  for (const block of validBlocks) {
    assert.deepEqual(validateContentBlock(block), { ok: true }, block.type);
  }
});

test("validateContentBlock enforces marketing-block negative invariants", () => {
  // Direct nested columns
  assert.deepEqual(
    validateContentBlock({
      type: "core/columns",
      version: 1,
      columns: [
        { children: [{ type: "core/columns", version: 1, columns: [{ children: [] }, { children: [] }] }] },
        { children: [] },
      ],
    }),
    { ok: false, code: "schema_nested_columns" },
  );

  // Indirect nested columns through core/group
  assert.deepEqual(
    validateContentBlock({
      type: "core/columns",
      version: 1,
      columns: [
        {
          children: [{
            type: "core/group",
            version: 1,
            children: [{ type: "core/columns", version: 1, columns: [{ children: [] }, { children: [] }] }],
          }],
        },
        { children: [] },
      ],
    }),
    { ok: false, code: "schema_nested_columns" },
  );

  // actionButton XOR (both / neither)
  assert.deepEqual(
    validateContentBlock({
      type: "core/cta",
      version: 1,
      heading: "Hi",
      emphasis: "standard",
      actions: [{ label: "Both", href: "https://example.com/", internalPath: "/x" }],
    }),
    { ok: false, code: "schema_one_of" },
  );
  assert.deepEqual(
    validateContentBlock({
      type: "core/cta",
      version: 1,
      heading: "Hi",
      emphasis: "standard",
      actions: [{ label: "Neither" }],
    }),
    { ok: false, code: "schema_one_of" },
  );

  // Unsafe embed href
  assert.deepEqual(
    validateContentBlock({ type: "core/embed", version: 1, href: "javascript:alert(1)", title: "Bad" }),
    { ok: false, code: "schema_unsafe_uri" },
  );
  assert.deepEqual(
    validateContentBlock({ type: "core/embed", version: 1, href: "/relative", title: "Bad" }),
    { ok: false, code: "schema_unsafe_uri" },
  );

  // Protocol-relative internalPath
  assert.deepEqual(
    validateContentBlock({
      type: "core/hero",
      version: 1,
      headline: "H",
      layout: "centered",
      actions: [{ label: "Bad", internalPath: "//evil.com/x" }],
    }),
    { ok: false, code: "schema_format" },
  );

  // Non-leaf callout child
  assert.deepEqual(
    validateContentBlock({
      type: "core/callout",
      version: 1,
      tone: "info",
      content: [],
      children: [{ type: "core/columns", version: 1, columns: [{ children: [] }, { children: [] }] }],
    }),
    { ok: false, code: "schema_block_not_in_vocabulary" },
  );

  // Unknown property
  assert.deepEqual(
    validateContentBlock({ type: "core/embed", version: 1, href: "https://example.com/", title: "Ok", extra: true }),
    { ok: false, code: "schema_unknown_property" },
  );

  // Table-driven boundary, enum, callout-group, and digest-ref parity checks
  const cases = [
    ["columns too few", { type: "core/columns", version: 1, columns: [{ children: [] }] }, "schema_boundary"],
    ["columns too many", { type: "core/columns", version: 1, columns: Array.from({ length: 5 }, () => ({ children: [] })) }, "schema_boundary"],
    ["card-grid too few", { type: "core/card-grid", version: 1, cards: [{ title: "Only" }] }, "schema_boundary"],
    ["card-grid too many", { type: "core/card-grid", version: 1, cards: Array.from({ length: 13 }, (_, i) => ({ title: `C${i}` })) }, "schema_boundary"],
    ["hero empty actions", { type: "core/hero", version: 1, headline: "H", layout: "centered", actions: [] }, "schema_boundary"],
    ["cta too many actions", { type: "core/cta", version: 1, heading: "H", emphasis: "subtle", actions: Array.from({ length: 3 }, () => ({ label: "G", internalPath: "/g" })) }, "schema_boundary"],
    ["hero bad layout", { type: "core/hero", version: 1, headline: "H", layout: "floating" }, "schema_enum"],
    ["cta bad emphasis", { type: "core/cta", version: 1, heading: "H", emphasis: "loud", actions: [{ label: "G", internalPath: "/g" }] }, "schema_enum"],
    ["callout bad tone", { type: "core/callout", version: 1, tone: "danger", content: [] }, "schema_enum"],
    ["action bad variant", { type: "core/cta", version: 1, heading: "H", emphasis: "standard", actions: [{ label: "G", variant: "ghost", internalPath: "/g" }] }, "schema_enum"],
    ["callout rejects group child", { type: "core/callout", version: 1, tone: "info", content: [], children: [{ type: "core/group", version: 1, children: [] }] }, "schema_block_not_in_vocabulary"],
    ["digest non-object", { type: "core/embed", version: 1, href: "https://example.com/", title: "E", media: { ...MEDIA_REF, mediaBytesDigest: "bad" } }, "schema_type"],
    ["digest bad profile", { type: "core/embed", version: 1, href: "https://example.com/", title: "E", media: { ...MEDIA_REF, mediaBytesDigest: { ...MEDIA_REF.mediaBytesDigest, profile: "wrong" } } }, "schema_const"],
    ["digest missing key", { type: "core/embed", version: 1, href: "https://example.com/", title: "E", media: { ...MEDIA_REF, mediaBytesDigest: { profile: "wpx.media-bytes.v1", algorithm: "sha-256" } } }, "schema_missing_required"],
    ["digest bad chars", { type: "core/embed", version: 1, href: "https://example.com/", title: "E", media: { ...MEDIA_REF, mediaBytesDigest: { ...MEDIA_REF.mediaBytesDigest, digest: "short" } } }, "schema_format"],
  ];
  for (const [label, block, code] of cases) {
    assert.deepEqual(validateContentBlock(block), { ok: false, code }, label);
  }
});

test("validateThemeDefinition accepts a pattern using marketing blocks and all 15 blockTypes, and rejects invalid one", () => {
  const candidate = {
    ...defaultTheme,
    patterns: [
      ...defaultTheme.patterns,
      {
        key: "marketing-launch-band",
        title: { default: "Marketing launch band" },
        categories: ["marketing"],
        blockTypes: [...THEME_BLOCK_TYPES],
        inserter: true,
        content: [
          {
            type: "core/hero",
            version: 1,
            headline: "Launch",
            layout: "centered",
            actions: [{ label: "Start", internalPath: "/start" }],
          },
          {
            type: "core/cta",
            version: 1,
            heading: "Act now",
            emphasis: "strong",
            actions: [{ label: "Go", internalPath: "/go" }],
          },
        ],
      },
    ],
  };
  const result = validateThemeDefinition(candidate);
  assert.equal(result.ok, true, JSON.stringify(result));

  const badCandidate = {
    ...defaultTheme,
    patterns: [
      ...defaultTheme.patterns,
      {
        key: "bad-embed-band",
        title: { default: "Bad embed" },
        categories: ["marketing"],
        blockTypes: ["core/embed"],
        inserter: true,
        content: [
          { type: "core/embed", version: 1, href: "javascript:alert(1)", title: "Unsafe" },
        ],
      },
    ],
  };
  assert.equal(validateThemeDefinition(badCandidate).ok, false);
});
