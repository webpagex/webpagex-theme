#!/usr/bin/env node
/**
 * Verifies vendored `contracts/` schemas against `contracts/contracts.lock.json`,
 * checks alignment with `src/contract/constants.mjs` & `src/contract/theme-api.ts`,
 * and optionally checks byte-for-byte sha-256 parity against a WebpageX core
 * checkout (`--core-dir`).
 */
import { createHash } from "node:crypto";
import { lstatSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const SHA256_HEX_RE = /^[0-9a-f]{64}$/;
const DEFAULT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function isPlainRecord(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function sha256Hex(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

function readRegularUtf8(filePath, code) {
  let st;
  try {
    st = lstatSync(filePath);
  } catch {
    throw new Error(`${code}:missing:${filePath}`);
  }
  if (!st.isFile() || st.isSymbolicLink() || st.nlink !== 1) {
    throw new Error(`${code}:unsafe:${filePath}`);
  }
  return readFileSync(filePath);
}

function assertRealDirectory(dirPath, code) {
  let st;
  try {
    st = lstatSync(dirPath);
  } catch {
    throw new Error(`${code}:missing:${dirPath}`);
  }
  if (!st.isDirectory() || st.isSymbolicLink()) {
    throw new Error(`${code}:unsafe:${dirPath}`);
  }
  return realpathSync(dirPath);
}

function listContractFiles(contractsDir) {
  const found = [];
  const visit = rel => {
    const dir = rel ? path.join(contractsDir, rel) : contractsDir;
    for (const name of readdirSync(dir).sort()) {
      const childRel = rel ? `${rel}/${name}` : name;
      const abs = path.join(contractsDir, childRel);
      const st = lstatSync(abs);
      if (st.isSymbolicLink()) {
        throw new Error(`contracts_symlink_forbidden:${childRel}`);
      }
      if (st.isDirectory()) {
        visit(childRel);
      } else if (st.isFile()) {
        if (childRel !== "contracts.lock.json") {
          found.push(childRel);
        }
      } else {
        throw new Error(`contracts_entry_invalid:${childRel}`);
      }
    }
  };
  visit("");
  return found.sort();
}

function assertSafeUpstreamPath(upstreamPath) {
  if (
    typeof upstreamPath !== "string"
    || !upstreamPath.startsWith("schemas/")
    || upstreamPath.includes("\0")
    || upstreamPath.includes("..")
    || upstreamPath.includes("\\")
    || path.isAbsolute(upstreamPath)
  ) {
    throw new Error(`contracts_lock_invalid_upstream_path:${String(upstreamPath)}`);
  }
}

function matchAnchoredStringConstant(source, name) {
  const match = new RegExp(`^export const ${name} = "([^"]+)";$`, "m").exec(source);
  return match ? match[1] : null;
}

function matchAnchoredFrozenArray(source, name) {
  const match = new RegExp(`^export const ${name} = Object\\.freeze\\((\\[[\\s\\S]*?\\])\\);$`, "m").exec(source);
  if (!match) return null;
  // Normalize optional trailing comma before closing bracket to valid JSON array
  const jsonText = match[1].replace(/,\s*\]$/, "]");
  try {
    return JSON.parse(jsonText);
  } catch {
    return null;
  }
}

export function verifyContractsLock({
  repoRoot = DEFAULT_ROOT,
  coreDir = process.env.WPX_CORE_DIR,
} = {}) {
  const unresolvedRoot = path.resolve(repoRoot);
  const rootStat = lstatSync(unresolvedRoot);
  if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) {
    throw new Error(`contracts_root_invalid:unsafe:${unresolvedRoot}`);
  }
  const root = realpathSync(unresolvedRoot);
  const contractsDir = assertRealDirectory(path.join(root, "contracts"), "contracts_dir_invalid");
  const srcDir = assertRealDirectory(path.join(root, "src"), "contracts_src_dir_invalid");
  const contractDir = assertRealDirectory(path.join(srcDir, "contract"), "contracts_src_dir_invalid");

  const lockPath = path.join(contractsDir, "contracts.lock.json");
  const lockRaw = readRegularUtf8(lockPath, "contracts_lock_unreadable");
  let lock;
  try {
    lock = JSON.parse(lockRaw.toString("utf8"));
  } catch {
    throw new Error("contracts_lock_invalid_json");
  }

  if (
    !isPlainRecord(lock)
    || lock.schemaVersion !== 1
    || typeof lock.pcv !== "string"
    || typeof lock.themeApiVersion !== "string"
    || lock.upstreamRepo !== "webpagex/webpagex"
    || typeof lock.upstreamCommit !== "string"
    || !/^[0-9a-f]{40}$/.test(lock.upstreamCommit)
    || !isPlainRecord(lock.files)
  ) {
    throw new Error("contracts_lock_invalid_shape");
  }

  const actualFiles = listContractFiles(contractsDir);
  const lockedEntries = Object.keys(lock.files).sort();
  if (JSON.stringify(actualFiles) !== JSON.stringify(lockedEntries)) {
    throw new Error("contracts_lock_inventory_mismatch");
  }

  for (const rel of lockedEntries) {
    const entry = lock.files[rel];
    if (!isPlainRecord(entry) || typeof entry.sha256 !== "string" || !SHA256_HEX_RE.test(entry.sha256)) {
      throw new Error(`contracts_lock_invalid_entry:${rel}`);
    }
    assertSafeUpstreamPath(entry.upstreamPath);
    const bytes = readRegularUtf8(path.join(contractsDir, rel), "contracts_file_unreadable");
    const actualDigest = sha256Hex(bytes);
    if (actualDigest !== entry.sha256) {
      throw new Error(`contracts_lock_digest_mismatch:${rel}`);
    }
    if (coreDir) {
      const resolvedCore = path.resolve(coreDir);
      const upstreamBytes = readRegularUtf8(path.join(resolvedCore, entry.upstreamPath), "core_schema_unreadable");
      if (sha256Hex(upstreamBytes) !== entry.sha256) {
        throw new Error(`contracts_core_drift:${rel}`);
      }
    }
  }

  // Verify vendored schemas align with `src/contract/constants.mjs` and `src/contract/theme-api.ts`.
  const pcvDoc = JSON.parse(readRegularUtf8(path.join(contractsDir, "pcv.v1.json"), "pcv_unreadable").toString("utf8"));
  if (pcvDoc.pcv !== lock.pcv || pcvDoc.themeApiVersion !== lock.themeApiVersion) {
    throw new Error("contracts_pcv_lock_mismatch");
  }

  const postTypeSchema = JSON.parse(
    readRegularUtf8(path.join(contractsDir, "common/v1/post-type-key.schema.json"), "post_type_schema_unreadable").toString("utf8"),
  );
  const contentPageSchema = JSON.parse(
    readRegularUtf8(path.join(contractsDir, "projections/static-site/v1/content-page.schema.json"), "content_page_schema_unreadable").toString("utf8"),
  );
  const releaseIdentitySchema = JSON.parse(
    readRegularUtf8(path.join(contractsDir, "themes/v1/release-identity.schema.json"), "release_identity_schema_unreadable").toString("utf8"),
  );
  const customizationSchema = JSON.parse(
    readRegularUtf8(path.join(contractsDir, "resources/v1/theme-customization.schema.json"), "customization_schema_unreadable").toString("utf8"),
  );

  const constantsSource = readRegularUtf8(path.join(contractDir, "constants.mjs"), "contract_constants_unreadable").toString("utf8");
  const contractSource = readRegularUtf8(path.join(contractDir, "theme-api.ts"), "contract_ts_unreadable").toString("utf8");

  if (matchAnchoredStringConstant(constantsSource, "THEME_API_VERSION") !== pcvDoc.themeApiVersion) {
    throw new Error("contracts_theme_api_version_drift");
  }
  if (matchAnchoredStringConstant(constantsSource, "STATIC_DOCUMENT_PROFILE") !== pcvDoc.staticDocumentProfile) {
    throw new Error("contracts_static_profile_drift");
  }
  const releaseDigestProfileConst = matchAnchoredStringConstant(constantsSource, "THEME_RELEASE_DIGEST_PROFILE");
  const schemaReleaseProfile = releaseIdentitySchema?.properties?.releaseDigest?.properties?.profile?.const;
  if (releaseDigestProfileConst !== schemaReleaseProfile) {
    throw new Error("contracts_release_digest_profile_drift");
  }
  const bodyFormatMatch = /^\s*bodyFormat:\s*"([^"]+)",$/m.exec(constantsSource);
  if (!bodyFormatMatch || bodyFormatMatch[1] !== pcvDoc.blockFormat) {
    throw new Error("contracts_block_format_drift");
  }
  const buildContractMatch = /^\s*publicSiteBuildContract:\s*"([^"]+)",$/m.exec(constantsSource);
  if (!buildContractMatch || buildContractMatch[1] !== pcvDoc.staticDocumentProfile) {
    throw new Error("contracts_build_contract_drift");
  }
  const projectionSchemaMatch = /^\s*publicProjectionSchema:\s*"([^"]+)",$/m.exec(constantsSource);
  if (!projectionSchemaMatch || projectionSchemaMatch[1] !== contentPageSchema.$id) {
    throw new Error("contracts_projection_schema_drift");
  }

  const actualPostTypes = matchAnchoredFrozenArray(constantsSource, "REGISTERED_POST_TYPE_KEYS");
  if (!actualPostTypes || JSON.stringify(actualPostTypes) !== JSON.stringify(postTypeSchema.enum)) {
    throw new Error("contracts_post_type_keys_drift");
  }

  const actualElements = matchAnchoredFrozenArray(constantsSource, "THEME_ELEMENT_NAMES");
  const schemaElements = customizationSchema?.$defs?.styles?.properties?.elements?.propertyNames?.enum;
  if (!actualElements || JSON.stringify(actualElements) !== JSON.stringify(schemaElements)) {
    throw new Error("contracts_element_names_drift");
  }

  const actualBlocks = matchAnchoredFrozenArray(constantsSource, "THEME_BLOCK_TYPES");
  const schemaBlocks = customizationSchema?.$defs?.styles?.properties?.blocks?.propertyNames?.enum;
  if (!actualBlocks || JSON.stringify(actualBlocks) !== JSON.stringify(schemaBlocks)) {
    throw new Error("contracts_block_types_drift");
  }
  const effectiveContextSchema = JSON.parse(
    readRegularUtf8(path.join(contractsDir, "themes/v1/effective-context.schema.json"), "effective_context_schema_unreadable").toString("utf8"),
  );
  const patternBlockTypes = effectiveContextSchema?.properties?.patterns?.items?.properties?.blockTypes;
  if (
    !patternBlockTypes
    || patternBlockTypes.maxItems !== actualBlocks.length
    || JSON.stringify(actualBlocks) !== JSON.stringify(patternBlockTypes.items?.enum)
  ) {
    throw new Error("contracts_effective_context_block_types_drift");
  }

  const constantsDts = readRegularUtf8(path.join(contractDir, "constants.d.mts"), "contract_constants_dts_unreadable").toString("utf8");
  const requiredContractConstants = [
    "REGISTERED_POST_TYPE_KEYS",
    "STATIC_DOCUMENT_PROFILE",
    "THEME_API_VERSION",
    "THEME_BLOCK_TYPES",
    "THEME_COMPATIBILITY",
    "THEME_ELEMENT_NAMES",
    "THEME_LAYER_ORDER",
    "THEME_PRESET_CATEGORIES",
    "THEME_RELEASE_DIGEST_PROFILE",
    "THEME_SLOT_NAMES",
    "THEME_STYLE_CSS_PROPERTIES",
  ];
  for (const name of requiredContractConstants) {
    if (!new RegExp(`^export declare const ${name}\\b`, "m").test(constantsDts)) {
      throw new Error(`contracts_constants_dts_missing:${name}`);
    }
  }
  const reexportBlock = /export\s*\{([\s\S]*?)\}\s*from\s*"\.\/constants\.mjs"\s*;/.exec(contractSource);
  if (!reexportBlock) {
    throw new Error("contracts_theme_api_reexport_missing");
  }
  const reexportedNames = new Set(reexportBlock[1].split(",").map(s => s.trim()).filter(Boolean));
  for (const name of requiredContractConstants) {
    if (!reexportedNames.has(name)) {
      throw new Error(`contracts_theme_api_reexport_missing:${name}`);
    }
  }

  return {
    ok: true,
    checkedFiles: lockedEntries.length,
    pcv: lock.pcv,
    themeApiVersion: lock.themeApiVersion,
    verifiedAgainstCore: Boolean(coreDir),
  };
}

