---
"@colibri-social/sdk": patch
"@colibri-social/lib": patch
---

Adds `ColibriClient` for bots. `ColibriClient.login` signs in with a handle or DID and an app password, opens the live connection, and emits typed `message`, reaction and member events. Messages, reactions and channels come with methods such as `reply`, `react`, `edit`, `delete` and `send`, and `client.join` accepts an invite code or link. After a reconnect or restart, the client delivers the messages it missed. `FileStore` from `@colibri-social/sdk/file-store` keeps the session and catch-up state in a JSON file. `LiveConnection` adds `watchSpace`, `unwatchSpace`, `watchedSpaces`, `spacesListed` and `refreshSpaces`, and `@colibri-social/lib` adds `tidAt`.
