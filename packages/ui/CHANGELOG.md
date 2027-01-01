# @colibri-social/ui

## 0.4.1

### Patch Changes

- 270254d: Strikethrough, bold, italic and underline now apply to times, mentions, roles and channels in messages
- afd8a38: GIFs with a play limit no longer use up their plays while they are scrolled out of view
- 82c0b8b: Messages can now be forwarded to voice channels
- 011c91b: Adds a backspace button to the emoji picker on mobile
- b0f70f6: Channels and threads now open at the first unread message after you switch Spaces
- b14face: Channel sidebar keeps its rounded corner on Windows and Linux when a Space has a banner
- 9905da4: Supporter badges no longer show a dollar amount in their label
- 30b5a1e: Voice channels only light up for mentions and replies. Mentions, replies and new messages in threads you joined now show on the Space, and threads with unread mentions always stay in the channel list
- b066f0d: Fixes frequently used emojis jumping around as they rank up
- 8e49616: Signing in from the badges docs page returns you to that page
- 158b1f8: Animated AVIF files now play in chat and follow the GIF autoplay and loop settings
- Updated dependencies [158b1f8]
  - @colibri-social/lib@0.4.1

## 0.4.0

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

- 94172b5: Bluesky links can open in Parfait, and Deer Social is removed from the list of apps

  <!-- whatsnew
  title: Parfait joins the menu
  icon: link-round
  body: Bluesky links can now open in Parfait! Pick it as your Bluesky app of choice in Settings > Chat.
  platforms: all
  kind: feature
  -->

### Patch Changes

- d777e60: Threads you are not in have a "Follow thread" option in their menu, so you can follow a thread without posting in it
- d5c0ca0: Fixes the overflow padding CSS variable on popovers, menus and tooltips, which rendered as an invalid value
- b7826d2: A bridge's history import now shows why it covers a shorter range than you picked, and how many days it covers
- 380acb4: Scrolls the Recent row in the GIF picker sideways with a mouse wheel, with smooth motion.
- f02bd56: The default avatar saved when you skip choosing a picture fills the whole square on every device
- d6a7fb5: Bluesky post avatars no longer turn into a blue square on Linux
- 3497740: The empty space to the right of a message's reactions now opens the message actions
- 5de64ce: Shift-click an emoji in the message composer's emoji picker on desktop to insert it and keep the picker open, so you can add several emoji in a row. On desktop the emoji categories now sit in a column on the left, with your Space emoji packs above a divider and the standard categories below. Clicking a category scrolls smoothly to it, and works while you search.

  <!-- whatsnew
  title: This message is big enough for the two of us
  icon: sticker-smile-circle
  body: Shift-click in the emoji picker to add several emoji in a row!
  platforms: web, desktop
  kind: feature
  -->

- 8c4e09c: Opens channels with unread messages at the bottom when the unread divider and the latest message fit on screen together. Otherwise, the divider sits at the top of the message list.
- 5de64ce: The scrollbar in the settings list and the inbox on mobile starts below the title bar.
- a3a1640: Channels, threads and Spaces with pings now also show as unread, and muted ones only show the ping count
- 440a06c: List rows in settings and menus are 4px taller on mobile, which makes them easier to tap
- 02b7e59: The microphone and speaker can be picked in the settings outside a voice channel, and "System default" can be selected again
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
- 64010cf: Clicking anywhere in the message field, including the space above and below the text, now places the cursor in it
- d6a3fa9: Removes the Beta badge from the login screen and the advanced settings
- f5e5ad7: Channels and threads reopen where you left off when you switch away and come back
- 7df5dc2: Adds reordering for emoji packs with synched order across devices

  <!-- whatsnew
  title: Pack it up
  icon: smile-circle
  body: You can now reorder your emoji packs! Head to Settings > My emoji packs, then hit "Reorder Packs".
  platforms: all
  kind: feature
  -->

