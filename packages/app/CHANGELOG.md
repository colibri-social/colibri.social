# @colibri-social/app

## 0.5.1

### Patch Changes

- 270254d: Strikethrough, bold, italic and underline now apply to times, mentions, roles and channels in messages
- afd8a38: GIFs with a play limit no longer use up their plays while they are scrolled out of view
- 82c0b8b: Messages can now be forwarded to voice channels
- 011c91b: Adds a backspace button to the emoji picker on mobile
- 1b47f23: The desktop and mobile apps now identify themselves as `Colibri/<version>` in their user agent
- a51a91e: Fixes the keyboard reopening on Android when closing it in a dialog
- b0f70f6: Channels and threads now open at the first unread message after you switch Spaces
- b14face: Channel sidebar keeps its rounded corner on Windows and Linux when a Space has a banner
- 9905da4: Supporter badges no longer show a dollar amount in their label
- 38a98d2: Microphones and screen share audio now send at a higher quality, and screen share audio is in stereo
- 2255744: The Windows taskbar icon now shows how many unread pings you have
- 30b5a1e: Voice channels only light up for mentions and replies. Mentions, replies and new messages in threads you joined now show on the Space, and threads with unread mentions always stay in the channel list
- 8e49616: Signing in from the badges docs page returns you to that page
- 4381426: Opening a channel link from a thread on mobile no longer leaves the old thread behind it
- 158b1f8: Animated AVIF files now play in chat and follow the GIF autoplay and loop settings
- Updated dependencies [270254d]
- Updated dependencies [afd8a38]
- Updated dependencies [82c0b8b]
- Updated dependencies [011c91b]
- Updated dependencies [b0f70f6]
- Updated dependencies [b14face]
- Updated dependencies [9905da4]
- Updated dependencies [30b5a1e]
- Updated dependencies [b066f0d]
- Updated dependencies [8e49616]
- Updated dependencies [158b1f8]
  - @colibri-social/ui@0.4.1
  - @colibri-social/lib@0.4.1

## 0.5.0

### Minor Changes

- 503553f: New watching activity type
- 412b448: Adds Discord-style keyboard navigation, including Alt+Up/Down for moving between channels, Ctrl+Alt+Up/Down for moving between Spaces, and Alt+Shift+Up/Down for moving to unread channels.

  <!-- whatsnew
  title: Keyture Comforts
  icon: keyboard
  body: Sophisticated keyboard navigation is now in Colibri! Press Ctrl+/ or Command+/ to get started!
  platforms: desktop
  kind: feature
  -->

- 7df5dc2: Adds reordering for emoji packs with synched order across devices

  <!-- whatsnew
  title: Pack it up
  icon: smile-circle
  body: You can now reorder your emoji packs! Head to Settings > My emoji packs, then hit "Reorder Packs".
  platforms: all
  kind: feature
  -->

- 94172b5: Bluesky links can open in Parfait, and Deer Social is removed from the list of apps

  <!-- whatsnew
  title: Parfait joins the menu
  icon: link-round
  body: Bluesky links can now open in Parfait! Pick it as your Bluesky app of choice in Settings > Chat.
  platforms: all
  kind: feature
  -->

### Patch Changes

- 97ca858: Alt text in the image viewer is easier to read. Images now end above the collapsed text, and the text has a dark background when it covers an image, such as after you expand it or zoom in.
- 5e2c410: On desktop, going back from a channel or another thread reopens the thread you came from, at the place you were reading
- d777e60: Threads you are not in have a "Follow thread" option in their menu, so you can follow a thread without posting in it
- 45265b2: The "Reconnecting" card no longer appears while Colibri is in the background or its window is unfocused
- e31d668: Creating another category, voice channel, or other completed admin screen right after one succeeds now starts fresh instead of reusing the previous form state.
- 0e1386c: Images and files upload again for accounts on providers that only pass JSON through, such as Blacksky. While Colibri hosts an account's Space data, uploads go straight to the AppView and fall back to the account's provider. `Transport` has a new `appViewUpload()` method and an `uploadFetch` option for reporting progress.
- 3078bb9: Adds a configurable keyboard shortcut handler with support for custom bindings and physical/logical layouts.
- 504d612: Screen share quality presets now send the matching 16:9 size, so 1080p sends a 16:9 window at 1920x1080 instead of a smaller picture such as 1080x608. Sources with another shape fit inside that size.
- d339ab0: Members and roles now show up in a Space you just created, and the member lists offer another try when loading fails
- b7826d2: A bridge's history import now shows why it covers a shorter range than you picked, and how many days it covers
- af5ce35: Smoother first pane swipe after returning to the app: refreshing data waits until the swipe ends, and Space refreshes run a few at a time
- ceb51ef: Spaces now open on the topmost text channel on desktop when you haven't visited one yet
- de9de37: Ownership transfers now show up right away for the new owner and on the previous owner's other devices
- da5e468: The microphone list on Android shows each microphone once, with a clear name
- 5fe44d6: Messages that failed to send stay where you wrote them, and messages sent while your sign-in refreshes go through on their own
- f02bd56: The default avatar saved when you skip choosing a picture fills the whole square on every device
- d6a7fb5: Bluesky post avatars no longer turn into a blue square on Linux
- 2040935: The Support Colibri settings page now shows in every non-store build
- e804588: Messages sent right after each other stay in the order you sent them.
- 6b4443d: Web tiles hosted on Bluesky PDSes load their preview and start again
- e71fad0: Live reactions added through a bridge show the name of the person who reacted
- 5c6b65a: Links and handles in profile bios are detected more accurately. Text such as "node.js" or "@ana" stays plain text, and links and handles inside brackets, inside quotes, or right after an emoji work.
- 5de64ce: Shift-click an emoji in the message composer's emoji picker on desktop to insert it and keep the picker open, so you can add several emoji in a row. On desktop the emoji categories now sit in a column on the left, with your Space emoji packs above a divider and the standard categories below. Clicking a category scrolls smoothly to it, and works while you search.

  <!-- whatsnew
  title: This message is big enough for the two of us
  icon: sticker-smile-circle
  body: Shift-click in the emoji picker to add several emoji in a row!
  platforms: web, desktop
  kind: feature
  -->

- aabd5ea: Member lists of large Spaces show in full right after launch and refresh with fewer requests. On desktop, the open Space also refreshes at once when you return to the app
- 5de64ce: The scrollbar in the settings list and the inbox on mobile starts below the title bar.
- 583c2e3: Voice calls on iOS restart other people's audio once the call takes over the speaker, and a volume above 100% falls back to 100% while iOS holds the call audio instead of going silent.
- a3a1640: Channels, threads and Spaces with pings now also show as unread, and muted ones only show the ping count
- 45fbc56: Switching to a Space now marks its open channel as read when you land at the newest message
- 440a06c: List rows in settings and menus are 4px taller on mobile, which makes them easier to tap
- c2c73f2: Messages in the open channel no longer show a popup while a thread is open next to it
- 02b7e59: The microphone and speaker can be picked in the settings outside a voice channel, and "System default" can be selected again
- 9d98747: When Colibri wakes up on a slow or unreliable connection, it keeps holding requests until your PDS answers, and tries one more every three seconds. Rejected requests no longer pile up in a burst that can trip Fail2ban on a self-hosted PDS.
- ce4de51: Moving a thread takes everyone viewing it to the new channel, old links to a moved thread open it, and threads you were mentioned in stay in your sidebar
- 5de64ce: Fixed messages showing more than one action toolbar at once on desktop, mostly after reacting or while scrolling. Only the message under the pointer, or the one whose menu is open, shows its toolbar now, and the toolbar follows the pointer as the list scrolls.

  <!-- whatsnew
  title: Last toolbar standing
  icon: cursor
  body: Reacting or scrolling no longer leaves extra message toolbars behind!
  platforms: macos
  kind: fix
  -->

