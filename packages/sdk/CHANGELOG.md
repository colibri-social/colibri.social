# @colibri-social/sdk

## 0.2.0

### Minor Changes

- 94172b5: Bluesky links can open in Parfait, and Deer Social is removed from the list of apps

  <!-- whatsnew
  title: Parfait joins the menu
  icon: link-round
  body: Bluesky links can now open in Parfait! Pick it as your Bluesky app of choice in Settings > Chat.
  platforms: all
  kind: feature
  -->

### Patch Changes

- 0e1386c: Images and files upload again for accounts on providers that only pass JSON through, such as Blacksky. While Colibri hosts an account's Space data, uploads go straight to the AppView and fall back to the account's provider. `Transport` has a new `appViewUpload()` method and an `uploadFetch` option for reporting progress.
- b7826d2: A bridge's history import now shows why it covers a shorter range than you picked, and how many days it covers
- dbb1d2d: Bots can send, reply with and edit messages without link previews by passing `suppressedEmbeds` next to `text` and `facets`.
- e71fad0: Live reactions added through a bridge show the name of the person who reacted
- aabd5ea: Member lists of large Spaces show in full right after launch and refresh with fewer requests. On desktop, the open Space also refreshes at once when you return to the app
- 7b2fec6: Messages a bridge imports from earlier history appear in an open channel within a few seconds, and a large import no longer slows down new messages
- 5fe44d6: The outbox retries writes after a rejected session, and retried sends get a new record key unless an earlier try may have landed
- 9d98747: Update the AT Protocol packages from alpha builds to stable releases. In the SDK, `RemoteSession.fetchHandler` now receives a path typed as `/${string}`, which matches `Agent` in `@atproto/api`.
- 7df5dc2: Adds reordering for emoji packs with synched order across devices

  <!-- whatsnew
  title: Pack it up
  icon: smile-circle
  body: You can now reorder your emoji packs! Head to Settings > My emoji packs, then hit "Reorder Packs".
  platforms: all
  kind: feature
  -->

- 0957f85: Connections return to the fastest server after a server restart
- Updated dependencies [503553f]
- Updated dependencies [b7826d2]
- Updated dependencies [aabd5ea]
- Updated dependencies [7b2fec6]
- Updated dependencies [9d98747]
  - @colibri-social/lib@0.4.0

## 0.1.3

### Patch Changes

- aa056f0: Orders messages by the placement the AppView assigns, so a reply from a device with a slow clock sorts below its parent and moved messages appear at the bottom of the destination. Read positions and unread markers follow the same order. The SDK exports `placementOf` and `byPlacement`, gives `Message` a `placement`, and orders catch-up and `MessageIndex.latest()` by placement.
- f13389c: Settings > Appearance has a time format (auto, 12-hour or 24-hour) and a date format (auto, ISO 8601, day first or month first). Your choice applies to every timestamp and syncs to your other devices.

  <!-- whatsnew
  title: Your clock, your way
  icon: clock-circle
  body: Pick 12-hour or 24-hour times and your favorite date format in Settings > Appearance.
  platforms: all
  kind: feature
  -->

- Updated dependencies [aa056f0]
- Updated dependencies [c40c869]
- Updated dependencies [f13389c]
- Updated dependencies [7030222]
- Updated dependencies [e8db2d5]
  - @colibri-social/lib@0.3.3

## 0.1.2

### Patch Changes

- 693311a: Adds `ColibriClient` for bots. `ColibriClient.login` signs in with a handle or DID and an app password, opens the live connection, and emits typed `message`, reaction and member events. Messages, reactions and channels come with methods such as `reply`, `react`, `edit`, `delete` and `send`, and `client.join` accepts an invite code or link. After a reconnect or restart, the client delivers the messages it missed. `FileStore` from `@colibri-social/sdk/file-store` keeps the session and catch-up state in a JSON file. `LiveConnection` adds `watchSpace`, `unwatchSpace`, `watchedSpaces`, `spacesListed` and `refreshSpaces`, and `@colibri-social/lib` adds `tidAt`.
- 8d7a173: Turns the SDK's transport, node directory and live connection into the `Transport`, `NodeDirectory` and `LiveConnection` classes. A transport finds and measures the AppView's nodes on its own, and a live connection watches every Space the account belongs to and reports messages, reactions and member changes as named events.
- 879e879: `ColibriClient.login` labels the account's profile as a bot unless you pass `bot: false`, and Colibri shows the BOT badge for accounts that carry the label. The lexicons move to 2.51.4, which adds the `labels` field to the profile record.

  The SDK gains services for the rest of Colibri's data layer: `Messages`, `Uploads`, `Outbox`, `Spaces` and `Emoji`, at `@colibri-social/sdk/messages`, `/uploads`, `/outbox`, `/spaces` and `/emoji`. `ColibriClient` exposes them as `client.messages`, `client.uploads`, `client.outbox`, `client.spaces` and `client.emoji`. Message writes from `Channel`, `MessageRef` and `Reaction` now go through the outbox and retry after short failures. `channel.send` accepts `files`, `message.hide()` hides a message, and `Space` and the new `MemberRef` cover kicks, bans, roles, channels and invitations. `message.unreact` now resolves with nothing. The app's data source is built on these services.

- 4931402: Hold messages and reactions that would go over the AppView's rate limits. Once a few messages wait, the composer turns red and sending again asks you to slow down. A message the AppView drops for going too fast shows as not sent, with Retry and Delete.
- 26dd3fb: When you ban someone, you can hide their messages from the last hour, 24 hours, 7 days, or all time.
- 26b8727: Adds record writes, Space access grants and account tools to the SDK. `Records` writes messages, reactions and other records into Spaces and routes each call to the PDS or the AppView, depending on where the account's data lives. The SDK also exports the preferences Space, federation with other AppViews, account deletion, ownership transfer and read positions.
- d6a0daf: Adds the live event socket to the SDK. Bots can now receive messages, reactions, member changes and other Space events as they happen, with reconnects, node drains and Spaces on other servers handled for them. The SDK also exports the emoji and synced preference types.
- 9c03590: `ColibriClient.login` retries the bot label once before connecting, so the AppView keeps the bot out of the default Space
- f569492: Adds the first release of the Colibri SDK for bots and integrations. It provides the view types for messages, channels and Spaces, node selection, and the request layer the Colibri app uses, which retries failed requests. The shared library is now published to npm so the SDK can depend on it.
- c98a39d: Bots can read a channel's name and the permissions they hold in it. Before the first event from a channel, the client fetches the channel once, and live events keep the name and permissions current.

  Bots can moderate messages directly. They can hide a message with a reason, remove its link previews, and ban the author from the same message. New events report bans, kicks, unbans, hidden messages, and channels that were created, changed, or deleted.

- Updated dependencies [cc57438]
- Updated dependencies [bf8b852]
- Updated dependencies [693311a]
- Updated dependencies [879e879]
- Updated dependencies [4931402]
- Updated dependencies [eaddaaf]
- Updated dependencies [f569492]
  - @colibri-social/lib@0.3.2
