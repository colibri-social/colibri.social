# @colibri-social/ui

## 0.2.0

### Minor Changes

- c3f9f7d: Settings > Chat has a "Listening apps to show" option. Pick teal.fm, Rocksky or atradio to show one song or station at a time, with that app first.
- 5944745: GIFs in chat and in link previews can stay still until you press their GIF button, then play once. Pick "Don't play automatically" under "Play GIFs in chat" in the chat settings.
- 579f785: In a Space that requires join approval, members with the Manage approvals permission can create invite links that skip approval. People who join with such a link become members right away, and other links still send a join request. The invite list shows which links skip approval, and invite cards in chat show "Request to join" only for links that need approval.

### Patch Changes

- b50488e: WebM videos built to crash the app no longer freeze it during playback. Uploads get cleaned before they're sent, and videos already posted show "This video can't be played" instead.
- 6123626: Clicking a link to a channel in another Space opens that channel in its own Space.
- 6b49c7e: Fixes messages sent from a delayed queue showing up under the wrong day, and keeps day labels and message times current after midnight.
- 18d3c93: Re-enable autocomplete for the composer
- 75ae697: Clicking the owner chip in a Space's header or Space drawer opens the owner's profile.
- 62aa6ef: Role member and audience lists no longer crash the app when they load before their panel is on screen.
- c3f9f7d: Cropping a Space icon now shows a rounded square frame that matches how the icon appears, where it used to show a circle.
- d34355f: Create Space now stops you from using the account you are signed in with as the Space's account, and asks for an account made for the Space or a brand account.
- e35fa12: Right-to-left text and direction override characters in names or messages stay inside their own part of the channel and thread previews, so they no longer reorder the author name, the separator, or the typing indicator.
- 12ff04f: Emoji in an offline member's name dim along with the rest of the name in the member list.
- 34edf84: Fixes parts of the screen, such as the Space list and the Space name, staying blank on Android until tapped
- 5e59ccf: Keep people signed in when their account provider briefly can't reach Colibri, retry sign-in once in that case, and fill in the handle used last time on the sign-in screen
- 883e131: Fixes three crashes. Opening a channel no longer crashes the app when you switch views quickly. Spring animations play on iOS 16 instead of throwing. Starting screen share audio on Linux no longer crashes the app when it was launched without a terminal.
- 133271d: Opening a channel no longer crashes the app when a large member list loads before the side panel is on screen.
- 12c9e24: Invite link embeds show a banner only when the Space has one, and they no longer reload or flash when a message updates or scrolls back into view.
- bbb315b: Fixes Space banners flickering and showing zoomed in after the sidebar refreshes.
- 652641d: Jumping to the present right after opening older messages lands on the newest message.
- c54b13e: The copy button on a one-line code block without a language sits centered in the block.
- 461a21e: Pasting a list item onto a new empty list item, or pressing Enter in front of a list marker, no longer doubles the marker.
- e68d47c: GIFs in messages show a star again for saving them to your favorites, including GIFs in albums and link previews.
- bf7794c: Channel and thread previews show "Sent a video" with a camera icon for videos, and a GIF icon for GIFs.
- 579f785: Reworded space creation copy
- 49173c3: Emoji packs in your emoji settings and in a Space's emoji settings show their first 10 emoji with a "Show more" button for the rest. Searching shows every matching emoji.
- 3fc60ed: Settings and other dialogs stay open while you move or resize the window, and open popovers and menus close when the window resizes.
- c558784: You can leave a Space that can't be reached right now. If its host doesn't answer, the Space is removed from your sidebar anyway.
- dedba6d: Spoilers now hide mentions and other chips inside them, reveal as one piece, and stay hidden in reply lines, channel previews and thread previews.
- 769f49a: Pasting a link into an empty message box after Ctrl+A no longer splits it over three lines, and pasting a link over a selected link replaces it.
- 918bfa4: Adding several members to a role sends the requests in parallel, and member lists in role, permission and ownership settings stay responsive while you scroll or search in large Spaces.
- 6a587b9: Times and dates follow your system settings: the 12-hour or 24-hour clock from your device, and the date format of your region.
- 579f785: Custom emoji get a faint drop shadow in light mode, so white emoji stay visible on white backgrounds.
- Updated dependencies [b50488e]
- Updated dependencies [d34355f]
- Updated dependencies [12ff04f]
- Updated dependencies [5e59ccf]
- Updated dependencies [579f785]
  - @colibri-social/lib@0.2.4