- 08972d3: Messages that arrive while Colibri is in the background now get an unread marker, and the open channel waits there until you come back
- f8315ee: Stop the Linux taskbar entry from asking for attention after Alt+Tab on KDE Wayland
- a179bcd: The emoji and GIF picker keeps its drag handle while the keyboard is open. Tapping or dragging the handle then hides the keyboard and brings back the full picker.
- 4181066: Fixes performance issues with and adds animations for moving between channels via keyboard navigation; threads are no longer skipped over when navigating via keyboard
- 9013d46: Replies to a hidden message no longer show its text
- c70e025: Fixes starting a thread on a message that was moved from another channel or thread, and reacting to a moved message at the top of its thread
- 12a0233: Unicode compatibility characters (e.g. rich text "fonts") will now also be flattened in the mention typeahead
- 95c398d: With developer mode on, right-clicking a role mention, a role on a profile, a role in Space settings, or an emoji pack, web tile, channel, thread or message chip on desktop shows options to copy its AT-URI or open it in your record explorer. On desktop, the role settings page also shows its own developer box with Copy AT-URI and the explorer link. In Space settings, the developer box now copies the Space's DID.
- 13060db: Space icons in the sidebar show when people are in a voice channel or sharing their screen. Animated Space icons and banners play only while you hover over them, or press them on touch screens.

  <!-- whatsnew
  title: See where the party is
  icon: volume-loud
  body: Space icons in the sidebar now show when people are in a voice channel or sharing their screen.
  platforms: all
  kind: feature
  -->

- 5149ea0: Changes the PDSls links from pdsls.dev to pds.ls
- ac4c268: System tray/status bar support, including a "Close to tray" setting in Settings > Advanced.

  <!-- whatsnew
  title: Here when you need me
  icon: inbox-in
  body: Colibri can now close to your system tray, letting you continue to receive notifications and open back up whenever you need it.
  platforms: desktop
  kind: feature
  -->

- 020fe0a: A single image or video in a message now shows in full at its own shape, up to 550 by 350 pixels, and small images keep their natural size. Very wide or very tall images are no longer cropped.
- 2dee2e2: Jumping to a message now highlights it when reduced motion is on, and touching the screen right after the jump no longer cancels the highlight.
- 7d8cf10: Consecutive lines of emoji in a message sit closer together, so emoji grids such as game results read as one block. Copied text keeps the original line breaks.
- 0dbf1c0: Added fuzzy matching for channel and role typeaheads. Channel suggestions are now listed by set order.
- Updated dependencies [503553f]
- Updated dependencies [b7826d2]
- Updated dependencies [aabd5ea]
- Updated dependencies [7b2fec6]
- Updated dependencies [9d98747]
  - @colibri-social/lib@0.4.0

## 0.3.2

### Patch Changes

- d8926dc: Screen shares in a call can open in their own window from the stream's context menu on macOS, Windows, Linux and the web. While the window is open, the stream leaves the call view in the main window. The window can go fullscreen from its button, a double click or the system controls, and Escape leaves fullscreen. It keeps playing while you move around the app and closes when the share ends.
- 7d0d892: The online status menu in your profile stays open after you pick a status, so you can see the change and pick again.
- bb85e96: Shows the participant's avatar while a video loads when you switch back to a voice channel, and resumes the video sooner.
- 7f01c6e: Emoji in reactions, emoji suggestions, role badges and the message action bar show in full again instead of losing a slice off their top edge.
- c40c869: Creating a private channel or category keeps you in its audience, so you no longer land on an error screen when your own role isn't picked. Saving channel or category permissions that would hide it from you stops with a message explaining how to keep access.

  Roles you can't change for a member show greyed out, as they do for roles above yours. That covers members at or above your highest role. On a role's members page, those members can't be added or removed. Failed role changes explain why.

  Permission previews match the AppView's override order: the default role's override first, then the other roles' overrides together, where any role's Allow beats any role's Deny, then the member override.

