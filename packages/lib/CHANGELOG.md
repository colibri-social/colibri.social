# @colibri-social/lib

## 0.4.1

### Patch Changes

- 158b1f8: Animated AVIF files now play in chat and follow the GIF autoplay and loop settings

## 0.4.0

### Minor Changes

- 503553f: New watching activity type

### Patch Changes

- b7826d2: A bridge's history import now shows why it covers a shorter range than you picked, and how many days it covers
- aabd5ea: Member lists of large Spaces show in full right after launch and refresh with fewer requests. On desktop, the open Space also refreshes at once when you return to the app
- 7b2fec6: Messages a bridge imports from earlier history appear in an open channel within a few seconds, and a large import no longer slows down new messages
- 9d98747: Update the AT Protocol packages from alpha builds to stable releases. In the SDK, `RemoteSession.fetchHandler` now receives a path typed as `/${string}`, which matches `Agent` in `@atproto/api`.

## 0.3.3

### Patch Changes

- aa056f0: Orders messages by the placement the AppView assigns, so a reply from a device with a slow clock sorts below its parent and moved messages appear at the bottom of the destination. Read positions and unread markers follow the same order. The SDK exports `placementOf` and `byPlacement`, gives `Message` a `placement`, and orders catch-up and `MessageIndex.latest()` by placement.
- c40c869: Creating a private channel or category keeps you in its audience, so you no longer land on an error screen when your own role isn't picked. Saving channel or category permissions that would hide it from you stops with a message explaining how to keep access.

  Roles you can't change for a member show greyed out, as they do for roles above yours. That covers members at or above your highest role. On a role's members page, those members can't be added or removed. Failed role changes explain why.

  Permission previews match the AppView's override order: the default role's override first, then the other roles' overrides together, where any role's Allow beats any role's Deny, then the member override.

- f13389c: Settings > Appearance has a time format (auto, 12-hour or 24-hour) and a date format (auto, ISO 8601, day first or month first). Your choice applies to every timestamp and syncs to your other devices.

  <!-- whatsnew
  title: Your clock, your way
  icon: clock-circle
  body: Pick 12-hour or 24-hour times and your favorite date format in Settings > Appearance.
  platforms: all
  kind: feature
  -->

- 7030222: Avatars and Space icons can be up to 5 MB, and banners up to 10 MB. Profile images stay within what your PDS accepts. Animated WebP avatars, icons and banners keep their animation. Animated banners and Space icons follow your autoplay, loop and reduced motion settings.

  <!-- whatsnew
  title: Bigger, livelier pictures
  icon: gallery
  body: Avatars and Space icons can be up to 5 MB, banners up to 10 MB, and animated WebP images keep their animation!
  platforms: all
  kind: fix
  -->

- e8db2d5: Space URIs (`at:space/...`) in messages turn into links. Channel, thread and message URIs open in Colibri, and other records open in the record explorer chosen in Advanced settings. Picking a channel after `\#` still inserts its URI as plain text.

## 0.3.2

### Patch Changes

- cc57438: Screen shares of games and other fast-moving content look cleaner, and a share stops uploading while nobody is watching it. On Windows, shares use the graphics card's encoder, the picture arrives about half a second sooner, and the yellow capture border stays away when a game enters or leaves fullscreen. Viewers keep a share's sound and picture in sync, and a viewer on an unsteady connection settles on one quality.

  <!-- whatsnew
  title: At any rate...
  icon: gamepad-minimalistic
  body: Screen shares of games and other fast-moving content should look cleaner, and a share stops uploading while nobody is watching it.
  platforms: desktop
  kind: fix
  -->