- 978f0bc: Firefox on Android no longer shows an empty band under the message composer and the tab bar.
- afd4ba0: Fixed a variety of minor annoying edge cases with keyboard navigation
- 0becbe3: Fix the screen getting stuck halfway when you swipe left on a message while its channel is still sliding open
- f0099e4: Scrolling on Android starts right away when your finger lands on a long message.
- 7b2fec6: Messages a bridge imports from earlier history appear in an open channel within a few seconds, and a large import no longer slows down new messages
- 9d98747: Update the AT Protocol packages from alpha builds to stable releases. In the SDK, `RemoteSession.fetchHandler` now receives a path typed as `/${string}`, which matches `Agent` in `@atproto/api`.
- b6ff529: Channel and thread previews no longer show hidden messages when you turned hidden messages off, and update right away when a message gets hidden
- eb44938: Debug information and the Advanced settings page now show the current Colibri version instead of an outdated one.
- f5e5ad7: Channels and threads reopen where you left off when you switch away and come back
- 8432eb5: Your first message in a Space now shows your own name and avatar while it sends. People who just joined a Space show their name in the typing indicator before they post anything.
- edd2f22: Images keep up to 4096 pixels on their longest side when you upload them, up from 2560. Small PNG, GIF and BMP images, such as pixel art, no longer lose detail to compression.
- 08972d3: Messages that arrive while Colibri is in the background now get an unread marker, and the open channel waits there until you come back
- edc269f: Changing your online status during a call no longer hides you from the voice channel
- cacff3d: Fixed "Try again" doing nothing after the member list failed to load
- 4181066: Fixes performance issues with and adds animations for moving between channels via keyboard navigation; threads are no longer skipped over when navigating via keyboard
- 0957f85: Connections return to the fastest server after a server restart
- 08972d3: Messages that were already moved can be moved again, or back to where they came from
- 9013d46: Replies to a hidden message no longer show its text
- 3afa126: Adds option to hide the equipped badge entirely
- 758666f: Videos show a thumbnail in the message composer before you send them
- c70e025: Fixes starting a thread on a message that was moved from another channel or thread, and reacting to a moved message at the top of its thread
- 740d9b2: Closing the keyboard on Android with the back gesture or back button now also takes focus off the message field, so tapping it again brings the keyboard back.
- a50e389: Timestamps now read in English to match the app, while keeping the date order and 12-hour or 24-hour clock from your region settings.
- 95c398d: With developer mode on, right-clicking a role mention, a role on a profile, a role in Space settings, or an emoji pack, web tile, channel, thread or message chip on desktop shows options to copy its AT-URI or open it in your record explorer. On desktop, the role settings page also shows its own developer box with Copy AT-URI and the explorer link. In Space settings, the developer box now copies the Space's DID.
- 13060db: Space icons in the sidebar show when people are in a voice channel or sharing their screen. Animated Space icons and banners play only while you hover over them, or press them on touch screens.

  <!-- whatsnew
  title: See where the party is
  icon: volume-loud
  body: Space icons in the sidebar now show when people are in a voice channel or sharing their screen.
  platforms: all
  kind: feature
  -->

- 81b88a3: Fix channels and threads staying unread after you mark them as read without opening them, or from a notification, and channels staying unread on your other devices after you read them
- 5149ea0: Changes the PDSls links from pdsls.dev to pds.ls
- d198f0e: Clicking the reply preview on a moved message opens the original message in its channel or Space
- ac4c268: System tray/status bar support, including a "Close to tray" setting in Settings > Advanced.

  <!-- whatsnew
  title: Here when you need me
  icon: inbox-in
  body: Colibri can now close to your system tray, letting you continue to receive notifications and open back up whenever you need it.
  platforms: desktop
  kind: feature
  -->

- 2dee2e2: Jumping to a message now highlights it when reduced motion is on, and touching the screen right after the jump no longer cancels the highlight.
- 334c654: Join pinged threads from loaded notifications too, retry a failed auto-join once
- 7d8cf10: Consecutive lines of emoji in a message sit closer together, so emoji grids such as game results read as one block. Copied text keeps the original line breaks.
- 0dbf1c0: Added fuzzy matching for channel and role typeaheads. Channel suggestions are now listed by set order.
- a1a1816: Inviting people from the Space menu now lets you choose when the link expires, how often it can be used, and whether it skips join approval before the link is created.
- Updated dependencies [503553f]
- Updated dependencies [d777e60]
- Updated dependencies [d5c0ca0]
- Updated dependencies [0e1386c]
- Updated dependencies [412b448]
- Updated dependencies [b7826d2]
- Updated dependencies [380acb4]
- Updated dependencies [dbb1d2d]
- Updated dependencies [f02bd56]
- Updated dependencies [d6a7fb5]
- Updated dependencies [e71fad0]
- Updated dependencies [3497740]
- Updated dependencies [5de64ce]
- Updated dependencies [aabd5ea]
- Updated dependencies [8c4e09c]
- Updated dependencies [5de64ce]
- Updated dependencies [a3a1640]
- Updated dependencies [440a06c]
- Updated dependencies [02b7e59]
- Updated dependencies [5de64ce]
- Updated dependencies [978f0bc]
- Updated dependencies [afd4ba0]
- Updated dependencies [0becbe3]
- Updated dependencies [7b2fec6]
- Updated dependencies [5fe44d6]
- Updated dependencies [64010cf]
- Updated dependencies [9d98747]
- Updated dependencies [d6a3fa9]
- Updated dependencies [f5e5ad7]
- Updated dependencies [7df5dc2]
- Updated dependencies [08972d3]
- Updated dependencies [f8315ee]
- Updated dependencies [a179bcd]
- Updated dependencies [4181066]
- Updated dependencies [0957f85]
- Updated dependencies [9013d46]
- Updated dependencies [c70e025]
- Updated dependencies [12a0233]
- Updated dependencies [95c398d]
- Updated dependencies [13060db]
- Updated dependencies [94172b5]
- Updated dependencies [5149ea0]
- Updated dependencies [ac4c268]
- Updated dependencies [020fe0a]
- Updated dependencies [2dee2e2]
- Updated dependencies [7d8cf10]
- Updated dependencies [0dbf1c0]
  - @colibri-social/lib@0.4.0
  - @colibri-social/ui@0.4.0
  - @colibri-social/sdk@0.2.0

## 0.4.0

### Minor Changes

- f13389c: Settings > Appearance has a time format (auto, 12-hour or 24-hour) and a date format (auto, ISO 8601, day first or month first). Your choice applies to every timestamp and syncs to your other devices.

  <!-- whatsnew
  title: Your clock, your way
  icon: clock-circle
  body: Pick 12-hour or 24-hour times and your favorite date format in Settings > Appearance.
  platforms: all
  kind: feature
  -->

### Patch Changes

- d8926dc: Screen shares in a call can open in their own window from the stream's context menu on macOS, Windows, Linux and the web. While the window is open, the stream leaves the call view in the main window. The window can go fullscreen from its button, a double click or the system controls, and Escape leaves fullscreen. It keeps playing while you move around the app and closes when the share ends.
- 7d0d892: The online status menu in your profile stays open after you pick a status, so you can see the change and pick again.
- bb85e96: Shows the participant's avatar while a video loads when you switch back to a voice channel, and resumes the video sooner.
- 7f01c6e: Emoji in reactions, emoji suggestions, role badges and the message action bar show in full again instead of losing a slice off their top edge.
- 4f85056: Calls that can't connect, a blocked microphone, screen shares that fail to start or show no picture, and Windows captures that stay black now send a report to the crash reporter. Healthy calls send nothing.
- aa056f0: Orders messages by the placement the AppView assigns, so a reply from a device with a slow clock sorts below its parent and moved messages appear at the bottom of the destination. Read positions and unread markers follow the same order. The SDK exports `placementOf` and `byPlacement`, gives `Message` a `placement`, and orders catch-up and `MessageIndex.latest()` by placement.
- c40c869: Creating a private channel or category keeps you in its audience, so you no longer land on an error screen when your own role isn't picked. Saving channel or category permissions that would hide it from you stops with a message explaining how to keep access.

  Roles you can't change for a member show greyed out, as they do for roles above yours. That covers members at or above your highest role. On a role's members page, those members can't be added or removed. Failed role changes explain why.

  Permission previews match the AppView's override order: the default role's override first, then the other roles' overrides together, where any role's Allow beats any role's Deny, then the member override.