function isCliEntrypoint(metaUrl, argv1 = process.argv[1]) {
  if (typeof argv1 !== "string" || argv1.length === 0) return false;
  try {
    return realpathSync(path.resolve(argv1)) === realpathSync(fileURLToPath(metaUrl));
  } catch {
    return false;
  }
}

function parseCliArgs(argv) {
  let coreDir = process.env.WPX_CORE_DIR;
  let json = false;
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--json") {
      json = true;
      continue;
    }
    if (token === "--core-dir") {
      if (i + 1 >= argv.length || !argv[i + 1]) {
        throw new Error("cli_arguments_invalid");
      }
      coreDir = argv[i + 1];
      i += 1;
      continue;
    }
    throw new Error("cli_arguments_invalid");
  }
  return { coreDir, json };
}

if (isCliEntrypoint(import.meta.url)) {
  try {
    const { coreDir, json } = parseCliArgs(process.argv.slice(2));
    const res = verifyContractsLock({ coreDir });
    if (json) {
      process.stdout.write(`${JSON.stringify(res)}\n`);
    } else {
      process.stdout.write(
        `CONTRACTS_LOCK_PASS files=${res.checkedFiles} pcv=${res.pcv} themeApiVersion=${res.themeApiVersion} coreParity=${res.verifiedAgainstCore}\n`,
      );
    }
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
