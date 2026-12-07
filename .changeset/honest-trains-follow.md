---
"@colibri-social/sdk": patch
"@colibri-social/app": patch
---

Adds record writes, Space access grants and account tools to the SDK. `Records` writes messages, reactions and other records into Spaces and routes each call to the PDS or the AppView, depending on where the account's data lives. The SDK also exports the preferences Space, federation with other AppViews, account deletion, ownership transfer and read positions.