- 75e7703: Reopens a thread draft when you switch back to its Space on desktop, and keeps the channel highlighted in the sidebar while a thread is open beside it.
- a310b38: Keep the first character when you start typing outside the desktop message composer.
- 54f5da6: When you're in a voice call on one device, your other devices now list you in that call, even if they open or reconnect after you joined.
- 977bf3a: Fixed memory usage that kept growing while you switched between Spaces and channels. Channels you left stayed in memory along with their images. The app now levels off at about half of what it used before.

  <!-- whatsnew
  title: Do you remember?
  icon: cpu-bolt
  body: Switching between Spaces and channels no longer makes Colibri use more and more memory. It now needs about half of what it used before!
  platforms: all
  kind: fix
  -->

- 7030222: Avatars and Space icons can be up to 5 MB, and banners up to 10 MB. Profile images stay within what your PDS accepts. Animated WebP avatars, icons and banners keep their animation. Animated banners and Space icons follow your autoplay, loop and reduced motion settings.

  <!-- whatsnew
  title: Bigger, livelier pictures
  icon: gallery
  body: Avatars and Space icons can be up to 5 MB, banners up to 10 MB, and animated WebP images keep their animation!
  platforms: all
  kind: fix
  -->

- cb9bf90: Your message no longer jumps above a message someone else sent at the same moment once it finishes sending.
- efa494c: On macOS, the message actions toolbar stays at the top-right corner of the message you hover instead of jumping to the top left.
- 31dff4f: Avatars and custom emoji keep loading when the app stays open for more than an hour. Their links are renewed before they expire, and an image whose link already expired fetches a new one.
- 18a46b5: The app icon badge on iOS clears once you've read a reply, without waiting for the next notification. The app now sets the badge when it starts and each time it comes back to the foreground.
- bd0a185: Fixed new badges showing up gray until you restarted the app. Badge colors now update while the app is open, and the member list dims every badge next to offline members.
- cbedfa3: Sends a crash report when finishing a sign-in fails, including the sign-in server's address, so failed sign-ins on the desktop and mobile apps can be traced.
- a693e61: Holding a link in a message on mobile opens link options with Open link and Copy link. In mobile browsers, holding Open link in the external link warning shows the browser's own link menu. Links in social post previews now ask before opening, like other external links.
- 9cfb21b: Typing anywhere in an open channel on desktop now writes into the message box, so you no longer need to click into it first.

  <!-- whatsnew
  title: Keyboard warriors, unite!
  icon: keyboard
  body: Typing anywhere in an open channel goes straight into the message box, so you don't need to click into it first.
  platforms: web, desktop
  kind: fix
  -->

- 3568066: Fixed web notifications that sometimes opened a Colibri website tab instead of the app. Adding Colibri to your home screen now always opens the app, from any page you add it.
- 5dae850: Swiping left in a channel can open its threads. Pick it in Settings under Touch gestures, next to opening the member list and replying to a message.
- 55b1ad9: Creating a Space on your own account moves past "Waiting for you to sign in" as soon as you've signed in. The tab that opens after signing in shows "Colibri is connected" and fills in the Space once it's ready.
- 351e85d: With developer mode on, Voice & video settings let you force the codec for your screen share. If your device or a viewer can't handle the codec you picked, the share stops and tells you.
- c72174c: A message that pinged you and then moved to another channel or thread no longer shows "The message that pinged you was deleted." Opening its notification goes to the message in its new place.
- e4e195f: Use the GPU video encoder on Linux when the driver offers one through VA-API, which lowers CPU use during screen shares. Screen shares also use a GPU encoder that only works without layered video, and drop frames before resolution when bandwidth runs short, at every frame rate. Set `COLIBRI_NO_VAAPI=1` to encode in software on Linux.
- eb73e4a: Administrators can only edit, delete, grant or revoke roles below their own highest role, and only kick, ban or moderate members below them. The role settings and member menus no longer offer an administrator a way to remove their own Administrator permission.
- 39e37dc: Each Space now keeps its own channel list scroll position, so switching back to a Space returns you to where you left it.
- 77d1d83: Following or unfollowing a custom emoji from its info popover in a message no longer moves the popover to the top left corner of the window.
- e4c035c: Fixed channels opening at the wrong scroll position. A channel with unread messages now opens with the "New messages" divider in the middle of the screen, and a channel you've read opens at the bottom.
- 360de60: Fixed messages jumping while you read. When a message at the top of the screen grew or shrank, for example because an image or link preview finished loading, the text you were reading moved. It now stays in place with Bluesky post previews no longer flashing a placeholder when you scroll back to them.
- 288a302: Volume sliders follow how loud audio sounds, so 50% is about half as loud as 100%. This covers member voice and stream volume, speaker volume and microphone volume.
- aecc6d4: Added experimental support for webtiles
- 0215a98: Voice call tiles fill a tall or wide call area: the grid picks the number of columns that gives each tile the most room.
- c6d591a: On Android, the navigation bar no longer shows a white or grey strip. It's transparent and takes the app's background color, and with button navigation the channel list no longer shows through behind the buttons. While a drawer is open, the buttons sit on a dimmed strip.
- d2c74d8: The bridge settings show a note on history imports that the bridge cut to the last 7 days because the remote server is large.
- 24b0303: Voice channels show unread markers and mention counts for their chat in the channel list and on the chat button of the mobile voice screen. Their menu now has Mark as read and Mute channel, and marking a category as read clears its voice channels too.

  <!-- whatsnew
  title: Voice chat catches up
  icon: chat-round-dots
  body: Voice channels show unread messages and mentions from their chat, and you can mark them as read or mute them.
  platforms: all
  kind: fix
  -->

- 96f82f8: Marking a Space as read now also marks the chat in its voice channels as read.
- 3a5f0e6: Open a camera or screen share in fullscreen from its right-click menu or the button that appears when you move the pointer over the video in a desktop voice call.

  <!-- whatsnew
  title: Fill the screen
  icon: full-screen
  body: Open a camera or screen share in fullscreen from its right-click menu or the button that appears over the video.
  platforms: web, desktop
  kind: fix
  -->

- d8926dc: Other people's cameras keep playing at low quality while you're away from the call, so their video is already there when you switch back to the voice channel.
- b8e7b57: Fixes channels with a Bluesky post link opening at the top on iPhone and iPad and refusing to scroll.
- Updated dependencies [d8926dc]
- Updated dependencies [7d0d892]
- Updated dependencies [bb85e96]
- Updated dependencies [7f01c6e]
- Updated dependencies [aa056f0]
- Updated dependencies [c40c869]
- Updated dependencies [b482899]
- Updated dependencies [83a8fdf]
- Updated dependencies [f13389c]
- Updated dependencies [977bf3a]
- Updated dependencies [d6779e2]
- Updated dependencies [d1b9c68]
- Updated dependencies [d1b9c68]
- Updated dependencies [7030222]
- Updated dependencies [efa494c]
- Updated dependencies [bd0a185]
- Updated dependencies [d4f8163]
- Updated dependencies [a693e61]
- Updated dependencies [5dae850]
- Updated dependencies [351e85d]
- Updated dependencies [e46c11d]
- Updated dependencies [b8e7b57]
- Updated dependencies [77d1d83]
- Updated dependencies [e4c035c]
- Updated dependencies [360de60]
- Updated dependencies [aecc6d4]
- Updated dependencies [0215a98]
- Updated dependencies [c6d591a]
- Updated dependencies [e8db2d5]
- Updated dependencies [d2c74d8]
- Updated dependencies [d2c74d8]
- Updated dependencies [24b0303]
- Updated dependencies [1e83c97]
- Updated dependencies [3a5f0e6]
- Updated dependencies [ef175b6]
  - @colibri-social/ui@0.3.2
  - @colibri-social/lib@0.3.3
  - @colibri-social/sdk@0.1.3

