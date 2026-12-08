---
"@colibri-social/sdk": patch
"@colibri-social/lib": patch
"@colibri-social/app": patch
---

`ColibriClient.login` labels the account's profile as a bot unless you pass `bot: false`, and Colibri shows the BOT badge for accounts that carry the label. The lexicons move to 2.51.4, which adds the `labels` field to the profile record.

The SDK gains services for the rest of Colibri's data layer: `Messages`, `Uploads`, `Outbox`, `Spaces` and `Emoji`, at `@colibri-social/sdk/messages`, `/uploads`, `/outbox`, `/spaces` and `/emoji`. `ColibriClient` exposes them as `client.messages`, `client.uploads`, `client.outbox`, `client.spaces` and `client.emoji`. Message writes from `Channel`, `MessageRef` and `Reaction` now go through the outbox and retry after short failures. `channel.send` accepts `files`, `message.hide()` hides a message, and `Space` and the new `MemberRef` cover kicks, bans, roles, channels and invitations. `message.unreact` now resolves with nothing. The app's data source is built on these services.
