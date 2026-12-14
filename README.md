# webpagex-theme

Open-source WebpageX themes (`ADR-0059 D1`), starting with the bundled
**Default** theme (`v3.1.0`) published as a standalone reference against
WebpageX **Theme API v2** and **PCV `1.0.0`**.

A theme in this repository uses only WebpageX's documented public contracts:
`PCV 1.0.0` public projections and the type-only Theme API v2 contract in
[`src/contract/theme-api.ts`](src/contract/theme-api.ts). It imports nothing
from WebpageX core (`apps/webpagex`, `apps/control-plane`).

## Contents

- `src/contract/theme-api.ts` & `src/contract/constants.mjs` — Standalone public Theme API v2 contract types and runtime constants.
- `src/themes/default/` — Official `default` theme (`v3.1.0`) extracted from core with zero core imports (`dist/` built via `pnpm run build` for `node_modules` consumers).
- `src/validator/validate-theme.mjs` (`wpx-validate-theme`) — Standalone zero-dependency Theme API v2 validator and reproducible `sourceDigest` calculator.
- `contracts/` & `contracts/contracts.lock.json` — Vendored public JSON Schemas pinned to `webpagex/webpagex` `PCV 1.0.0` with SHA-256 verification.
- `scripts/check-contracts-lock.mjs` — Verifies vendored contracts and checks optional core drift via `--core-dir <path>`.
- `scripts/check-theme-boundary.mjs` — Enforces strict type-only contract imports and zero core or unauthorized package dependencies.

## Quick start

- Requires Node.js `22.18` or later and `pnpm`.

```sh
pnpm install
pnpm run check
```

Check vendored schema parity against a local WebpageX core checkout:

```sh
node scripts/check-contracts-lock.mjs --core-dir ../WebpageX
```

Validate a Theme entrypoint from CLI:

```sh
node src/validator/validate-theme.mjs --theme src/themes/default/theme.ts --json
```

## Validator security model

- `wpx-validate-theme` imports and executes the theme module to collect its exported `ThemeDefinition`; the static source scan (`src/validator/js-lexer.mjs` and `scripts/check-theme-boundary.mjs`) is a lint and defense-in-depth check, not a JavaScript sandbox (for example, dynamic computed property lookups such as `({})[k][k](...)` cannot be blocked purely statically).
- The CLI always imports the theme inside a Node.js `--permission --max-old-space-size=128` child process with an empty environment (`env: {}`), zero filesystem write, child-process, worker-thread, native-addon, network-flag, or FFI permissions, and read-only filesystem access scoped solely to the validator package files, the validator's own `react` dependency (mapped via `node:module` `registerHooks`), and the symlink-checked theme/entrypoint directories — never to any theme ancestor directory or ancestor `package.json`. Exported data is serialized over a nonce-authenticated bounded IPC channel and validated in the unpoisoned parent process.
- If `wpx-validate-theme` is invoked inside an already-restricted `--permission` process without `--allow-child-process`, it fails closed (`theme_sandbox_insufficient`) rather than evaluating untrusted theme code in the validator's own V8 realm.
- **Network caveat:** Node.js `--permission` does not restrict network access (nor full OS CPU/container isolation). Validate untrusted third-party themes inside an isolated, network-disabled container in CI.

## Contributing

Every change goes through a pull request and independent cross-review before
merging.

Licensed under the Apache License, Version 2.0. See `LICENSE`.