## 0.3.2

### Patch Changes

- 7374ecc: Fix screen shares from other people failing to load in the Windows and Chromium apps.

## 0.3.1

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
- 3589a1a: After a minute without traffic, Colibri sends one request to your PDS first and holds the rest until it answers. Waking the app no longer sends a burst of rejected requests to self-hosted PDSes, which could trip rate limiters such as Fail2ban.
- 8d7a173: Turns the SDK's transport, node directory and live connection into the `Transport`, `NodeDirectory` and `LiveConnection` classes. A transport finds and measures the AppView's nodes on its own, and a live connection watches every Space the account belongs to and reports messages, reactions and member changes as named events.
- 2173438: Finish moving a Space to another server once Colibri is reconnected. The move page shows the Space on its new server and no longer stays on "Restoring channels and members".
- 7321d8a: Images in a quoted post inside a Bluesky embed open in the image viewer.
- 879e879: `ColibriClient.login` labels the account's profile as a bot unless you pass `bot: false`, and Colibri shows the BOT badge for accounts that carry the label. The lexicons move to 2.51.4, which adds the `labels` field to the profile record.

  The SDK gains services for the rest of Colibri's data layer: `Messages`, `Uploads`, `Outbox`, `Spaces` and `Emoji`, at `@colibri-social/sdk/messages`, `/uploads`, `/outbox`, `/spaces` and `/emoji`. `ColibriClient` exposes them as `client.messages`, `client.uploads`, `client.outbox`, `client.spaces` and `client.emoji`. Message writes from `Channel`, `MessageRef` and `Reaction` now go through the outbox and retry after short failures. `channel.send` accepts `files`, `message.hide()` hides a message, and `Space` and the new `MemberRef` cover kicks, bans, roles, channels and invitations. `message.unreact` now resolves with nothing. The app's data source is built on these services.

- 28e2f30: Moving a message to another channel now updates both channel previews in the sidebar. The channel it left shows its newest remaining message, and the channel it moved to shows the moved message.
- 4931402: Hold messages and reactions that would go over the AppView's rate limits. Once a few messages wait, the composer turns red and sending again asks you to slow down. A message the AppView drops for going too fast shows as not sent, with Retry and Delete.
- 6f1c462: Sign in on macOS when the sign-in window does not open. Colibri now shows the waiting screen right away, with buttons to open the sign-in page in your default browser or copy its link.
- eaddaaf: Bridge history imports no longer mark channels unread, and an open channel holds its place while an import adds earlier messages above what you're reading. Imported messages also stay in order after your own messages. When a bridge can't see a room or read its earlier messages, the failed import says so and tells you which permission to give. The room picker greys out rooms the bridge can't see and notes rooms it can't import from.
- 26dd3fb: When you ban someone, you can hide their messages from the last hour, 24 hours, 7 days, or all time.
- 4c8814c: Find custom emoji even when you leave out underscores or dashes, so `:neofoxfloof` suggests `:neofox_floof:`.
- eaddaaf: Settings has an Accessibility page. Reduce motion can follow your device, stay on, or stay off, and the choice syncs across your devices. The animated images setting moves there from Chat and now covers custom emoji, profile pictures, banners and role badges as well as GIFs. Haptics moves there from Appearance.
- 26b8727: Adds record writes, Space access grants and account tools to the SDK. `Records` writes messages, reactions and other records into Spaces and routes each call to the PDS or the AppView, depending on where the account's data lives. The SDK also exports the preferences Space, federation with other AppViews, account deletion, ownership transfer and read positions.
- d6a0daf: Adds the live event socket to the SDK. Bots can now receive messages, reactions, member changes and other Space events as they happen, with reconnects, node drains and Spaces on other servers handled for them. The SDK also exports the emoji and synced preference types.
- ecf1f8b: The button that reconnects a self-hosted Space now reads "Sign in", so long account handles no longer push it past the edge of the screen.
- cefa28c: Reduce lag with many animated custom emoji on screen. Animated emoji now redraw only when their next frame is due, decode at a smaller size, and pause while their pane is covered.
- 7a9a511: The reactions list shows "Follow emoji" and "Show pack" right under a custom emoji, along with who made it and which pack it's from, so you no longer need to open the emoji first.
- fee357c: Members with the Administrator permission can assign every role below the Owner role, including their own, manage members who share their top role, and set channel permissions for their own role.
- 01cc9a9: Code blocks in the composer use the same font size as inline code.
- 9b55dc5: Timestamps older than a month now show months and years, such as `2y 5mo`, where they used to count weeks.
- cc57438: Camera and screen share video in the floating call window keeps playing while you browse other channels
- f569492: Adds the first release of the Colibri SDK for bots and integrations. It provides the view types for messages, channels and Spaces, node selection, and the request layer the Colibri app uses, which retries failed requests. The shared library is now published to npm so the SDK can depend on it.
- a4d3b6d: Open the Colibri feedback board on bloom.colibri.social from the "Send feedback" button.
- 8151816: Fixes updates for the Linux rpm and deb packages. Installing an update asks for your password once, and installs on Fedora versions that require signed packages. If an update can't be installed, Colibri tells you after it restarts and links to the download page.
- 0418a46: Hovering a message no longer stutters when you're in many Spaces with lots of custom emoji. Quick reactions and custom emoji lookups reuse a cached list of the emoji available in the Space.
- 2f47327: On macOS, the message actions toolbar no longer stays drawn over the day divider after you move the pointer away from a message.
- Updated dependencies [a4c6fbb]
- Updated dependencies [cc57438]
- Updated dependencies [bf8b852]
- Updated dependencies [693311a]
- Updated dependencies [8d7a173]
- Updated dependencies [7321d8a]
- Updated dependencies [879e879]
- Updated dependencies [f955ff8]
- Updated dependencies [4931402]
- Updated dependencies [eaddaaf]
- Updated dependencies [4c3acbd]
- Updated dependencies [26dd3fb]
- Updated dependencies [4c8814c]
- Updated dependencies [eaddaaf]
- Updated dependencies [fc0c33b]
- Updated dependencies [26b8727]
- Updated dependencies [d6a0daf]
- Updated dependencies [8fa9348]
- Updated dependencies [ecf1f8b]
- Updated dependencies [cefa28c]
- Updated dependencies [7a9a511]
- Updated dependencies [9c03590]
- Updated dependencies [01cc9a9]
- Updated dependencies [1577cdb]
- Updated dependencies [f569492]
- Updated dependencies [a4d3b6d]
- Updated dependencies [2f47327]
- Updated dependencies [c98a39d]
  - @colibri-social/ui@0.3.1
  - @colibri-social/lib@0.3.2
  - @colibri-social/sdk@0.1.2

## 0.3.0

### Minor Changes

- 34e569b: The app runs smoother on phones. It uses the screen's full refresh rate (up to 120 Hz) while you scroll and swipe. It stops redrawing the screen while nothing changes, and messages and member lists scroll with less stutter and no longer pop in during fast scrolling. When you open the app, your Spaces and messages show right away while your sign-in reconnects in the background.

  <!-- whatsnew
  title: Gotta go fast
  icon: speedometer-max
  body: Scrolling is smoother, high refresh rate screens get up to 120 Hz, and your Spaces show up right away when you open the app!
  platforms: all
  kind: feature
  -->