- b482899: Thread cards with a reply in the last minute now read "last reply now" instead of "last reply now ago".
- 83a8fdf: Keeps the indentation of text files in the expanded file viewer, and stops right clicks inside a modal from opening the menu of the message behind it.
- f13389c: Settings > Appearance has a time format (auto, 12-hour or 24-hour) and a date format (auto, ISO 8601, day first or month first). Your choice applies to every timestamp and syncs to your other devices.

  <!-- whatsnew
  title: Your clock, your way
  icon: clock-circle
  body: Pick 12-hour or 24-hour times and your favorite date format in Settings > Appearance.
  platforms: all
  kind: feature
  -->

- 977bf3a: Fixed memory usage that kept growing while you switched between Spaces and channels. Channels you left stayed in memory along with their images. The app now levels off at about half of what it used before.

  <!-- whatsnew
  title: Do you remember?
  icon: cpu-bolt
  body: Switching between Spaces and channels no longer makes Colibri use more and more memory. It now needs about half of what it used before!
  platforms: all
  kind: fix
  -->

- d6779e2: Tapping a badge on a touch screen opens its name and description in a bottom drawer. The info no longer stays on screen after you leave the channel.
- d1b9c68: Keeps the saved GIF star in the top-right corner of a media tile, with the download button appearing to its left on hover.
- d1b9c68: Adds a space after an emoji picked from the `:` suggestions in the composer, so you can keep typing right away.
- 7030222: Avatars and Space icons can be up to 5 MB, and banners up to 10 MB. Profile images stay within what your PDS accepts. Animated WebP avatars, icons and banners keep their animation. Animated banners and Space icons follow your autoplay, loop and reduced motion settings.

  <!-- whatsnew
  title: Bigger, livelier pictures
  icon: gallery
  body: Avatars and Space icons can be up to 5 MB, banners up to 10 MB, and animated WebP images keep their animation!
  platforms: all
  kind: fix
  -->

- efa494c: On macOS, the message actions toolbar stays at the top-right corner of the message you hover instead of jumping to the top left.
- bd0a185: Fixed new badges showing up gray until you restarted the app. Badge colors now update while the app is open, and the member list dims every badge next to offline members.
- d4f8163: Colors the Space rail's active indicator from the Space's image, so each side of the ring matches the image edge next to it and flows into the panel edge. The color crossfades when you switch Spaces. Spaces without an image keep the purple indicator.
- a693e61: Holding a link in a message on mobile opens link options with Open link and Copy link. In mobile browsers, holding Open link in the external link warning shows the browser's own link menu. Links in social post previews now ask before opening, like other external links.
- 5dae850: Swiping left in a channel can open its threads. Pick it in Settings under Touch gestures, next to opening the member list and replying to a message.
- 351e85d: With developer mode on, Voice & video settings let you force the codec for your screen share. If your device or a viewer can't handle the codec you picked, the share stops and tells you.
- e46c11d: Very wide images in a message keep the same maximum width as other images and fill their preview, so they no longer stretch across the whole chat.
- b8e7b57: Fixes black blocks above and below the Space rail's active indicator on iPhone and iPad.
- 77d1d83: Following or unfollowing a custom emoji from its info popover in a message no longer moves the popover to the top left corner of the window.
- e4c035c: Fixed channels opening at the wrong scroll position. A channel with unread messages now opens with the "New messages" divider in the middle of the screen, and a channel you've read opens at the bottom.
- 360de60: Fixed messages jumping while you read. When a message at the top of the screen grew or shrank, for example because an image or link preview finished loading, the text you were reading moved. It now stays in place with Bluesky post previews no longer flashing a placeholder when you scroll back to them.
- aecc6d4: Added experimental support for webtiles
- 0215a98: Voice call tiles fill a tall or wide call area: the grid picks the number of columns that gives each tile the most room.
- c6d591a: On Android, the navigation bar no longer shows a white or grey strip. It's transparent and takes the app's background color, and with button navigation the channel list no longer shows through behind the buttons. While a drawer is open, the buttons sit on a dimmed strip.
- e8db2d5: Space URIs (`at:space/...`) in messages turn into links. Channel, thread and message URIs open in Colibri, and other records open in the record explorer chosen in Advanced settings. Picking a channel after `\#` still inserts its URI as plain text.
- d2c74d8: Fixed messages turning invisible when you scroll quickly. Messages that just came into view stayed blank until the app finished measuring them, which left empty gaps in the channel. They now show right away.
- d2c74d8: The bridge settings show a note on history imports that the bridge cut to the last 7 days because the remote server is large.
- 24b0303: Voice channels show unread markers and mention counts for their chat in the channel list and on the chat button of the mobile voice screen. Their menu now has Mark as read and Mute channel, and marking a category as read clears its voice channels too.

  <!-- whatsnew
  title: Voice chat catches up
  icon: chat-round-dots
  body: Voice channels show unread messages and mentions from their chat, and you can mark them as read or mute them.
  platforms: all
  kind: fix
  -->