## 0.1.0

### Minor Changes

- 3a3f67d: Add a server picker to the Advanced settings page and an unreachable state for Spaces whose server doesn't answer, and reject server addresses with spaces or invalid host names

### Patch Changes

- 2b66d9b: Keep the message hover toolbar at the top-right corner of the message in Safari and the Mac app
- 4fb194e: Tests run on Vitest 5.1.2.
- 22a5df8: An open menu keeps its rows in place when its entries update. A Space's context menu, for example, no longer rebuilds every row and loses the highlighted item when its badge or mute state changes.
- 0f406f9: Fix several issues from tester feedback:

  - Dragging an image in the lightbox with a mouse drags the image itself, so you can drop it into another app. Mouse drags no longer switch to the next or previous image.
  - The "Jump to bottom" card shows up once you're more than five screens from the bottom and hides once you're within one and a half. On mobile it's as wide as the message box, keeps the same gap to the screen edges and the message box, and wraps its text to two lines.
  - Notification settings have a separate volume for the notification ping, join and leave sounds, mute and deafen sounds, and camera and screen share sounds. The ping starts at 50% and the others at 100%, or at your earlier sound effects volume if you changed it.
  - A Space no longer shows as unread because of a channel you muted.
  - Mentions in the channel you're looking at clear right away, and reading a channel clears its mention count and notifications.
  - The emoji and GIF panel opens at full height on mobile browsers.
  - Your own camera and screen share always show the local preview.

- 3aea636: A Space whose server doesn't respond stays in the Space rail, dimmed and marked as unreachable, under its last known name. Opening it shows who hosts it and a "Try again" button. While any Space can't be reached, the app checks again every minute
- e7d3755: The space rail's developer menu labels its copy action "Copy DID".
- df4aed3: The voice status panel shows a loading spinner in its connection tile while a call connects or reconnects.
- af1c8e2: Fixes four issues in Spaces and emoji packs:

  - A new Space banner or picture stays on screen until the saved image has loaded, and the old one no longer flashes. The same fix applies to profile banners and avatars.
  - Any legacy community can be removed from the sidebar, through its right-click or long-press menu or from its screen. This includes communities you choose not to move to Spaces and communities owned by other people.
  - Opening several emoji pack links in a row opens each pack. On desktop, a new pack link replaces the open pack, and packs created after Colibri loaded open without a reload.
  - The member count of a Space updates when someone joins or leaves.

- 6b07ebe: A right click on a message or a thread row in the narrow layout opens the same menu as a long press.
- df17b45: Opening a channel while the window is in the background no longer marks its notifications as seen. They clear once you return to the window.

  Media previews, the Inbox popover, Space rail tooltips, call controls and the screen share picker no longer create reactive work that is never cleaned up when their values are read from event handlers.

- Updated dependencies [4fb194e]
- Updated dependencies [2057d47]
- Updated dependencies [841a3cf]
- Updated dependencies [3a3f67d]
  - @colibri-social/lib@0.2.3

## 0.0.3

### Patch Changes

- 2ac8a4d: Send space URIs in the `at:space/` form the current Spaces PDS expects, and keep reading the older `at://{did}/space/...` form
- Updated dependencies [2ac8a4d]
  - @colibri-social/lib@0.2.2

## 0.0.2

### Patch Changes

- 23ffdef: Read space URIs in both the `at://{did}/space/...` and the `at:space/{did}/...` form, and send the legacy form only while the AppView lists the `legacySpaceUris` feature
- Updated dependencies [23ffdef]
  - @colibri-social/lib@0.2.1

## 0.0.1

### Patch Changes

- b6082ed: Fit the call controls on narrow phones. Below 26rem the six buttons spread across the bar instead of overflowing it.