- a211fdf: Colibri supports iPhone Duo, and iPads and tablets get the same new and improved wide-screen layout. The iOS and macOS apps are built with Xcode 27.2 and still run on iOS 15 and macOS 15 or later.

  <!-- whatsnew
  title: We folded.
  icon: smartphone-rotate-2
  body: Colibri now supports iPhone Duo, with a first-class custom layout optimized for the device.
  platforms: ios
  kind: feature
  -->

- 5bdc160: Owners of a Space hosted by Colibri can move it to an account on their own server under **Manage Space** > **Hosting** > **Move to another server**. PDS MOOver copies the account, and the Space keeps its members, channels, roles and history.

  <!-- whatsnew
  title: Pack your bags
  icon: server-path
  body: Owners can now move a Space hosted by Colibri to a PDS they control, with all its members, channels and history!
  platforms: all
  kind: feature
  -->

- 310110d: Mention someone by typing or pasting `@` followed by their DID, such as `@did:plc:...`, and the composer turns it into a mention that shows their name or handle. Type `\` before `@`, `#` or `:` and pick from the list to insert the raw ID instead: a member's DID, a role's ID, a bridged user's ID, a channel's address, or an emoji shortcode that stays as text. Pasted or typed links to channels, threads, messages and emoji packs now show as chips in the composer, and badge tooltips open on the first hover.
- 8ce8f09: Photos and videos are compressed and stripped of location and other metadata as soon as you attach them. Videos are converted to VP9 so they play in the Linux app, and large phone videos now fit under the upload limit. Small video tiles in a gallery show only the clock and the fullscreen button, so the controls no longer overlap, and clicking or tapping anywhere on one pauses or plays it.

  <!-- whatsnew
  title: Making more space
  icon: gallery-send
  body: Colibri now optimizes pictures and videos for faster uploads and better privacy!
  platforms: all
  kind: feature
  -->

### Patch Changes

- 0654f18: Fixes new roles disappearing from the role list right after you create them.
- 16ba0b0: Animated Bluemoji whose only small rendition is a still PNG play their full-size animation
- 9747491: A browser tab left open across a Colibri update reloads itself when it opens a screen for the first time, instead of showing a connection error
- f0f7198: Voice calls stay open and move to another voice node when the node hosting them shuts down or drops, and keep reconnecting for up to two minutes when your connection goes away
- e777753: Voice channels now appear alongside text channels in the local channel picker for bridges.
- 0bc8fbf: Don't translate Bluesky-client links for user until a client is picked
- 430fa8a: You can leave a Space that was deleted on another server. It's removed from your sidebar instead of showing "Couldn't leave the Space".
- 592f6e4: Show the reacted emoji large in the tooltip of a reaction, and open the full list of reactors from the "others" link in it.
- 8ec9199: Choose “No category” in channel settings to move a channel out of its category.
- c65dfd4: When two channels share a name, channel suggestions in the composer show each one's category in front of the name.
- d22c7c4: While messages are moving, the move dialog keeps showing how many messages you picked.
- fc762a9: A GIF sent while replying to a message now posts as a reply to that message, and the reply bar closes
- 6f98920: Fixes Bluesky links outside profiles and posts opening in your preferred Bluesky client, where the page may not exist.
- cd46cce: Creating a Space no longer shows an error when your account's server gives up on a slow request while Colibri is still setting the Space up. The app waits for setup to finish and opens the new Space.
- a296208: Opening a reply whose original message was deleted shows "That message isn't here anymore" instead of "The message that pinged you was deleted." The ping notice only appears when you open a notification for a deleted message.
- b94bf94: On mobile, the emoji and GIF panel now has a grab handle. Drag it up, tap it, or scroll the grid to expand the panel to full height, and drag down to shrink or close it. The tab bar no longer disappears in Firefox on Android when the browser toolbar shows, or after the keyboard closes over a dialog in the apps.
- cb67892: A Space whose name hasn't loaded yet shows as "This Space" in the Space list, its header and the sign-in notice, instead of a blank name
- 7b6b85f: Haptics work again on Samsung phones and other Android devices that reported touch feedback as off when it was on. The Haptics switch in Appearance settings is always available, and your device's own vibration settings still decide whether Colibri vibrates.
- bc80c98: Tapping a screen share on mobile opens it fullscreen with pinch to zoom, and the call screen stays open behind it. Calls on Android and iOS get an audio output button to switch between the speaker, the phone earpiece and connected headsets. Screen shares from Chrome and Edge no longer pick up the call's own audio, and the Windows app reports when it can't keep Colibri's audio out of a screen share. Joining a call on Android only asks for the microphone, no longer for notifications
- 3f0808c: The default role's name color, badge and role chip now show in chat, the member list and on profiles.
- edc5d2a: A new message in a thread no longer marks that thread as read while you have its parent channel open.
- c07aff4: A message you move to another channel keeps its thread card, so the thread stays one tap away in the new channel.
- b0dc503: A Space you create now shows up right away on your other signed-in devices, without a reload.
- 81c2124: Switching Spaces now exits channel reorder mode.
- 46fcd5b: Scrolling up in a channel no longer shows the same message twice. This happened when older messages finished loading after you jumped to a reply, an unread marker, or back to the newest messages.
- 995d5f1: Fixes deleted messages reappearing in a channel and its preview after restarting the app
- 52651ce: The bar above the composer shows "Editing message" without the text of the message you are editing
- 104cf56: A video you just sent shows a loading placeholder until it's ready to play, instead of "Couldn't load this video", and keeps its aspect ratio on iOS
- d398082: Sending a message after you close the on-screen keyboard keeps the keyboard closed.
- 323dd3a: Owners of a Space hosted on their own account can add their server's rate limit bypass key under **Manage Space** > **Hosting**. Colibri checks the key with the server before it saves it, then bridges and history imports for the Space skip the server's rate limits. The Hosting page shows when the server stops accepting the key, and the key can be replaced or removed there.
- bbe2b9b: Channels you just read no longer show as unread again when your unread state refreshes before your read position is saved.
- 0fdd308: Opening a Space loads every channel's threads with one request. Confirm dialogs opened from inside another dialog keep keyboard focus. Swiping a drawer closed on Android no longer throws an error. The live connection asks you to grant missing access when your sign-in lacks it, and it waits out a stalled browser storage. On Mac, a file picker that can't open no longer closes Colibri. On Linux, Colibri prints why it can't start, and it no longer crashes, when its files are missing.
- a4cea11: Channel member lists and forward targets now treat a Space's default role without "View channels" as hiding every channel, instead of listing every member as able to read.
- 097409c: Dialogs move above the on-screen keyboard on phones and tablets, so the alt text field stays visible while you type.
- 92abe2b: A muted Space now keeps the unread markers and mention counts on its channels and threads. Muting still turns off its notifications and hides its unread dot and mention count in the Space rail.
- 8246d82: On iOS, calls keep running when you lock the screen or switch apps, show up in the system call controls, and turn your camera off while the app is in the background. Call sounds play right away instead of several arriving at once later, and muting uses the system call tone.
- ec23c1f: The member list keeps a member highlighted while their profile popover is open
- 713d7f2: Videos in a format the Linux app can't play, such as videos in Bluesky posts, offer to open in your video player or download, spinners are shown when trying to re-fetch an image
- c79cfc3: Followed emoji packs show their Copy Pack Link and Remove buttons on a separate row, so the pack name and owner have room on narrow screens.
- 93e4c67: Screen shares from the desktop app on macOS and Windows keep their sound in step with the picture. Previously viewers heard the sound slightly before they saw it. The call debug panel shows how far the screen sound and picture are apart.
- 0ff7bde: Saving a Space picture and banner together keeps both images. When saving the Space profile fails, the message now includes the reason, such as the Space's owner needing to sign in again.
- 9f5596e: Join requests you approved on another device disappear from the Members screen when the app wakes up or reconnects, and approving a request someone already handled no longer shows an error
- 2de44bc: Scrolling through messages is smoother on phones.
- 1a41ff0: Sign-in suggestions no longer list Bridgy Fed website accounts (handles ending in `.web.brid.gy`), since they can't sign in to Colibri.
- 84b0894: New accounts start with notifications for mentions and replies only. People who already chose a notification setting keep it.
- ef6227d: Joining a Space with more than 75 members sets its notifications to mentions and replies. A new "Quieter large Spaces" switch in the notification settings turns this off, and it syncs across your devices
- c09a4c8: Fixes images failing to send with "BlobNotFound" while your data is moving to your own server. Attachments now upload to wherever the channel's data lives, and a send whose files went missing uploads them again once before it gives up.
- 562ecca: Fixes errors when the open Space is deleted or left on another device. The app now opens the Space below it in the rail, or the one above when it was the last.
- dc52162: Quick reactions on the message toolbar stay in place after you react, so a second click no longer removes the reaction you just added.
- 0c69d33: The message menu entry that starts selecting messages is now called "Move messages".
- eace15d: The desktop app's toast after saving a file has an "Open folder" button that shows the file in Finder, Explorer, or your file manager
- 5068c20: Adds "Download video" when you long-press a video in chat or in the media viewer, makes fullscreen video work on Android, lets the play button start short videos, and stops the seek bar from triggering swipe to reply
- eb21cb9: Only use typing indicators when the composer is focused and the user is actively typing
- 318277d: Screen shares stay sharp for viewers when the sharer's PC lowers its resolution, a sharer whose PC can't keep up drops to a lower frame rate on its own, screen shares use H.264 when the PC has no hardware VP9 encoder, and voice diagnostics show the target frame rate and which video encoders run in hardware
- 7648714: Signing in on Android no longer leaves a session on your PDS that expires right away
- c6203d2: Images load again after their link expires, without restarting the app.
- eace15d: Voice controls in the member menu only appear when the member is in a voice channel of the Space you're viewing.
- bb999e1: Clicking someone in the Reactions dialog opens their profile on top of the dialog, which stays open
- e942e49: Marking many pings as read sends at most four requests at a time and one per message. Pings from a channel or thread that no longer exists drop out of the inbox instead of turning unread again, and when one request fails, only the pings it covered turn unread.
- 1731d37: Threads have a "Leave thread" option in their menu in place of the "Follow thread" toggle, so you can also leave a thread that was started from your message
- dc98b80: Moderators can now kick members from Spaces that anyone can join, too.
- cc97c9f: Bridge channel links are grouped under their categories, so channels with the same name in different categories can be told apart
- 31c7dec: Reaction tooltips show the shortest name for an emoji, such as `:gasp:` for 🫢, and those shorter names also work as shortcodes in the composer and the emoji picker.
- 5e15d94: Bridge settings show a history import that waits for another import in the same Space as queued.
- 1b9ae1b: Save bridge settings after deleting a linked channel. The bridge list no longer shows the deleted channel.
- 61c523e: A Space you leave or delete leaves the sidebar on every device and stays gone after a reload. A Space you leave right after joining it stays gone too, and a Space someone else deletes or removes you from leaves your sidebar.
- d28721a: Fixes the Android back gesture closing the app when you use it right after launching into a channel. It now goes back to the Space rail.
- 947dedc: Moving to another server node during a restart no longer keeps the old connection open when there is nothing to subscribe to or the new node doesn't confirm in time, and a node that closes the connection for a restart is skipped on reconnect.
- c654af1: Opening a message from a notification lands on that message, and colibri.social links tapped in other apps open in the app on Android and iOS.
- c84889b: The double-tap reaction in Settings > Chat can now be a custom emoji from your own or followed emoji. In Spaces that don't allow that emoji, double tap reacts with the last regular emoji you picked.
- dc24b1e: Bluemoji reactions with uppercase letters in their name show their image instead of the name spilling out of the reaction and the Reactions list
- 2f65412: Voice from microphones that don't run at 48 kHz no longer cuts out or sounds sped up, and noise suppression keeps working on them.
- a2d49b7: Starting a thread on desktop now puts the cursor in the new thread's message box, so the first message no longer goes to the channel composer and no longer shows you as typing in the channel. The message you start the thread from now shows as a regular message.
- d415cb1: Downloading a file now shows a toast with its progress, which turns into the saved message once the file is done.
- ff82e9b: You can turn off crash and error reports with **Send error reports** in Advanced settings. The choice syncs to every device signed in to your account, and the desktop and mobile apps stop sending native reports too.
- 0c42ed1: Right-click a desktop message to use one of your top four reactions, or choose Add Reaction to open the emoji picker where you clicked.
- 4fa51d9: The handle below a Space's banner shows without a second "@" next to its icon. On the Space profile settings page, Space admins can choose whether it shows the owner's handle, the Space host's handle, or no handle.
- b3170db: Starting a reply at the bottom of a channel pushes the messages up, and cancelling it no longer jumps them up before they slide back. A reply you started stays in place when you switch channels and after a restart, like your draft text.
- 078ddca: A Space created on your own account now opens its first channel without an error. The app waits until your membership in the new Space is ready, and a channel that failed to load during setup loads again once it is.
- 83c9b21: Fixes new channels disappearing from the channel list right after you create them, and deleted or edited channels briefly reverting.
- cd46cce: The Mac app keeps receiving messages, pings and read positions while its window is in the background. Reading a channel on one device clears its unread line, unread dot and pings on your other devices, and a read position that fails to save is retried.
- 7a9d0e1: Fixes text next to an emoji sometimes changing on WebKit-based apps
- acc4abe: You can change your name color while your profile syncs with Bluesky.
- c09f727: Fixes reordering roles as a member with Manage roles. Only roles below your own move, and they keep the positions they already had between them.

  Adds the Administrator role permission. Members with it can do everything the Space owner can except delete the Space, and channel permissions never hide a channel from them or stop them posting.

  Adds an "Attach files" permission. Where it's turned off, the composer hides the upload and GIF buttons, ignores pasted and dropped files, and forwarding a message with files skips that channel. GIF and media links from members without it show as plain links.