- bf8b852: When Colibri signs you out on its own, it now records why your sign-in server ended the session and how long the session lasted, so early sign-outs can be tracked down.
- 693311a: Adds `ColibriClient` for bots. `ColibriClient.login` signs in with a handle or DID and an app password, opens the live connection, and emits typed `message`, reaction and member events. Messages, reactions and channels come with methods such as `reply`, `react`, `edit`, `delete` and `send`, and `client.join` accepts an invite code or link. After a reconnect or restart, the client delivers the messages it missed. `FileStore` from `@colibri-social/sdk/file-store` keeps the session and catch-up state in a JSON file. `LiveConnection` adds `watchSpace`, `unwatchSpace`, `watchedSpaces`, `spacesListed` and `refreshSpaces`, and `@colibri-social/lib` adds `tidAt`.
- 879e879: `ColibriClient.login` labels the account's profile as a bot unless you pass `bot: false`, and Colibri shows the BOT badge for accounts that carry the label. The lexicons move to 2.51.4, which adds the `labels` field to the profile record.

  The SDK gains services for the rest of Colibri's data layer: `Messages`, `Uploads`, `Outbox`, `Spaces` and `Emoji`, at `@colibri-social/sdk/messages`, `/uploads`, `/outbox`, `/spaces` and `/emoji`. `ColibriClient` exposes them as `client.messages`, `client.uploads`, `client.outbox`, `client.spaces` and `client.emoji`. Message writes from `Channel`, `MessageRef` and `Reaction` now go through the outbox and retry after short failures. `channel.send` accepts `files`, `message.hide()` hides a message, and `Space` and the new `MemberRef` cover kicks, bans, roles, channels and invitations. `message.unreact` now resolves with nothing. The app's data source is built on these services.

- 4931402: Hold messages and reactions that would go over the AppView's rate limits. Once a few messages wait, the composer turns red and sending again asks you to slow down. A message the AppView drops for going too fast shows as not sent, with Retry and Delete.
- eaddaaf: Settings has an Accessibility page. Reduce motion can follow your device, stay on, or stay off, and the choice syncs across your devices. The animated images setting moves there from Chat and now covers custom emoji, profile pictures, banners and role badges as well as GIFs. Haptics moves there from Appearance.
- f569492: Adds the first release of the Colibri SDK for bots and integrations. It provides the view types for messages, channels and Spaces, node selection, and the request layer the Colibri app uses, which retries failed requests. The shared library is now published to npm so the SDK can depend on it.

## 0.3.0

### Minor Changes

- 310110d: Mention someone by typing or pasting `@` followed by their DID, such as `@did:plc:...`, and the composer turns it into a mention that shows their name or handle. Type `\` before `@`, `#` or `:` and pick from the list to insert the raw ID instead: a member's DID, a role's ID, a bridged user's ID, a channel's address, or an emoji shortcode that stays as text. Pasted or typed links to channels, threads, messages and emoji packs now show as chips in the composer, and badge tooltips open on the first hover.

### Patch Changes

- b0dc503: A Space you create now shows up right away on your other signed-in devices, without a reload.
- 323dd3a: Owners of a Space hosted on their own account can add their server's rate limit bypass key under **Manage Space** > **Hosting**. Colibri checks the key with the server before it saves it, then bridges and history imports for the Space skip the server's rate limits. The Hosting page shows when the server stops accepting the key, and the key can be replaced or removed there.
- 0fdd308: Opening a Space loads every channel's threads with one request. Confirm dialogs opened from inside another dialog keep keyboard focus. Swiping a drawer closed on Android no longer throws an error. The live connection asks you to grant missing access when your sign-in lacks it, and it waits out a stalled browser storage. On Mac, a file picker that can't open no longer closes Colibri. On Linux, Colibri prints why it can't start, and it no longer crashes, when its files are missing.
- e71046e: `¯\_(ツ)_/¯` now shows as typed, with its backslash, and no longer turns the text around it italic

## 0.2.4

### Patch Changes

- b50488e: WebM videos built to crash the app no longer freeze it during playback. Uploads get cleaned before they're sent, and videos already posted show "This video can't be played" instead.
- d34355f: Create Space now stops you from using the account you are signed in with as the Space's account, and asks for an account made for the Space or a brand account.
- 12ff04f: Sending a message no longer signs you out when your account server turns down a Space write.
- 5e59ccf: Keep people signed in when their account provider briefly can't reach Colibri, retry sign-in once in that case, and fill in the handle used last time on the sign-in screen
- 579f785: In a Space that requires join approval, members with the Manage approvals permission can create invite links that skip approval. People who join with such a link become members right away, and other links still send a join request. The invite list shows which links skip approval, and invite cards in chat show "Request to join" only for links that need approval.

## 0.2.3

### Patch Changes

