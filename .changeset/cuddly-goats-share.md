---
"@colibri-social/sdk": patch
"@colibri-social/app": patch
---

Images and files upload again for accounts on providers that only pass JSON through, such as Blacksky. While Colibri hosts an account's Space data, uploads go straight to the AppView and fall back to the account's provider. `Transport` has a new `appViewUpload()` method and an `uploadFetch` option for reporting progress.