- a211fdf: On desktop, opening a link to create a Space, an invite or an emoji pack keeps the dialog open while Colibri picks the Space to show behind it.
- Updated dependencies [0bc8fbf]
- Updated dependencies [592f6e4]
- Updated dependencies [34e569b]
- Updated dependencies [b94bf94]
- Updated dependencies [7b6b85f]
- Updated dependencies [bc80c98]
- Updated dependencies [a8ebfa2]
- Updated dependencies [cda2456]
- Updated dependencies [b0dc503]
- Updated dependencies [5d916d6]
- Updated dependencies [52651ce]
- Updated dependencies [3d55003]
- Updated dependencies [104cf56]
- Updated dependencies [d398082]
- Updated dependencies [323dd3a]
- Updated dependencies [4c8904e]
- Updated dependencies [93bfc0e]
- Updated dependencies [0fdd308]
- Updated dependencies [a211fdf]
- Updated dependencies [097409c]
- Updated dependencies [ec23c1f]
- Updated dependencies [4be352c]
- Updated dependencies [713d7f2]
- Updated dependencies [c79cfc3]
- Updated dependencies [63f9ec2]
- Updated dependencies [b6840b5]
- Updated dependencies [2de44bc]
- Updated dependencies [ef6227d]
- Updated dependencies [e71046e]
- Updated dependencies [c0879da]
- Updated dependencies [d63b2a9]
- Updated dependencies [7d446c9]
- Updated dependencies [ffd00c2]
- Updated dependencies [cda2456]
- Updated dependencies [1d8f142]
- Updated dependencies [5068c20]
- Updated dependencies [eb21cb9]
- Updated dependencies [8e7a928]
- Updated dependencies [538bc80]
- Updated dependencies [1731d37]
- Updated dependencies [eb3161a]
- Updated dependencies [cc97c9f]
- Updated dependencies [39dd4b2]
- Updated dependencies [31c7dec]
- Updated dependencies [5e15d94]
- Updated dependencies [dd581f7]
- Updated dependencies [c654af1]
- Updated dependencies [c84889b]
- Updated dependencies [dc24b1e]
- Updated dependencies [2f65412]
- Updated dependencies [d415cb1]
- Updated dependencies [ff82e9b]
- Updated dependencies [608646f]
- Updated dependencies [a211fdf]
- Updated dependencies [0c42ed1]
- Updated dependencies [4fa51d9]
- Updated dependencies [b3170db]
- Updated dependencies [310110d]
- Updated dependencies [8ce8f09]
- Updated dependencies [5a51e7d]
- Updated dependencies [7a9d0e1]
- Updated dependencies [acc4abe]
- Updated dependencies [c09f727]
- Updated dependencies [719e666]
  - @colibri-social/ui@0.3.0
  - @colibri-social/lib@0.3.0
  - @colibri-social/assets@0.0.3