- 4fb194e: Tests run on Vitest 5.1.2.
- 2057d47: Moves to `@colibri-social/lexicons` 2.46.0, which publishes the federation lexicons. The app now takes the `actor.appview` and `actor.remoteSpace` NSIDs and the federation fields of `listCommunities` and `getCommunity` from the lexicons. The website's lexicon reference includes the federation methods and records, the AppView specification lists the `social.colibri.beta.federation` methods and the `federation` feature, and the federation page covers `NotJoined`, `ActingForNotAllowed`, the blocks and mutes a receiving AppView applies, and the delivery retry rules.
- 841a3cf: Signing out because a session ended no longer sends a crash report, and a failed sign-in renewal caused by an unreachable server is reported as unreachable. Voice teardown no longer reports a stopped queue.
- 3a3f67d: Add a server picker to the Advanced settings page and an unreachable state for Spaces whose server doesn't answer, and reject server addresses with spaces or invalid host names

## 0.2.2

### Patch Changes

- 2ac8a4d: Send space URIs in the `at:space/` form the current Spaces PDS expects, and keep reading the older `at://{did}/space/...` form

## 0.2.1

### Patch Changes

- 23ffdef: Read space URIs in both the `at://{did}/space/...` and the `at:space/{did}/...` form, and send the legacy form only while the AppView lists the `legacySpaceUris` feature

## 0.2.0

### Minor Changes

- 1f3ab7f: Adds control over link previews at every level. Authors can hide the preview on a link they posted, one at a time or all at once, and bring it back later. A new dismiss button appears on hover over a preview card, and a Link Previews entry in the message menu lists every link so previews can be reviewed and restored. A toggle in the composer sets whether previews are attached before a message is sent, seeded from a new preference for what that toggle should default to.

  Moderators holding `message.hide` get the same per-link control through two new procedures, `social.colibri.community.suppressMessageEmbeds` and `unsuppressMessageEmbeds`, recorded on the community's moderation log. Author and moderator suppression are tracked separately and each side can only undo its own, so a moderator can never restore a preview its author chose to hide, and an author can never restore one a moderator hid.

  Community owners can turn previews off for a whole community from a new Messages section in community settings, and each channel can override that with its own show, hide, or follow-the-community setting. Turning previews off applies to messages already in the channel and skips fetching their metadata entirely.

  Inline images and GIFs are unaffected.

  <!-- whatsnew
  title: Turn off link previews
  icon: link-break-fill
  body: Hide the preview card on any link you post, one at a time or all of them, and change your mind later. Moderators can hide previews too, and community owners can switch them off per community or per channel.
  platforms: all
  kind: feature
  -->

### Patch Changes

- 75e5b3b: Scopes What's New entries to the platforms they apply to. Every whatsnew block in a changeset now carries a required `platforms:` key holding a comma-separated list of `web`, `ios`, `android`, `macos`, `windows` and `linux`, with `all`, `mobile` and `desktop` as shorthands. The in-app popup and the What's New settings page render only the entries that name the platform the app is running on, and the App Store and Play release notes are rendered per platform through a new required `--platform` flag, falling back to a generic line when a release has nothing for that store.

## 0.1.0

### Minor Changes

- 1a88b5d: Add community banners

  <!-- whatsnew
  title: Community banners
  icon: image-fill
  body: Set a community banner to be displayed in the channel sidebar.
  kind: feature
  -->

- fd0c7c7: Adds a "What's New" popup that appears once per release, listing the features and fixes that shipped, plus a settings page with the last five releases.

  <!-- whatsnew
  title: What's New popup
  icon: sparkle-fill
  body: This popup you're seeing!
  kind: feature
  -->

### Patch Changes

- 764a8bc: Adds new badge types, a preferred badge selector, and a support page
- 66c6c75: Rework channel message scrolling around a single anchor controller

  <!-- whatsnew
  title: Smoother Older Message Loading
  icon: arrow-line-up-fill
  body: Scrolling up to load older messages in a channel no longer jumps your view around, and late-loading images no longer shift what you are reading.
  kind: fix
  -->

- 36cc84a: Fixes the list of members shown in a voice channel being wrong: people who had already left lingering in the list, people who were connected missing from it, and mute or deafen badges disappearing. The member list the AppView returns when a community loads is now treated as the source of truth and re-applied whenever fresh data arrives, so a join or leave missed while the connection was down repairs itself instead of staying wrong for the rest of the session. This was most noticeable right after joining a community, where none of a channel's voice activity showed up at all.

  Also fixes leaving a call clearing everyone else's mute and deafen icons, moderator-applied server mutes not showing until the next voice event, and a member's voice channel from one community leaking into another community's sidebar.

  <!-- whatsnew
  title: Accurate voice channel member lists
  icon: users-three-fill
  body: Voice channels now show exactly who is in them, and keep it accurate through connection drops.
  kind: fix
  -->