- 1e83c97: Switching Spaces no longer leaves a focus ring on a message in the new channel.
- 3a5f0e6: Open a camera or screen share in fullscreen from its right-click menu or the button that appears when you move the pointer over the video in a desktop voice call.

  <!-- whatsnew
  title: Fill the screen
  icon: full-screen
  body: Open a camera or screen share in fullscreen from its right-click menu or the button that appears over the video.
  platforms: web, desktop
  kind: fix
  -->

- ef175b6: Scrolling the emoji and GIF grid in the mobile composer picker scrolls the grid without expanding the picker. Pulling down with the grid at the top still shrinks or closes it.
- Updated dependencies [aa056f0]
- Updated dependencies [c40c869]
- Updated dependencies [f13389c]
- Updated dependencies [7030222]
- Updated dependencies [e8db2d5]
  - @colibri-social/lib@0.3.3

## 0.3.1

### Patch Changes

- a4c6fbb: Keep blank lines when you paste several lines into a code block.
- 7321d8a: Images in a quoted post inside a Bluesky embed open in the image viewer.
- f955ff8: Shows the blinking text cursor in the message composer on macOS right after you switch channels, without having to type first.
- 4931402: Hold messages and reactions that would go over the AppView's rate limits. Once a few messages wait, the composer turns red and sending again asks you to slow down. A message the AppView drops for going too fast shows as not sent, with Retry and Delete.
- eaddaaf: Bridge history imports no longer mark channels unread, and an open channel holds its place while an import adds earlier messages above what you're reading. Imported messages also stay in order after your own messages. When a bridge can't see a room or read its earlier messages, the failed import says so and tells you which permission to give. The room picker greys out rooms the bridge can't see and notes rooms it can't import from.
- 4c3acbd: Keep a quote going when you press Shift+Enter on an empty `>` line.
- 26dd3fb: When you ban someone, you can hide their messages from the last hour, 24 hours, 7 days, or all time.
- 4c8814c: Find custom emoji even when you leave out underscores or dashes, so `:neofoxfloof` suggests `:neofox_floof:`.
- eaddaaf: Settings has an Accessibility page. Reduce motion can follow your device, stay on, or stay off, and the choice syncs across your devices. The animated images setting moves there from Chat and now covers custom emoji, profile pictures, banners and role badges as well as GIFs. Haptics moves there from Appearance.
- fc0c33b: Keep the keyboard open on Android when the cursor moves past the start or end of the message field, for example by swiping the spacebar. Moving down from the last line or up from the first line now jumps to the end or start of the message.
- 8fa9348: Show line breaks in Space descriptions on invite cards.
- ecf1f8b: The button that reconnects a self-hosted Space now reads "Sign in", so long account handles no longer push it past the edge of the screen.
- cefa28c: Reduce lag with many animated custom emoji on screen. Animated emoji now redraw only when their next frame is due, decode at a smaller size, and pause while their pane is covered.
- 7a9a511: The reactions list shows "Follow emoji" and "Show pack" right under a custom emoji, along with who made it and which pack it's from, so you no longer need to open the emoji first.
- 01cc9a9: Code blocks in the composer use the same font size as inline code.
- 1577cdb: Moving through emoji suggestions with the arrow keys no longer shifts the list sideways in the macOS app.
- a4d3b6d: Open the Colibri feedback board on bloom.colibri.social from the "Send feedback" button.
- 2f47327: On macOS, the message actions toolbar no longer stays drawn over the day divider after you move the pointer away from a message.
- Updated dependencies [cc57438]
- Updated dependencies [bf8b852]
- Updated dependencies [693311a]
- Updated dependencies [879e879]
- Updated dependencies [4931402]
- Updated dependencies [eaddaaf]
- Updated dependencies [f569492]
  - @colibri-social/lib@0.3.2