## 0.2.0

### Minor Changes

- c3f9f7d: Settings > Chat has a "Listening apps to show" option. Pick teal.fm, Rocksky or atradio to show one song or station at a time, with that app first.
- 5944745: GIFs in chat and in link previews can stay still until you press their GIF button, then play once. Pick "Don't play automatically" under "Play GIFs in chat" in the chat settings.
- 579f785: In a Space that requires join approval, members with the Manage approvals permission can create invite links that skip approval. People who join with such a link become members right away, and other links still send a join request. The invite list shows which links skip approval, and invite cards in chat show "Request to join" only for links that need approval.

### Patch Changes

- b50488e: WebM videos built to crash the app no longer freeze it during playback. Uploads get cleaned before they're sent, and videos already posted show "This video can't be played" instead.
- 380e9ed: Replies in a thread now mark only that thread as unread. The channel the thread belongs to stays read.
- fc6c588: The live connection now moves to another node when its node stops answering or keeps dropping the connection, and node latency is measured again sooner after a failed measurement.
- b3e7e92: A Space you were added to while the app was open shows up in the sidebar as soon as its first notification arrives.
- 6123626: Clicking a link to a channel in another Space opens that channel in its own Space.
- 6b49c7e: Fixes messages sent from a delayed queue showing up under the wrong day, and keeps day labels and message times current after midnight.
- 75ae697: Clicking the owner chip in a Space's header or Space drawer opens the owner's profile.
- c3f9f7d: Cropping a Space icon now shows a rounded square frame that matches how the icon appears, where it used to show a circle.
- d34355f: Create Space now stops you from using the account you are signed in with as the Space's account, and asks for an account made for the Space or a brand account.
- 5e59ccf: Space banners and icons keep loading after the app has been open for more than an hour.
- b50488e: In reorder mode, you can drag a channel out of its category to the top of a Space and arrange the channels there.
- e35fa12: Right-to-left text and direction override characters in names or messages stay inside their own part of the channel and thread previews, so they no longer reorder the author name, the separator, or the typing indicator.
- 34edf84: Fixes parts of the screen, such as the Space list and the Space name, staying blank on Android until tapped
- 12ff04f: Sending a message no longer signs you out when your account server turns down a Space write.
- 5e59ccf: Keep people signed in when their account provider briefly can't reach Colibri, retry sign-in once in that case, and fill in the handle used last time on the sign-in screen
- 568d4ef: On iPhone and iPad in the browser, the composer now sits above the keyboard and its toolbar, and the tab bar no longer shows through the keyboard.
- 12c9e24: Invite link embeds show a banner only when the Space has one, and they no longer reload or flash when a message updates or scrolls back into view.
- e6f8f56: Finishing profile setup no longer joins the AppView's default Space from the app. The AppView now joins users to it.
- 429e795: Turning off Bluesky profile sync now keeps the avatar and banner you had from Bluesky.
- 0e633f8: Clicking the settings button several times while settings loads opens settings once.
- 766e2b0: Space icons in the rail no longer flicker when members join or leave a Space or its roles change.
- 4b59fef: Voice channels show everyone in the call to people who haven't joined, including after a status change or a reconnect.
- 0ccc40a: On desktop, going back after switching Spaces from the rail returns to the previous Space.
- e68d47c: GIFs in messages show a star again for saving them to your favorites, including GIFs in albums and link previews.
- bf7794c: Channel and thread previews show "Sent a video" with a camera icon for videos, and a GIF icon for GIFs.
- 579f785: Reworded space creation copy
- 49173c3: Emoji packs in your emoji settings and in a Space's emoji settings show their first 10 emoji with a "Show more" button for the rest. Searching shows every matching emoji.
- 3fc60ed: Settings and other dialogs stay open while you move or resize the window, and open popovers and menus close when the window resizes.
- c558784: You can leave a Space that can't be reached right now. If its host doesn't answer, the Space is removed from your sidebar anyway.
- dedba6d: Spoilers now hide mentions and other chips inside them, reveal as one piece, and stay hidden in reply lines, channel previews and thread previews.
- db6589b: Signing in to your own Space host account from the desktop or mobile app returns to the app when you're done, instead of opening Colibri in the browser.
- 766e2b0: Messages keep every blank line you type, including several in a row and blank lines before a heading, list, quote, or code block.
- 918bfa4: Adding several members to a role sends the requests in parallel, and member lists in role, permission and ownership settings stay responsive while you scroll or search in large Spaces.
- 6a587b9: Times and dates follow your system settings: the 12-hour or 24-hour clock from your device, and the date format of your region.
- 012c7e2: On iOS, the composer in Safari stays right above the keyboard, and the tab bar no longer shows through the keyboard.
- 579f785: Custom emoji get a faint drop shadow in light mode, so white emoji stay visible on white backgrounds.
- 19ae0cb: Mention suggestions ignore accents, so typing "Jose" finds "José".
- Updated dependencies [b50488e]
- Updated dependencies [6123626]
- Updated dependencies [6b49c7e]
- Updated dependencies [18d3c93]
- Updated dependencies [75ae697]
- Updated dependencies [62aa6ef]
- Updated dependencies [c3f9f7d]
- Updated dependencies [c3f9f7d]
- Updated dependencies [5944745]
- Updated dependencies [d34355f]
- Updated dependencies [e35fa12]
- Updated dependencies [12ff04f]
- Updated dependencies [34edf84]
- Updated dependencies [12ff04f]
- Updated dependencies [5e59ccf]
- Updated dependencies [883e131]
- Updated dependencies [133271d]
- Updated dependencies [12c9e24]
- Updated dependencies [bbb315b]
- Updated dependencies [652641d]
- Updated dependencies [c54b13e]
- Updated dependencies [461a21e]
- Updated dependencies [e68d47c]
- Updated dependencies [bf7794c]
- Updated dependencies [579f785]
- Updated dependencies [49173c3]
- Updated dependencies [3fc60ed]
- Updated dependencies [c558784]
- Updated dependencies [579f785]
- Updated dependencies [dedba6d]
- Updated dependencies [769f49a]
- Updated dependencies [918bfa4]
- Updated dependencies [6a587b9]
- Updated dependencies [579f785]
  - @colibri-social/lib@0.2.4
  - @colibri-social/ui@0.2.0

## 0.1.1

### Patch Changes

- cc44188: Invite embeds for Spaces you're in now show the current member count when someone joins or leaves.
- a17369e: Marking a channel read no longer raises an unhandled error when its newest message can't be loaded. The channel stays unread until the next successful load.

## 0.1.0

### Minor Changes

