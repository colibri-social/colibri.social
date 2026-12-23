---
"@colibri-social/app": patch
"@colibri-social/lib": patch
"@colibri-social/sdk": patch
---

Update the AT Protocol packages from alpha builds to stable releases. In the SDK, `RemoteSession.fetchHandler` now receives a path typed as `/${string}`, which matches `Agent` in `@atproto/api`.