## 0.3.0

### Minor Changes

- a211fdf: Colibri supports iPhone Duo, and iPads and tablets get the same new and improved wide-screen layout. The iOS and macOS apps are built with Xcode 27.2 and still run on iOS 15 and macOS 15 or later.

  <!-- whatsnew
  title: We folded.
  icon: smartphone-rotate-2
  body: Colibri now supports iPhone Duo, with a first-class custom layout optimized for the device.
  platforms: ios
  kind: feature
  -->

- 310110d: Mention someone by typing or pasting `@` followed by their DID, such as `@did:plc:...`, and the composer turns it into a mention that shows their name or handle. Type `\` before `@`, `#` or `:` and pick from the list to insert the raw ID instead: a member's DID, a role's ID, a bridged user's ID, a channel's address, or an emoji shortcode that stays as text. Pasted or typed links to channels, threads, messages and emoji packs now show as chips in the composer, and badge tooltips open on the first hover.

### Patch Changes

- 0bc8fbf: Don't translate Bluesky-client links for user until a client is picked
- 592f6e4: Show the reacted emoji large in the tooltip of a reaction, and open the full list of reactors from the "others" link in it.
- 34e569b: The app runs smoother on phones. It uses the screen's full refresh rate (up to 120 Hz) while you scroll and swipe. It stops redrawing the screen while nothing changes, and messages and member lists scroll with less stutter and no longer pop in during fast scrolling. When you open the app, your Spaces and messages show right away while your sign-in reconnects in the background.

  <!-- whatsnew
  title: Gotta go fast
  icon: speedometer-max
  body: Scrolling is smoother, high refresh rate screens get up to 120 Hz, and your Spaces show up right away when you open the app!
  platforms: all
  kind: feature
  -->

