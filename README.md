# webpagex-theme

Open-source WebpageX themes (ADR-0059 D1), starting with the built-in Default
theme published as a reference.

A theme here uses only WebpageX's documented public contracts: PCV 1.0.0
public projections and the published theme contract. It imports nothing from
WebpageX core (`apps/webpagex`, `apps/control-plane`).

## Working here

- Node.js 22.18 or later; tests run with `node --test`.
- Every change after this first commit goes through a pull request and a
  cross-review by the other developer before it merges.

Licensed under the Apache License, Version 2.0. See `LICENSE`.
