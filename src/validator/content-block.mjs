// Standalone `webpagex.blocks.v1` block validator ported cleanly from WebpageX Core
// (`domain/content/validate-post-content.ts`) with zero third-party dependencies.

const KNOWN_BLOCK_TYPES = new Set([
  "core/paragraph", "core/heading", "core/list", "core/quote",
  "core/code", "core/image", "core/table", "core/separator", "core/group",
]);
const KNOWN_INLINE_TYPES = new Set(["text", "link", "hard-break"]);
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

const SAFE_URI_RE = /^(?=[\x21-\x7e]+$)(?!http:\/\/[^/?#]*:80\/)(?!https:\/\/[^/?#]*:443\/)(?!https?:\/\/[^/?#]*@)(?!https?:\/\/[^/?#]*:0[0-9]+\/)https?:\/\/(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?::[1-9][0-9]{0,4})?\/[^\s?#]*(?:\?[^\s#]+)?$/;
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const UUIDV7_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const LANGUAGE_RE = /^[a-z0-9]+(?:[-+.#][a-z0-9]+)*$/;
const DIGEST_RE = /^[A-Za-z0-9_-]{43}$/;
const MAX_BLOCK_DEPTH = 16;

function isStrictPlainObject(v) {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  if (proto !== Object.prototype && proto !== null) return false;
  const keys = Reflect.ownKeys(v);
  const descs = Object.getOwnPropertyDescriptors(v);
  return keys.every(
    k => typeof k === "string"
      && !FORBIDDEN_KEYS.has(k)
      && Object.hasOwn(descs, k)
      && descs[k].enumerable
      && Object.hasOwn(descs[k], "value"),
  );
}

function isStrictArray(v) {
  if (!Array.isArray(v) || Object.getPrototypeOf(v) !== Array.prototype) return false;
  const keys = Reflect.ownKeys(v);
  if (keys.length !== v.length + 1 || keys.some(k => typeof k !== "string")) return false;
  const descs = Object.getOwnPropertyDescriptors(v);
  for (let i = 0; i < v.length; i += 1) {
    const d = descs[String(i)];
    if (!d || !d.enumerable || !Object.hasOwn(d, "value")) return false;
  }
  return true;
}

function hasUnknownKeys(obj, allowed) {
  return Object.keys(obj).some(key => !allowed.has(key));
}

function validateSafeUri(value) {
  if (typeof value !== "string") return { ok: false, code: "schema_type" };
  if (value.length < 8 || value.length > 2048 || !SAFE_URI_RE.test(value)) {
    return { ok: false, code: "schema_unsafe_uri" };
  }
  return { ok: true };
}

function validateInlineContent(content) {
  if (!isStrictArray(content)) return { ok: false, code: "schema_type" };
  if (content.length > 128) return { ok: false, code: "schema_boundary" };
  for (const node of content) {
    if (!isStrictPlainObject(node)) return { ok: false, code: "schema_type" };
    if (typeof node.type !== "string") return { ok: false, code: "schema_type" };
    if (!KNOWN_INLINE_TYPES.has(node.type)) return { ok: false, code: "schema_unknown_inline_node" };

    if (node.type === "text") {
      if (hasUnknownKeys(node, new Set(["type", "value", "bold", "italic", "underline", "strikethrough", "code"]))) {
        return { ok: false, code: "schema_unknown_property" };
      }
      if (!Object.hasOwn(node, "value")) return { ok: false, code: "schema_missing_required" };
      if (typeof node.value !== "string") return { ok: false, code: "schema_type" };
      if (node.value.length < 1 || node.value.length > 4096) return { ok: false, code: "schema_boundary" };
      for (const mark of ["bold", "italic", "underline", "strikethrough", "code"]) {
        if (Object.hasOwn(node, mark) && typeof node[mark] !== "boolean") return { ok: false, code: "schema_type" };
      }
    } else if (node.type === "link") {
      if (hasUnknownKeys(node, new Set(["type", "href", "text", "title"]))) {
        return { ok: false, code: "schema_unknown_property" };
      }
      if (!Object.hasOwn(node, "href") || !Object.hasOwn(node, "text")) {
        return { ok: false, code: "schema_missing_required" };
      }
      const uriRes = validateSafeUri(node.href);
      if (!uriRes.ok) return uriRes;
      if (typeof node.text !== "string") return { ok: false, code: "schema_type" };
      if (node.text.length < 1 || node.text.length > 2048) return { ok: false, code: "schema_boundary" };
      if (Object.hasOwn(node, "title")) {
        if (typeof node.title !== "string") return { ok: false, code: "schema_type" };
        if (node.title.length < 1 || node.title.length > 300) return { ok: false, code: "schema_boundary" };
      }
    } else if (node.type === "hard-break") {
      if (hasUnknownKeys(node, new Set(["type"]))) return { ok: false, code: "schema_unknown_property" };
    }
  }
  return { ok: true };
}

function validateListItem(item, depth) {
  if (depth > MAX_BLOCK_DEPTH) return { ok: false, code: "schema_boundary" };
  if (!isStrictPlainObject(item)) return { ok: false, code: "schema_type" };
  if (hasUnknownKeys(item, new Set(["content", "children"]))) return { ok: false, code: "schema_unknown_property" };
  if (!Object.hasOwn(item, "content")) return { ok: false, code: "schema_missing_required" };
  const r = validateInlineContent(item.content);
  if (!r.ok) return r;
  if (Object.hasOwn(item, "children")) {
    if (!isStrictArray(item.children)) return { ok: false, code: "schema_type" };
    if (item.children.length > 32) return { ok: false, code: "schema_boundary" };
    for (const child of item.children) {
      const cr = validateListItem(child, depth + 1);
      if (!cr.ok) return cr;
    }
  }
  return { ok: true };
}

export function validateContentBlock(block, depth = 0) {
  if (depth > MAX_BLOCK_DEPTH) return { ok: false, code: "schema_boundary" };
  if (!isStrictPlainObject(block)) return { ok: false, code: "schema_type" };
  if (typeof block.type !== "string") return { ok: false, code: "schema_type" };
  if (!KNOWN_BLOCK_TYPES.has(block.type)) return { ok: false, code: "schema_unknown_block_type" };
  if (!Object.hasOwn(block, "version")) return { ok: false, code: "schema_missing_required" };
  if (block.version !== 1) return { ok: false, code: "schema_unknown_block_version" };
  if (Object.hasOwn(block, "style") && (typeof block.style !== "string" || block.style.length > 160 || !SLUG_RE.test(block.style))) {
    return { ok: false, code: "schema_format" };
  }

  const content = {};
  for (const k of Object.keys(block)) {
    if (k !== "style") content[k] = block[k];
  }

  switch (block.type) {
    case "core/paragraph": {
      if (hasUnknownKeys(content, new Set(["type", "version", "content"]))) return { ok: false, code: "schema_unknown_property" };
      if (!Object.hasOwn(content, "content")) return { ok: false, code: "schema_missing_required" };
      return validateInlineContent(content.content);
    }
    case "core/heading": {
      if (hasUnknownKeys(content, new Set(["type", "version", "level", "content"]))) return { ok: false, code: "schema_unknown_property" };
      if (!Object.hasOwn(content, "level") || !Object.hasOwn(content, "content")) return { ok: false, code: "schema_missing_required" };
      if (!Number.isInteger(content.level)) return { ok: false, code: "schema_type" };
      if (content.level < 2 || content.level > 6) return { ok: false, code: "schema_boundary" };
      return validateInlineContent(content.content);
    }
    case "core/list": {
      if (hasUnknownKeys(content, new Set(["type", "version", "ordered", "start", "items"]))) return { ok: false, code: "schema_unknown_property" };
      if (!Object.hasOwn(content, "ordered") || !Object.hasOwn(content, "items")) return { ok: false, code: "schema_missing_required" };
      if (typeof content.ordered !== "boolean") return { ok: false, code: "schema_type" };
      if (Object.hasOwn(content, "start")) {
        if (!Number.isInteger(content.start)) return { ok: false, code: "schema_type" };
        if (content.start < 1 || content.start > 10000) return { ok: false, code: "schema_boundary" };
      }
      if (!isStrictArray(content.items)) return { ok: false, code: "schema_type" };
      if (content.items.length < 1 || content.items.length > 64) return { ok: false, code: "schema_boundary" };
      for (const item of content.items) {
        const ir = validateListItem(item, 1);
        if (!ir.ok) return ir;
      }
      return { ok: true };
    }
    case "core/quote": {
      if (hasUnknownKeys(content, new Set(["type", "version", "content", "citation"]))) return { ok: false, code: "schema_unknown_property" };
      if (!Object.hasOwn(content, "content")) return { ok: false, code: "schema_missing_required" };
      const r = validateInlineContent(content.content);
      if (!r.ok) return r;
      return Object.hasOwn(content, "citation") ? validateInlineContent(content.citation) : { ok: true };
    }
    case "core/code": {
      if (hasUnknownKeys(content, new Set(["type", "version", "language", "code", "caption"]))) return { ok: false, code: "schema_unknown_property" };
      if (!Object.hasOwn(content, "code")) return { ok: false, code: "schema_missing_required" };
      if (typeof content.code !== "string") return { ok: false, code: "schema_type" };
      if (content.code.length > 65536) return { ok: false, code: "schema_boundary" };
      if (Object.hasOwn(content, "language")) {
        if (typeof content.language !== "string") return { ok: false, code: "schema_type" };
        if (content.language.length > 48) return { ok: false, code: "schema_boundary" };
        if (!LANGUAGE_RE.test(content.language)) return { ok: false, code: "schema_format" };
      }
      return Object.hasOwn(content, "caption") ? validateInlineContent(content.caption) : { ok: true };
    }
    case "core/image": {
      if (hasUnknownKeys(content, new Set(["type", "version", "mediaId", "mediaBytesDigest", "alt", "caption", "link"]))) {
        return { ok: false, code: "schema_unknown_property" };
      }
      if (!Object.hasOwn(content, "mediaId") || !Object.hasOwn(content, "mediaBytesDigest") || !Object.hasOwn(content, "alt")) {
        return { ok: false, code: "schema_missing_required" };
      }
      if (typeof content.mediaId !== "string" || !UUIDV7_RE.test(content.mediaId)) return { ok: false, code: "schema_format" };
      const digest = content.mediaBytesDigest;
      if (
        !isStrictPlainObject(digest)
        || hasUnknownKeys(digest, new Set(["profile", "algorithm", "digest"]))
        || !Object.hasOwn(digest, "profile") || !Object.hasOwn(digest, "algorithm") || !Object.hasOwn(digest, "digest")
        || digest.profile !== "wpx.media-bytes.v1"
        || digest.algorithm !== "sha-256"
        || typeof digest.digest !== "string"
        || !DIGEST_RE.test(digest.digest)
      ) {
        return { ok: false, code: "schema_format" };
      }
      if (typeof content.alt !== "string") return { ok: false, code: "schema_type" };
      if (content.alt.length < 1 || content.alt.length > 500) return { ok: false, code: "schema_boundary" };
      if (Object.hasOwn(content, "caption")) {
        const cr = validateInlineContent(content.caption);
        if (!cr.ok) return cr;
      }
      if (Object.hasOwn(content, "link")) {
        const lr = validateSafeUri(content.link);
        if (!lr.ok) return lr;
      }
      return { ok: true };
    }
    case "core/table": {
      if (hasUnknownKeys(content, new Set(["type", "version", "caption", "rows"]))) return { ok: false, code: "schema_unknown_property" };
      if (!Object.hasOwn(content, "rows")) return { ok: false, code: "schema_missing_required" };
      if (Object.hasOwn(content, "caption")) {
        const cr = validateInlineContent(content.caption);
        if (!cr.ok) return cr;
      }
      if (!isStrictArray(content.rows)) return { ok: false, code: "schema_type" };
      if (content.rows.length < 1 || content.rows.length > 100) return { ok: false, code: "schema_boundary" };
      for (const row of content.rows) {
        if (!isStrictArray(row)) return { ok: false, code: "schema_type" };
        if (row.length < 1 || row.length > 12) return { ok: false, code: "schema_boundary" };
        for (const cell of row) {
          if (!isStrictPlainObject(cell)) return { ok: false, code: "schema_type" };
          if (hasUnknownKeys(cell, new Set(["header", "content"]))) return { ok: false, code: "schema_unknown_property" };
          if (!Object.hasOwn(cell, "header") || !Object.hasOwn(cell, "content")) return { ok: false, code: "schema_missing_required" };
          if (typeof cell.header !== "boolean") return { ok: false, code: "schema_type" };
          const ic = validateInlineContent(cell.content);
          if (!ic.ok) return ic;
        }
      }
      return { ok: true };
    }
    case "core/separator": {
      if (hasUnknownKeys(content, new Set(["type", "version"]))) return { ok: false, code: "schema_unknown_property" };
      return { ok: true };
    }
    case "core/group": {
      if (hasUnknownKeys(content, new Set(["type", "version", "children"]))) return { ok: false, code: "schema_unknown_property" };
      if (!Object.hasOwn(content, "children")) return { ok: false, code: "schema_missing_required" };
      if (!isStrictArray(content.children)) return { ok: false, code: "schema_type" };
      if (content.children.length > 64) return { ok: false, code: "schema_boundary" };
      for (const child of content.children) {
        const cr = validateContentBlock(child, depth + 1);
        if (!cr.ok) return cr;
      }
      return { ok: true };
    }
    default:
      return { ok: false, code: "schema_unknown_block_type" };
  }
}
