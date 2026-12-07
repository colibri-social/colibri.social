# @colibri-social/lib

Framework-agnostic shared code used by the client and website.

## Getting started

Import it from another workspace package:

```ts
import {} from /* ... */ "@colibri-social/lib";
```

Changes here are picked up automatically by the client and website dev servers. `pnpm build` compiles it to `dist/` with the TypeScript native preview compiler. The published package serves that build.