- 5258c62: Fixes issues related to FCM notifications and pings in-app
- 7058ba3: Fixes issues with banners: users were unable to remove pictures and banners, and banners in the UI wouldn't live-update.

  <!-- whatsnew
  title: Live Banner Updates
  icon: image-fill
  body: Updates made to a community's banner are now shown right away.
  kind: fix
  -->

- 297bf92: Adds support for web push notifications for all messages
- 733fa34: Improves blockquote handling

  <!-- whatsnew
  title: Blockquotes
  icon: quotes-fill
  body: Improves the way blockquotes are handled in the chat input
  kind: fix
  -->

- 618b27f: Fixes formatting markers being scrambled when a message is reopened for editing. A list item that started with an inline style came back inside out (`- **Test**` turned into `**- Test**`), which also corrupted the facets once the edit was saved. Headings and subtext were affected the same way whenever the inline style covered only part of the line, and copying a styled list item to the clipboard produced the same wrong text.

  <!-- whatsnew
  title: Editing formatted lists
  icon: list-bullets-fill
  body: Editing a message that contains a bold or italic list item no longer scrambles the formatting.
  kind: fix
  -->

## 0.1.0-rc.6

### Patch Changes

- 66c6c75: Rework channel message scrolling around a single anchor controller

  <!-- whatsnew
  title: Smoother Older Message Loading
  icon: arrow-line-up-fill
  body: Scrolling up to load older messages in a channel no longer jumps your view around, and late-loading images no longer shift what you are reading.
  kind: fix
  -->

## 0.1.0-rc.5

### Patch Changes

- 36cc84a: Fixes the list of members shown in a voice channel being wrong: people who had already left lingering in the list, people who were connected missing from it, and mute or deafen badges disappearing. The member list the AppView returns when a community loads is now treated as the source of truth and re-applied whenever fresh data arrives, so a join or leave missed while the connection was down repairs itself instead of staying wrong for the rest of the session. This was most noticeable right after joining a community, where none of a channel's voice activity showed up at all.

  Also fixes leaving a call clearing everyone else's mute and deafen icons, moderator-applied server mutes not showing until the next voice event, and a member's voice channel from one community leaking into another community's sidebar.

  <!-- whatsnew
  title: Accurate voice channel member lists
  icon: users-three-fill
  body: Voice channels now show exactly who is in them, and keep it accurate through connection drops.
  kind: fix
  -->

- 618b27f: Fixes formatting markers being scrambled when a message is reopened for editing. A list item that started with an inline style came back inside out (`- **Test**` turned into `**- Test**`), which also corrupted the facets once the edit was saved. Headings and subtext were affected the same way whenever the inline style covered only part of the line, and copying a styled list item to the clipboard produced the same wrong text.

  <!-- whatsnew
  title: Editing formatted lists
  icon: list-bullets-fill
  body: Editing a message that contains a bold or italic list item no longer scrambles the formatting.
  kind: fix
  -->

## 0.1.0-rc.4

### Patch Changes

- 7058ba3: Fixes issues with banners: users were unable to remove pictures and banners, and banners in the UI wouldn't live-update.

  <!-- whatsnew
  title: Live Banner Updates
  icon: image-fill
  body: Updates made to a community's banner are now shown right away.
  kind: fix
  -->

## 0.1.0-rc.3

### Minor Changes

- 1a88b5d: Add community banners

  <!-- whatsnew
  title: Community banners
  icon: image-fill
  body: Set a community banner to be displayed in the channel sidebar.
  kind: feature
  -->

- fd0c7c7: Adds a "What's New" popup that appears once per release, listing the features and fixes that shipped, plus a settings page with the last five releases.

  <!-- whatsnew
  title: What's New popup
  icon: sparkle-fill
  body: This popup you're seeing!
  kind: feature
  -->

### Patch Changes

- 733fa34: Improves blockquote handling

  <!-- whatsnew
  title: Blockquotes
  icon: quotes-fill
  body: Improves the way blockquotes are handled in the chat input
  kind: fix
  -->

## 0.0.2-rc.2

### Patch Changes

- 5258c62: Fixes issues related to FCM notifications and pings in-app

## 0.0.2-rc.1

### Patch Changes

- 764a8bc: Adds new badge types, a preferred badge selector, and a support page

## 0.0.2-rc.0

### Patch Changes

- 297bf92: Adds support for web push notifications for all messages
