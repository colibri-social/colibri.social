# @colibri-social/app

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