- b94bf94: On mobile, the emoji and GIF panel now has a grab handle. Drag it up, tap it, or scroll the grid to expand the panel to full height, and drag down to shrink or close it. The tab bar no longer disappears in Firefox on Android when the browser toolbar shows, or after the keyboard closes over a dialog in the apps.
- 7b6b85f: Haptics work again on Samsung phones and other Android devices that reported touch feedback as off when it was on. The Haptics switch in Appearance settings is always available, and your device's own vibration settings still decide whether Colibri vibrates.
- bc80c98: Tapping a screen share on mobile opens it fullscreen with pinch to zoom, and the call screen stays open behind it. Calls on Android and iOS get an audio output button to switch between the speaker, the phone earpiece and connected headsets. Screen shares from Chrome and Edge no longer pick up the call's own audio, and the Windows app reports when it can't keep Colibri's audio out of a screen share. Joining a call on Android only asks for the microphone, no longer for notifications
- a8ebfa2: Thread cards mark their preview as the latest reply, with a reply icon and "last reply 5m ago" in place of the bare age, once a thread has more than one message.
- cda2456: Emoji in messages and the emoji picker show their shortest name again, such as `:bird:` for 🐦.
- 5d916d6: On mobile, the color picker sheet stays in place while you drag across the color area or the hue slider. Drag the handle or the title to dismiss it.
- 52651ce: The bar above the composer shows "Editing message" without the text of the message you are editing
- 3d55003: The message list scrolls again after you send a message.
- 104cf56: A video you just sent shows a loading placeholder until it's ready to play, instead of "Couldn't load this video", and keeps its aspect ratio on iOS
- d398082: Sending a message after you close the on-screen keyboard keeps the keyboard closed.
- 323dd3a: Owners of a Space hosted on their own account can add their server's rate limit bypass key under **Manage Space** > **Hosting**. Colibri checks the key with the server before it saves it, then bridges and history imports for the Space skip the server's rate limits. The Hosting page shows when the server stops accepting the key, and the key can be replaced or removed there.
- 4c8904e: Rewords the "own account" option in Create Space so it asks for a separate account made for the Space, not the one you chat with.
- 93bfc0e: Fixes emoji search on macOS autocorrecting your query and needing several clicks before a pick goes through. Search fields no longer autocorrect, autocapitalize, spellcheck or suggest text.
- 0fdd308: Opening a Space loads every channel's threads with one request. Confirm dialogs opened from inside another dialog keep keyboard focus. Swiping a drawer closed on Android no longer throws an error. The live connection asks you to grant missing access when your sign-in lacks it, and it waits out a stalled browser storage. On Mac, a file picker that can't open no longer closes Colibri. On Linux, Colibri prints why it can't start, and it no longer crashes, when its files are missing.
- 097409c: Dialogs move above the on-screen keyboard on phones and tablets, so the alt text field stays visible while you type.
- ec23c1f: The member list keeps a member highlighted while their profile popover is open
- 4be352c: Fixes the app ignoring every tap and scroll outside the tab bar after a bottom sheet and a dialog were open at the same time.
- 713d7f2: Videos in a format the Linux app can't play, such as videos in Bluesky posts, offer to open in your video player or download, spinners are shown when trying to re-fetch an image
- c79cfc3: Followed emoji packs show their Copy Pack Link and Remove buttons on a separate row, so the pack name and owner have room on narrow screens.
- 63f9ec2: The message toolbar hides once its message scrolls out of the list, so it no longer floats over the channel header or the composer while you scroll.
- b6840b5: A message's action toolbar shown by keyboard focus hides once you move the mouse, so it no longer stays on screen next to the toolbar of the message you hover
- 2de44bc: Scrolling through messages is smoother on phones.
- ef6227d: Joining a Space with more than 75 members sets its notifications to mentions and replies. A new "Quieter large Spaces" switch in the notification settings turns this off, and it syncs across your devices
- c0879da: Animated WebP images now follow the GIF autoplay and replay settings.
- d63b2a9: The create Space screen now says Spaces hosted by Colibri are hosted in the EU.
- 7d446c9: Tapping the jump to bottom button now lands on the newest message on Android, even when a fling is still running or images further down finish loading after the jump.
- ffd00c2: Pasting a link copied from the browser address bar inserts a Markdown link labeled with the page title. Plain paste inserts the bare URL.
- cda2456: Videos you start before they finish loading now play once they're ready. You no longer have to press the pause button to get them going.
- 1d8f142: When you upload a custom emoji, a preview shows it on a dark and a light background, inline in a message and in a reaction, so you can check it before you name it.
- 5068c20: Adds "Download video" when you long-press a video in chat or in the media viewer, makes fullscreen video work on Android, lets the play button start short videos, and stops the seek bar from triggering swipe to reply
- eb21cb9: Only use typing indicators when the composer is focused and the user is actively typing
- 8e7a928: The eye in speech bubble emoji renders as one Twemoji instead of two separate emoji, and the emoji suggestions in the composer no longer shift sideways while you move through them. Emoji without a Twemoji design are hidden from the picker and suggestions.
- 538bc80: Blank lines between a quote and the text around it now show up in messages.
- 1731d37: Threads have a "Leave thread" option in their menu in place of the "Follow thread" toggle, so you can also leave a thread that was started from your message
- eb3161a: On phones and tablets, the save star on GIFs sits in the top-right corner of the image again.
- cc97c9f: Bridge channel links are grouped under their categories, so channels with the same name in different categories can be told apart
- 39dd4b2: Videos that reload while playing now keep playing from where they were. Before, they stopped on the first frame while the button still showed pause.
- 31c7dec: Reaction tooltips show the shortest name for an emoji, such as `:gasp:` for 🫢, and those shorter names also work as shortcodes in the composer and the emoji picker.
- 5e15d94: Bridge settings show a history import that waits for another import in the same Space as queued.
- dd581f7: Shows a minimize icon on the video fullscreen button while the video is in fullscreen.
- c654af1: Opening a message from a notification lands on that message, and colibri.social links tapped in other apps open in the app on Android and iOS.
- c84889b: The double-tap reaction in Settings > Chat can now be a custom emoji from your own or followed emoji. In Spaces that don't allow that emoji, double tap reacts with the last regular emoji you picked.
- dc24b1e: Bluemoji reactions with uppercase letters in their name show their image instead of the name spilling out of the reaction and the Reactions list
- d415cb1: Downloading a file now shows a toast with its progress, which turns into the saved message once the file is done.
- ff82e9b: You can turn off crash and error reports with **Send error reports** in Advanced settings. The choice syncs to every device signed in to your account, and the desktop and mobile apps stop sending native reports too.
- 608646f: The chat no longer shifts sideways when its scrollbar appears.
- a211fdf: Fixed the message list sometimes no longer scrolling after you sent a message with an image.
- 0c42ed1: Right-click a desktop message to use one of your top four reactions, or choose Add Reaction to open the emoji picker where you clicked.
- 4fa51d9: The handle below a Space's banner shows without a second "@" next to its icon. On the Space profile settings page, Space admins can choose whether it shows the owner's handle, the Space host's handle, or no handle.
- b3170db: Starting a reply at the bottom of a channel pushes the messages up, and cancelling it no longer jumps them up before they slide back. A reply you started stays in place when you switch channels and after a restart, like your draft text.
- 8ce8f09: Photos and videos are compressed and stripped of location and other metadata as soon as you attach them. Videos are converted to VP9 so they play in the Linux app, and large phone videos now fit under the upload limit. Small video tiles in a gallery show only the clock and the fullscreen button, so the controls no longer overlap, and clicking or tapping anywhere on one pauses or plays it.

  <!-- whatsnew
  title: Making more space
  icon: gallery-send
  body: Colibri now optimizes pictures and videos for faster uploads and better privacy!
  platforms: all
  kind: feature
  -->

- 5a51e7d: The emoji category bar now scrolls sideways with a mouse wheel, and it keeps the category you're browsing in view.
- 7a9d0e1: Fixes text next to an emoji sometimes changing on WebKit-based apps
- acc4abe: You can change your name color while your profile syncs with Bluesky.
- c09f727: Fixes reordering roles as a member with Manage roles. Only roles below your own move, and they keep the positions they already had between them.

  Adds the Administrator role permission. Members with it can do everything the Space owner can except delete the Space, and channel permissions never hide a channel from them or stop them posting.

  Adds an "Attach files" permission. Where it's turned off, the composer hides the upload and GIF buttons, ignores pasted and dropped files, and forwarding a message with files skips that channel. GIF and media links from members without it show as plain links.

- 719e666: Space pictures in the space rail and elsewhere load again after a failed first attempt, such as right after a reload.
- Updated dependencies [b0dc503]
- Updated dependencies [323dd3a]
- Updated dependencies [0fdd308]
- Updated dependencies [e71046e]
- Updated dependencies [310110d]
  - @colibri-social/lib@0.3.0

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