- 3a3f67d: Add a server picker to Settings > Advanced. It checks the address, signs you out and opens sign-in on the chosen server
- c2536a8: Keeps your Spaces when you change servers
- 0afa5a7: Keeps a polyfilled user's attachments for a Space on another server with the rest of their repo there. Attachment uploads name the channel they're for, and moving to your own PDS reads each blob from the server that hosts its repo.
- 267a725: Opens a live socket to each server that manages one of your Spaces, so new messages, typing and presence from Spaces on other servers arrive in real time. A server's socket opens when the app first watches one of its Spaces and closes once nothing on it is watched. When a Space moves to another server, its watches move with it.
- 14628ef: Invite links now include the Space they belong to, so a Space on another Colibri server can be joined from any server. Older invite links keep working
- 4586930: After sign-in, the app adds its AppView to the user's `social.colibri.beta.actor.appview` record. Joining a Space that another AppView manages writes an `actor.remoteSpace` record to the preferences space, and the app grants each such AppView access to the preferences space. Leaving the Space, or being removed from it, deletes the record. Deleting your Colibri data also deletes both kinds of record
- 3aea636: A Space whose server doesn't respond stays in the Space rail, dimmed and marked as unreachable, under its last known name. Opening it shows who hosts it and a "Try again" button. While any Space can't be reached, the app checks again every minute
- ee3d18c: Voice calls in a Space on another server now connect to that server. The call gets its token for that server and picks among that server's voice nodes, and the voice debug panel shows that server's nodes.

  The app keeps each other server's node list on the device for 10 minutes, so a new session or a reopened socket skips listing and measuring that server's nodes again.

### Patch Changes

- 60cfdf0: The code highlighter no longer writes its loading messages to the browser console, and its warnings go through the app's logger. User badges, the profile popover and several menus, reorder and long-press handlers no longer create reactive work that is never cleaned up when they're read from an event handler.
- 3b7a541: Shows the "The message that pinged you was deleted." notice again when you open a channel whose ping points to a deleted message. Opening the channel marks its notifications as seen, and the check for deleted messages now still covers pings that opening the channel just marked.
- 4fb194e: Tests run on Vitest 5.1.2.
- 811e1b8: Forwarded messages show their link embeds, Bluesky posts, Space invites and emoji packs inside the forwarded block, the same way the original message does.
- 0f406f9: Fix several issues from tester feedback:

  - Dragging an image in the lightbox with a mouse drags the image itself, so you can drop it into another app. Mouse drags no longer switch to the next or previous image.
  - The "Jump to bottom" card shows up once you're more than five screens from the bottom and hides once you're within one and a half. On mobile it's as wide as the message box, keeps the same gap to the screen edges and the message box, and wraps its text to two lines.
  - Notification settings have a separate volume for the notification ping, join and leave sounds, mute and deafen sounds, and camera and screen share sounds. The ping starts at 50% and the others at 100%, or at your earlier sound effects volume if you changed it.
  - A Space no longer shows as unread because of a channel you muted.
  - Mentions in the channel you're looking at clear right away, and reading a channel clears its mention count and notifications.
  - The emoji and GIF panel opens at full height on mobile browsers.
  - Your own camera and screen share always show the local preview.

- 2057d47: Moves to `@colibri-social/lexicons` 2.46.0, which publishes the federation lexicons. The app now takes the `actor.appview` and `actor.remoteSpace` NSIDs and the federation fields of `listCommunities` and `getCommunity` from the lexicons. The website's lexicon reference includes the federation methods and records, the AppView specification lists the `social.colibri.beta.federation` methods and the `federation` feature, and the federation page covers `NotJoined`, `ActingForNotAllowed`, the blocks and mutes a receiving AppView applies, and the delivery retry rules.
- ef2be5d: Stop sharing preferences with a server once you leave its last Space, keep your open channel and activity in sync when a Space moves servers, and finish joining a Space without waiting on bookkeeping. The federation docs list the CORS headers an AppView needs for the server picker
- 4d7eb98: Cuts repeated calls to other servers:

  - The app remembers when each server's access to your synced preferences runs out. It grants access again only when that time is nearly up.
  - The app checks at most once a day that your account lists this server.
  - While a Space can't be reached, the app checks again after 1, 2, 5 and then every 10 minutes. The wait starts over at 1 minute when you return to the window or choose "Try again".

- a05833e: Reactions on a message read left to right in the order each emoji was first added, and a new reaction appears at the end.
- 4d7eb98: Grants access to your synced preferences again right away when another server reports that it has none, even if the app remembers an earlier grant. This happens at most once per server per session. When another server reports a later expiry than the app remembers, the app keeps that expiry. Signing out removes the remembered values from the device.
- 90f3e31: Keep your sent messages in place when someone else's older message arrives late, until the app restarts
- af1c8e2: Fixes four issues in Spaces and emoji packs:

  - A new Space banner or picture stays on screen until the saved image has loaded, and the old one no longer flashes. The same fix applies to profile banners and avatars.
  - Any legacy community can be removed from the sidebar, through its right-click or long-press menu or from its screen. This includes communities you choose not to move to Spaces and communities owned by other people.
  - Opening several emoji pack links in a row opens each pack. On desktop, a new pack link replaces the open pack, and packs created after Colibri loaded open without a reload.
  - The member count of a Space updates when someone joins or leaves.

- c67f30e: Opening a channel no longer marks messages as read before they have loaded. Messages sent while you were offline keep their unread marker and their notifications until they are on screen.
- 1df46ab: Typing `@` in a channel or thread now suggests the five people who last sent a message there, newest first. As you type a name, the closest matches come first: names that start with your text, then handles, then names and handles that contain it.
- 841a3cf: Signing out because a session ended no longer sends a crash report, and a failed sign-in renewal caused by an unreachable server is reported as unreachable. Voice teardown no longer reports a stopped queue.
- 2101679: Screen share quality presets now cap the shorter edge of the shared screen, so 1080p on a 1440p monitor sends 1920x1080.
- df17b45: Opening a channel while the window is in the background no longer marks its notifications as seen. They clear once you return to the window.

  Media previews, the Inbox popover, Space rail tooltips, call controls and the screen share picker no longer create reactive work that is never cleaned up when their values are read from event handlers.

- Updated dependencies [2b66d9b]
- Updated dependencies [4fb194e]
- Updated dependencies [22a5df8]
- Updated dependencies [0f406f9]
- Updated dependencies [2057d47]
- Updated dependencies [3aea636]
- Updated dependencies [e7d3755]
- Updated dependencies [df4aed3]
- Updated dependencies [af1c8e2]
- Updated dependencies [6b07ebe]
- Updated dependencies [841a3cf]
- Updated dependencies [3a3f67d]
- Updated dependencies [df17b45]
  - @colibri-social/ui@0.1.0
  - @colibri-social/lib@0.2.3

## 0.0.3

### Patch Changes

- 2ac8a4d: Send space URIs in the `at:space/` form the current Spaces PDS expects, and keep reading the older `at://{did}/space/...` form
- Updated dependencies [2ac8a4d]
  - @colibri-social/lib@0.2.2
  - @colibri-social/ui@0.0.3

## 0.0.2

### Patch Changes

- afb2445: Show bridged authors by name in Space and thread previews, and drop the gradient banner on invite pages for Spaces without a banner
- 1b63755: Start new roles with the Members role's permissions, place them below every other role and above Members, and always list Members as the bottom role
- 2d51a20: Send people back to sign-in when their sign-in server refuses to renew the session, for example after the app's sign-in details changed
- 569bc0e: Keep you signed in after closing your laptop or leaving the app in the background
- 1b63755: Fix saving a profile picture or banner for accounts on a server without Spaces support, which left new users stuck on a "That file isn't there anymore" screen after sign-up
- 23ffdef: Read space URIs in both the `at://{did}/space/...` and the `at:space/{did}/...` form, and send the legacy form only while the AppView lists the `legacySpaceUris` feature
- 1b63755: Changes the color and size of the Space profile overview indicator
- Updated dependencies [23ffdef]
  - @colibri-social/lib@0.2.1
  - @colibri-social/ui@0.0.2

## 0.0.1

### Patch Changes

- Updated dependencies [b6082ed]
  - @colibri-social/ui@0.0.1
