# @colibri-social/wrapper

## 0.10.1

### Patch Changes

- 1b47f23: The desktop and mobile apps now identify themselves as `Colibri/<version>` in their user agent
- 8a5f783: Use ksni backend for systray for left-click tray behavior
- 2255744: The Windows taskbar icon now shows how many unread pings you have
- Updated dependencies [270254d]
- Updated dependencies [afd8a38]
- Updated dependencies [82c0b8b]
- Updated dependencies [011c91b]
- Updated dependencies [1b47f23]
- Updated dependencies [a51a91e]
- Updated dependencies [b0f70f6]
- Updated dependencies [b14face]
- Updated dependencies [9905da4]
- Updated dependencies [38a98d2]
- Updated dependencies [2255744]
- Updated dependencies [30b5a1e]
- Updated dependencies [8e49616]
- Updated dependencies [4381426]
- Updated dependencies [158b1f8]
  - @colibri-social/app@0.5.1

## 0.10.0

### Minor Changes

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

- ac4c268: System tray/status bar support, including a "Close to tray" setting in Settings > Advanced.

  <!-- whatsnew
  title: Here when you need me
  icon: inbox-in
  body: Colibri can now close to your system tray, letting you continue to receive notifications and open back up whenever you need it.
  platforms: desktop
  kind: feature
  -->

### Patch Changes

- ec6307b: Fixed "Open folder" after a download on Linux desktops without a file manager that can highlight a file, such as COSMIC. On those desktops, Colibri opens the folder in your default file manager.
- 969aba2: Fixed sign-in and Colibri links not reopening the app on some Linux desktops, such as niri, Sway and Hyprland, when Colibri is installed from a package.
- 2040935: The Support Colibri settings page now shows in every non-store build
- 5de64ce: Shift-click an emoji in the message composer's emoji picker on desktop to insert it and keep the picker open, so you can add several emoji in a row. On desktop the emoji categories now sit in a column on the left, with your Space emoji packs above a divider and the standard categories below. Clicking a category scrolls smoothly to it, and works while you search.

  <!-- whatsnew
  title: This message is big enough for the two of us
  icon: sticker-smile-circle
  body: Shift-click in the emoji picker to add several emoji in a row!
  platforms: web, desktop
  kind: feature
  -->

- 583c2e3: Voice calls on iOS restart other people's audio once the call takes over the speaker, and a volume above 100% falls back to 100% while iOS holds the call audio instead of going silent.
- 5de64ce: Fixed messages showing more than one action toolbar at once on desktop, mostly after reacting or while scrolling. Only the message under the pointer, or the one whose menu is open, shows its toolbar now, and the toolbar follows the pointer as the list scrolls.

  <!-- whatsnew
  title: Last toolbar standing
  icon: cursor
  body: Reacting or scrolling no longer leaves extra message toolbars behind!
  platforms: macos
  kind: fix
  -->

- eb44938: Debug information and the Advanced settings page now show the current Colibri version instead of an outdated one.
- f8315ee: Stop the Linux taskbar entry from asking for attention after Alt+Tab on KDE Wayland
- e2cc9c7: Close a stream's popout window closes when the stream ends on Windows
- 13060db: Space icons in the sidebar show when people are in a voice channel or sharing their screen. Animated Space icons and banners play only while you hover over them, or press them on touch screens.

  <!-- whatsnew
  title: See where the party is
  icon: volume-loud
  body: Space icons in the sidebar now show when people are in a voice channel or sharing their screen.
  platforms: all
  kind: feature
  -->

- Updated dependencies [503553f]
- Updated dependencies [97ca858]
- Updated dependencies [5e2c410]
- Updated dependencies [d777e60]
- Updated dependencies [45265b2]
- Updated dependencies [e31d668]
- Updated dependencies [0e1386c]
- Updated dependencies [412b448]
- Updated dependencies [3078bb9]
- Updated dependencies [504d612]
- Updated dependencies [d339ab0]
- Updated dependencies [b7826d2]
- Updated dependencies [af5ce35]
- Updated dependencies [ceb51ef]
- Updated dependencies [de9de37]
- Updated dependencies [da5e468]
- Updated dependencies [5fe44d6]
- Updated dependencies [f02bd56]
- Updated dependencies [d6a7fb5]
- Updated dependencies [2040935]
- Updated dependencies [e804588]
- Updated dependencies [6b4443d]
- Updated dependencies [e71fad0]
- Updated dependencies [5c6b65a]
- Updated dependencies [5de64ce]
- Updated dependencies [aabd5ea]
- Updated dependencies [5de64ce]
- Updated dependencies [583c2e3]
- Updated dependencies [a3a1640]
- Updated dependencies [45fbc56]
- Updated dependencies [440a06c]
- Updated dependencies [c2c73f2]
- Updated dependencies [02b7e59]
- Updated dependencies [9d98747]
- Updated dependencies [ce4de51]
- Updated dependencies [5de64ce]
- Updated dependencies [978f0bc]
- Updated dependencies [afd4ba0]
- Updated dependencies [0becbe3]
- Updated dependencies [f0099e4]
- Updated dependencies [7b2fec6]
- Updated dependencies [9d98747]
- Updated dependencies [b6ff529]
- Updated dependencies [eb44938]
- Updated dependencies [f5e5ad7]
- Updated dependencies [8432eb5]
- Updated dependencies [7df5dc2]
- Updated dependencies [edd2f22]
- Updated dependencies [08972d3]
- Updated dependencies [edc269f]
- Updated dependencies [cacff3d]
- Updated dependencies [4181066]
- Updated dependencies [0957f85]
- Updated dependencies [08972d3]
- Updated dependencies [9013d46]
- Updated dependencies [3afa126]
- Updated dependencies [758666f]
- Updated dependencies [c70e025]
- Updated dependencies [740d9b2]
- Updated dependencies [a50e389]
- Updated dependencies [95c398d]
- Updated dependencies [13060db]
- Updated dependencies [81b88a3]
- Updated dependencies [94172b5]
- Updated dependencies [5149ea0]
- Updated dependencies [d198f0e]
- Updated dependencies [ac4c268]
- Updated dependencies [2dee2e2]
- Updated dependencies [334c654]
- Updated dependencies [7d8cf10]
- Updated dependencies [0dbf1c0]
- Updated dependencies [a1a1816]
  - @colibri-social/app@0.5.0

## 0.9.0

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
- 4f85056: Calls that can't connect, a blocked microphone, screen shares that fail to start or show no picture, and Windows captures that stay black now send a report to the crash reporter. Healthy calls send nothing.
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

- 9cfb21b: Typing anywhere in an open channel on desktop now writes into the message box, so you no longer need to click into it first.

  <!-- whatsnew
  title: Keyboard warriors, unite!
  icon: keyboard
  body: Typing anywhere in an open channel goes straight into the message box, so you don't need to click into it first.
  platforms: web, desktop
  kind: fix
  -->

- e4e195f: Use the GPU video encoder on Linux when the driver offers one through VA-API, which lowers CPU use during screen shares. Screen shares also use a GPU encoder that only works without layered video, and drop frames before resolution when bandwidth runs short, at every frame rate. Set `COLIBRI_NO_VAAPI=1` to encode in software on Linux.
- c6d591a: On Android, the navigation bar no longer shows a white or grey strip. It's transparent and takes the app's background color, and with button navigation the channel list no longer shows through behind the buttons. While a drawer is open, the buttons sit on a dimmed strip.
- 24b0303: Voice channels show unread markers and mention counts for their chat in the channel list and on the chat button of the mobile voice screen. Their menu now has Mark as read and Mute channel, and marking a category as read clears its voice channels too.

  <!-- whatsnew
  title: Voice chat catches up
  icon: chat-round-dots
  body: Voice channels show unread messages and mentions from their chat, and you can mark them as read or mute them.
  platforms: all
  kind: fix
  -->

- 3a5f0e6: Open a camera or screen share in fullscreen from its right-click menu or the button that appears when you move the pointer over the video in a desktop voice call.

  <!-- whatsnew
  title: Fill the screen
  icon: full-screen
  body: Open a camera or screen share in fullscreen from its right-click menu or the button that appears over the video.
  platforms: web, desktop
  kind: fix
  -->

- Updated dependencies [d8926dc]
- Updated dependencies [7d0d892]
- Updated dependencies [bb85e96]
- Updated dependencies [7f01c6e]
- Updated dependencies [4f85056]
- Updated dependencies [aa056f0]
- Updated dependencies [c40c869]
- Updated dependencies [75e7703]
- Updated dependencies [a310b38]
- Updated dependencies [54f5da6]
- Updated dependencies [f13389c]
- Updated dependencies [977bf3a]
- Updated dependencies [7030222]
- Updated dependencies [cb9bf90]
- Updated dependencies [efa494c]
- Updated dependencies [31dff4f]
- Updated dependencies [18a46b5]
- Updated dependencies [bd0a185]
- Updated dependencies [cbedfa3]
- Updated dependencies [a693e61]
- Updated dependencies [9cfb21b]
- Updated dependencies [3568066]
- Updated dependencies [5dae850]
- Updated dependencies [55b1ad9]
- Updated dependencies [351e85d]
- Updated dependencies [c72174c]
- Updated dependencies [e4e195f]
- Updated dependencies [eb73e4a]
- Updated dependencies [39e37dc]
- Updated dependencies [77d1d83]
- Updated dependencies [e4c035c]
- Updated dependencies [360de60]
- Updated dependencies [288a302]
- Updated dependencies [aecc6d4]
- Updated dependencies [0215a98]
- Updated dependencies [c6d591a]
- Updated dependencies [d2c74d8]
- Updated dependencies [24b0303]
- Updated dependencies [96f82f8]
- Updated dependencies [3a5f0e6]
- Updated dependencies [d8926dc]
- Updated dependencies [b8e7b57]
  - @colibri-social/app@0.4.0

## 0.8.3

### Patch Changes

- d747c1a: Fixes the macOS app not opening on Intel Macs.

## 0.8.2

### Patch Changes

- Updated dependencies [7374ecc]
  - @colibri-social/app@0.3.2

## 0.8.1

### Patch Changes

- cc57438: Screen shares of games and other fast-moving content look cleaner, and a share stops uploading while nobody is watching it. On Windows, shares use the graphics card's encoder, the picture arrives about half a second sooner, and the yellow capture border stays away when a game enters or leaves fullscreen. Viewers keep a share's sound and picture in sync, and a viewer on an unsteady connection settles on one quality.

  <!-- whatsnew
  title: At any rate...
  icon: gamepad-minimalistic
  body: Screen shares of games and other fast-moving content should look cleaner, and a share stops uploading while nobody is watching it.
  platforms: desktop
  kind: fix
  -->

- 757a51d: On Linux, the desktop app keeps your sign-in and other app data in `~/.local/share/social.colibri.app` (or your `XDG_DATA_HOME`). Clearing `~/.cache` no longer signs you out. Existing data moves there on the next launch.
- f66ae74: The desktop window can now shrink to 560 px tall, so it fits on shorter screens and in half-height tiled layouts.
- 6f1c462: Sign in on macOS when the sign-in window does not open. Colibri now shows the waiting screen right away, with buttons to open the sign-in page in your default browser or copy its link.
- 8151816: Fixes updates for the Linux rpm and deb packages. Installing an update asks for your password once, and installs on Fedora versions that require signed packages. If an update can't be installed, Colibri tells you after it restarts and links to the download page.
- 66eb0fe: Dragging the title bar moves the window again in the Linux app on X11 desktops such as Cinnamon and GNOME on Xorg. Dragging a window edge resizes it again too.
- Updated dependencies [cc57438]
- Updated dependencies [bf8b852]
- Updated dependencies [3589a1a]
- Updated dependencies [8d7a173]
- Updated dependencies [2173438]
- Updated dependencies [7321d8a]
- Updated dependencies [879e879]
- Updated dependencies [28e2f30]
- Updated dependencies [4931402]
- Updated dependencies [6f1c462]
- Updated dependencies [eaddaaf]
- Updated dependencies [26dd3fb]
- Updated dependencies [4c8814c]
- Updated dependencies [eaddaaf]
- Updated dependencies [26b8727]
- Updated dependencies [d6a0daf]
- Updated dependencies [ecf1f8b]
- Updated dependencies [cefa28c]
- Updated dependencies [7a9a511]
- Updated dependencies [fee357c]
- Updated dependencies [01cc9a9]
- Updated dependencies [9b55dc5]
- Updated dependencies [cc57438]
- Updated dependencies [f569492]
- Updated dependencies [a4d3b6d]
- Updated dependencies [8151816]
- Updated dependencies [0418a46]
- Updated dependencies [2f47327]
  - @colibri-social/app@0.3.1

## 0.8.0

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

- 8ce8f09: Photos and videos are compressed and stripped of location and other metadata as soon as you attach them. Videos are converted to VP9 so they play in the Linux app, and large phone videos now fit under the upload limit. Small video tiles in a gallery show only the clock and the fullscreen button, so the controls no longer overlap, and clicking or tapping anywhere on one pauses or plays it.

  <!-- whatsnew
  title: Making more space
  icon: gallery-send
  body: Colibri now optimizes pictures and videos for faster uploads and better privacy!
  platforms: all
  kind: feature
  -->

### Patch Changes

- 7b6b85f: Haptics work again on Samsung phones and other Android devices that reported touch feedback as off when it was on. The Haptics switch in Appearance settings is always available, and your device's own vibration settings still decide whether Colibri vibrates.
- bc80c98: Tapping a screen share on mobile opens it fullscreen with pinch to zoom, and the call screen stays open behind it. Calls on Android and iOS get an audio output button to switch between the speaker, the phone earpiece and connected headsets. Screen shares from Chrome and Edge no longer pick up the call's own audio, and the Windows app reports when it can't keep Colibri's audio out of a screen share. Joining a call on Android only asks for the microphone, no longer for notifications
- 91dc0e4: On Linux, you can sign in when your account's server is on your local network.
- 0fdd308: Opening a Space loads every channel's threads with one request. Confirm dialogs opened from inside another dialog keep keyboard focus. Swiping a drawer closed on Android no longer throws an error. The live connection asks you to grant missing access when your sign-in lacks it, and it waits out a stalled browser storage. On Mac, a file picker that can't open no longer closes Colibri. On Linux, Colibri prints why it can't start, and it no longer crashes, when its files are missing.
- 8246d82: On iOS, calls keep running when you lock the screen or switch apps, show up in the system call controls, and turn your camera off while the app is in the background. Call sounds play right away instead of several arriving at once later, and muting uses the system call tone.
- 93e4c67: Screen shares from the desktop app on macOS and Windows keep their sound in step with the picture. Previously viewers heard the sound slightly before they saw it. The call debug panel shows how far the screen sound and picture are apart.
- 8541884: On iOS, the channel view no longer collapses to the header and composer after you attach media, and the composer stays above the keyboard when Colibri runs in a Split View or Stage Manager window on iPad.
- eace15d: The desktop app's toast after saving a file has an "Open folder" button that shows the file in Finder, Explorer, or your file manager
- 5068c20: Adds "Download video" when you long-press a video in chat or in the media viewer, makes fullscreen video work on Android, lets the play button start short videos, and stops the seek bar from triggering swipe to reply
- e558515: Fixes Android closing as soon as you join a voice channel when microphone access has not been granted yet. The microphone prompt now appears and the call continues either way.
- d28721a: Fixes the Android back gesture closing the app when you use it right after launching into a channel. It now goes back to the Space rail.
- c654af1: Opening a message from a notification lands on that message, and colibri.social links tapped in other apps open in the app on Android and iOS.
- d415cb1: Downloading a file now shows a toast with its progress, which turns into the saved message once the file is done.
- ff82e9b: You can turn off crash and error reports with **Send error reports** in Advanced settings. The choice syncs to every device signed in to your account, and the desktop and mobile apps stop sending native reports too.
- 09b2fc3: iOS App Store builds carry the build number that CI sets for them.
- cd46cce: The Mac app keeps receiving messages, pings and read positions while its window is in the background. Reading a channel on one device clears its unread line, unread dot and pings on your other devices, and a read position that fails to save is retried.
- Updated dependencies [0654f18]
- Updated dependencies [16ba0b0]
- Updated dependencies [9747491]
- Updated dependencies [f0f7198]
- Updated dependencies [e777753]
- Updated dependencies [0bc8fbf]
- Updated dependencies [430fa8a]
- Updated dependencies [592f6e4]
- Updated dependencies [8ec9199]
- Updated dependencies [c65dfd4]
- Updated dependencies [d22c7c4]
- Updated dependencies [fc762a9]
- Updated dependencies [34e569b]
- Updated dependencies [6f98920]
- Updated dependencies [cd46cce]
- Updated dependencies [a296208]
- Updated dependencies [b94bf94]
- Updated dependencies [cb67892]
- Updated dependencies [7b6b85f]
- Updated dependencies [bc80c98]
- Updated dependencies [3f0808c]
- Updated dependencies [edc5d2a]
- Updated dependencies [c07aff4]
- Updated dependencies [b0dc503]
- Updated dependencies [81c2124]
- Updated dependencies [46fcd5b]
- Updated dependencies [995d5f1]
- Updated dependencies [52651ce]
- Updated dependencies [104cf56]
- Updated dependencies [d398082]
- Updated dependencies [323dd3a]
- Updated dependencies [bbe2b9b]
- Updated dependencies [0fdd308]
- Updated dependencies [a211fdf]
- Updated dependencies [a4cea11]
- Updated dependencies [097409c]
- Updated dependencies [92abe2b]
- Updated dependencies [8246d82]
- Updated dependencies [ec23c1f]
- Updated dependencies [713d7f2]
- Updated dependencies [c79cfc3]
- Updated dependencies [93e4c67]
- Updated dependencies [0ff7bde]
- Updated dependencies [9f5596e]
- Updated dependencies [2de44bc]
- Updated dependencies [1a41ff0]
- Updated dependencies [84b0894]
- Updated dependencies [ef6227d]
- Updated dependencies [c09a4c8]
- Updated dependencies [562ecca]
- Updated dependencies [dc52162]
- Updated dependencies [0c69d33]
- Updated dependencies [eace15d]
- Updated dependencies [5068c20]
- Updated dependencies [eb21cb9]
- Updated dependencies [318277d]
- Updated dependencies [7648714]
- Updated dependencies [c6203d2]
- Updated dependencies [eace15d]
- Updated dependencies [bb999e1]
- Updated dependencies [e942e49]
- Updated dependencies [1731d37]
- Updated dependencies [dc98b80]
- Updated dependencies [cc97c9f]
- Updated dependencies [31c7dec]
- Updated dependencies [5e15d94]
- Updated dependencies [5bdc160]
- Updated dependencies [1b9ae1b]
- Updated dependencies [61c523e]
- Updated dependencies [d28721a]
- Updated dependencies [947dedc]
- Updated dependencies [c654af1]
- Updated dependencies [c84889b]
- Updated dependencies [dc24b1e]
- Updated dependencies [2f65412]
- Updated dependencies [a2d49b7]
- Updated dependencies [d415cb1]
- Updated dependencies [ff82e9b]
- Updated dependencies [0c42ed1]
- Updated dependencies [4fa51d9]
- Updated dependencies [b3170db]
- Updated dependencies [078ddca]
- Updated dependencies [83c9b21]
- Updated dependencies [310110d]
- Updated dependencies [8ce8f09]
- Updated dependencies [cd46cce]
- Updated dependencies [7a9d0e1]
- Updated dependencies [acc4abe]
- Updated dependencies [c09f727]
- Updated dependencies [a211fdf]
  - @colibri-social/app@0.3.0

## 0.7.6

### Patch Changes

- 0096080: On Android, your microphone stays on during a voice call after you minimize the app.
- c919783: On Android, message sounds now follow the notification volume. Outside a call they used the call volume, or the media volume with headphones connected.
- c06d6ca: On Windows, Colibri shows a prompt to download the Microsoft Edge WebView2 Runtime when it's missing. Before, the app closed right after launch without a message.
- 1184358: Opening the Linux app from a desktop notification keeps a maximized window at its size.
- 883e131: Fixes three crashes. Opening a channel no longer crashes the app when you switch views quickly. Spring animations play on iOS 16 instead of throwing. Starting screen share audio on Linux no longer crashes the app when it was launched without a terminal.
- 0cab6a9: The .deb package now installs an AppArmor profile that keeps the Chromium sandbox working, and the AppImage starts without the sandbox where the system blocks it
- 20d6974: The Linux app icon has rounded corners in the taskbar
- 6a587b9: Times and dates follow your system settings: the 12-hour or 24-hour clock from your device, and the date format of your region.
- 5194c9a: Sharing a window or screen on Windows 11 asks Windows to hide the yellow capture border.
- Updated dependencies [b50488e]
- Updated dependencies [380e9ed]
- Updated dependencies [fc6c588]
- Updated dependencies [b3e7e92]
- Updated dependencies [6123626]
- Updated dependencies [6b49c7e]
- Updated dependencies [75ae697]
- Updated dependencies [c3f9f7d]
- Updated dependencies [c3f9f7d]
- Updated dependencies [5944745]
- Updated dependencies [d34355f]
- Updated dependencies [5e59ccf]
- Updated dependencies [b50488e]
- Updated dependencies [e35fa12]
- Updated dependencies [34edf84]
- Updated dependencies [12ff04f]
- Updated dependencies [5e59ccf]
- Updated dependencies [568d4ef]
- Updated dependencies [12c9e24]
- Updated dependencies [e6f8f56]
- Updated dependencies [429e795]
- Updated dependencies [0e633f8]
- Updated dependencies [766e2b0]
- Updated dependencies [4b59fef]
- Updated dependencies [0ccc40a]
- Updated dependencies [e68d47c]
- Updated dependencies [bf7794c]
- Updated dependencies [579f785]
- Updated dependencies [49173c3]
- Updated dependencies [3fc60ed]
- Updated dependencies [c558784]
- Updated dependencies [579f785]
- Updated dependencies [dedba6d]
- Updated dependencies [db6589b]
- Updated dependencies [766e2b0]
- Updated dependencies [918bfa4]
- Updated dependencies [6a587b9]
- Updated dependencies [012c7e2]
- Updated dependencies [579f785]
- Updated dependencies [19ae0cb]
  - @colibri-social/app@0.2.0

## 0.7.5

### Patch Changes

- Updated dependencies [cc44188]
- Updated dependencies [a17369e]
  - @colibri-social/app@0.1.1

## 0.7.4

### Patch Changes

- Updated dependencies [60cfdf0]
- Updated dependencies [3b7a541]
- Updated dependencies [4fb194e]
- Updated dependencies [3a3f67d]
- Updated dependencies [811e1b8]
- Updated dependencies [c2536a8]
- Updated dependencies [0afa5a7]
- Updated dependencies [0f406f9]
- Updated dependencies [2057d47]
- Updated dependencies [267a725]
- Updated dependencies [14628ef]
- Updated dependencies [4586930]
- Updated dependencies [3aea636]
- Updated dependencies [ef2be5d]
- Updated dependencies [4d7eb98]
- Updated dependencies [a05833e]
- Updated dependencies [4d7eb98]
- Updated dependencies [90f3e31]
- Updated dependencies [af1c8e2]
- Updated dependencies [c67f30e]
- Updated dependencies [1df46ab]
- Updated dependencies [841a3cf]
- Updated dependencies [ee3d18c]
- Updated dependencies [2101679]
- Updated dependencies [df17b45]
  - @colibri-social/app@0.1.0

## 0.7.3

### Patch Changes

- Updated dependencies [2ac8a4d]
  - @colibri-social/app@0.0.3

## 0.7.2

### Patch Changes

- Updated dependencies [afb2445]
- Updated dependencies [1b63755]
- Updated dependencies [2d51a20]
- Updated dependencies [569bc0e]
- Updated dependencies [1b63755]
- Updated dependencies [23ffdef]
- Updated dependencies [1b63755]
  - @colibri-social/app@0.0.2

## 0.7.1

### Patch Changes

- @colibri-social/app@0.0.1

## 0.7.0

### Minor Changes

- ce8a21f: Launch What's New entry for the new design.

  <!-- whatsnew
  title: A new coat of paint
  icon: palette
  body: We've got a completely new app! Enjoy the smoothness of a UI remade from the ground up.
  platforms: all
  kind: feature
  -->

- ce8a21f: Launch What's New entry for Spaces.

  <!-- whatsnew
  title: Communities are now Spaces
  icon: stars
  body: Starting now, all messages on Colibri are private! They are still stored on your Atmosphere account. You can convert old communities you own to Spaces by nagivating to them.
  platforms: all
  kind: feature
  releaseTitle: Colibri Spaces
  heroImage: /release-notes/0.7.0.webp
  -->

- ce8a21f: Launch What's New entry for channel access.

  <!-- whatsnew
  title: Private Channels
  icon: lock-keyhole
  body: A channel can limit who reads it and, separately, who posts in it. The member list shows the people who can see the channel you're in!
  platforms: all
  kind: feature
  -->

- ce8a21f: Launch What's New entry for synced settings.

  <!-- whatsnew
  title: Synching Settings
  icon: refresh-circle
  body: Read positions, mutes, notification levels and the order of your Spaces now stay in sync across your devices while you use them!
  platforms: all
  kind: feature
  -->

## 0.4.0

### Patch Changes

- 3df4a43: Fixes the fullscreen button on videos doing nothing in the macOS app.

  <!-- whatsnew
  title: Go big or go home
  icon: corners-out-fill
  body: The fullscreen button on a video now properly fullscreens the video.
  platforms: macos
  kind: fix
  -->

- Updated dependencies [c92163e]
- Updated dependencies [e71438b]
- Updated dependencies [b9abaed]
- Updated dependencies [b4b841e]
- Updated dependencies [3df4a43]
- Updated dependencies [35d15c3]
- Updated dependencies [912a90c]
- Updated dependencies [0096efa]
- Updated dependencies [44b4a34]
- Updated dependencies [b9abaed]
- Updated dependencies [80c75c0]
- Updated dependencies [e71438b]
- Updated dependencies [912a90c]
- Updated dependencies [e66562a]
- Updated dependencies [c7c105d]
- Updated dependencies [5a7aba1]
- Updated dependencies [9d58fa1]
- Updated dependencies [d9e6fdd]
- Updated dependencies [25ea05b]
- Updated dependencies [b40264f]
- Updated dependencies [ee90e53]
  - @colibri-social/client@0.4.0

## 0.3.0

### Minor Changes

- 3f13c9f: Fixes desktop notifications never appearing and adds an unread badge to the macOS dock. The notification plugin always reports permission as granted on desktop, so the code that switches notifications on after a successful prompt never ran and the setting stayed off unless you found the toggle in settings yourself. Desktop now opts in once on first launch, and turning it off still sticks. In-app toasts also stopped appearing entirely once notifications were on, even with the window focused, so those are back whenever the window is in front. On macOS notifications are now delivered through the system notification centre: they carry the sender's avatar, group per channel, open the right message when clicked, and disappear once the message is read. Windows notifications are now native toasts carrying the sender's avatar that open the right message when clicked. Windows does not group by channel and does not clear a toast once the message is read, since the toast API exposes no way to do either.

  <!-- whatsnew
  title: Desktop notifications
  icon: bell-ringing-fill
  body: Desktop notifications no longer need to be switched on by hand, and on macOS and Windows they show the sender's avatar and take you straight to the message. Your unread mention count now shows on the macOS dock icon.
  platforms: desktop
  kind: feature
  -->

### Patch Changes

- 90d61ff: Android push notifications now carry a "Mark as read" button, and author avatars in them are round instead of square.

  <!-- whatsnew
  title: Mark conversations read from the notification
  icon: checks-fill
  platforms: android
  kind: fix
  body: Notifications now have a "Mark as read" button that clears the conversation without opening the app, and author avatars in them are finally round.
  -->

- bab80fb: Take the work out of the mobile pane swipe. The drag no longer reads `window.innerWidth` in between the inline style writes it makes on four elements, so it stops forcing a layout flush every frame. Pointer moves are coalesced to one delivery per animation frame instead of one per event, which also covers swipe-to-reply, since every message row runs the same recognizer. The panes translate by pixels rather than a mixed-unit `calc()`, and animate `transform` through `translate3d` rather than the individual `translate` property, which keeps their layer geometry independent of layout mid-drag.

  Also fixes three things found alongside it: a swipe that starts over a category header no longer fires the collapse toggle (which persisted to local storage, so the channels stayed hidden afterwards), members without the manage permission can no longer start a category drag that freezes sidebar scrolling and then does nothing, and a touch drag now always requires a deliberate hold before a channel enters drag mode instead of depending on how the device reports its primary pointer.

  <!-- whatsnew
  title: Smoother channel swipes
  icon: hand-swipe-right-fill
  body: Swiping between the channel list, a channel and the member list should be less laggy.
  platforms: mobile
  kind: fix
  -->

- Updated dependencies [44e7e4d]
- Updated dependencies [6257430]
- Updated dependencies [46afe30]
- Updated dependencies [489026a]
- Updated dependencies [1f3ab7f]
- Updated dependencies [ff1ce5f]
- Updated dependencies [1c16781]
- Updated dependencies [3f13c9f]
- Updated dependencies [17bc302]
- Updated dependencies [90d61ff]
- Updated dependencies [75e5b3b]
- Updated dependencies [e9abd8a]
- Updated dependencies [e6787f9]
- Updated dependencies [85017b9]
- Updated dependencies [6381845]
- Updated dependencies [5a1dfea]
- Updated dependencies [bab80fb]
- Updated dependencies [d6d1f9d]
- Updated dependencies [489026a]
  - @colibri-social/client@0.3.0

## 0.2.1

### Patch Changes

- 180802f: Address the Play Console and App Store Connect recommendations: raise the iOS deployment target to 15.0, load notification images through Glide so they are downsampled and cached instead of decoded at full resolution, enable resource shrinking for Android release builds, and drive edge-to-edge from theme attributes so the system bar icons follow the app theme.
- Updated dependencies [f176caa]
- Updated dependencies [180802f]
- Updated dependencies [f176caa]
- Updated dependencies [f176caa]
- Updated dependencies [f176caa]
- Updated dependencies [f176caa]
- Updated dependencies [467f933]
- Updated dependencies [f176caa]
- Updated dependencies [f176caa]
- Updated dependencies [f176caa]
- Updated dependencies [467f933]
- Updated dependencies [f176caa]
- Updated dependencies [f176caa]
  - @colibri-social/client@0.2.1

## 0.2.0

### Minor Changes

- 8424c6d: Set up automated Homebrew cask and Scoop bucket distribution for the desktop app.

### Patch Changes

- abc0d59: Adds better emoji handling and twemoji fallbacks
- ce7d4d5: Add login telemetry
- 4b45d38: Fixes deeplink issues on Windows
- c30cba7: fix: Padding issues on Android devices
- 171968c: Adds native FCM notifications for Android apps
- 84e878d: Adds support for Microsoft Store deployments
- 64fca4e: Fixes a few issues with console error spam
- 857aa9e: Recovers from a dropped local database during sign-in on iOS. iOS shuts down the storage the app keeps its session in whenever the app spends time in the background, which is exactly what happens while the sign-in sheet is open. The app now reopens that storage instead of failing every read for the rest of the session, and a slow read while starting up no longer signs you out.

  <!-- whatsnew
  title: Reliable Sign-In on iOS
  icon: key-fill
  body: Signing in on iPhone and iPad no longer gets stuck when the app is in the background during the sign-in sheet, and a slow start-up no longer signs you out.
  kind: fix
  -->

- d526785: Fixes for iOS and macOS login flows
- 9aaad31: Classifies wrapped network failures correctly and only shows a reference for reports that reached us
- 702c3ae: Fixes iOS app issues related to login and padding
- 5258c62: Fixes issues related to FCM notifications and pings in-app
- 24ce2db: feat: Sentry releases setup
- b1536c7: Signs in inside the app on iOS. The authorization page now opens in a native web authentication sheet, the same one macOS already used, instead of switching over to Safari and waiting for a deep link to come back. If the sheet cannot be presented, the old browser handoff still takes over.
- 4d81de8: Adds an iOS App Store leg to the release workflow and points Google Play uploads at the production track.
- 7696331: Adds support for team and play store tester labels and auto updating on supported platforms
- 979f968: Swaps in the new paper-cut hummingbird as the app icon everywhere: desktop, iOS, Android, Windows, the favicons, the web app manifest, and the sign-in provider list.

  Android 13 and newer now get a monochrome layer, so launchers that tint icons to the wallpaper palette render Colibri properly instead of falling back to the untinted foreground. The adaptive foreground is also rendered separately at each density and inset to the safe zone, which fixes the beak and tail being clipped by round and squircle launcher masks. The status bar notification icon is redrawn from the same artwork.

  The three vector variants of the mark are committed under `packages/assets/brand`, and every raster target is rendered from them by `pnpm brand:render`, so the icon set is reproducible rather than a pile of hand-exported files. `favicon.svg` drops from 300 KB of base64-encoded PNG to a 15 KB vector along the way.

  <!-- whatsnew
  title: A new app icon
  icon: sparkle-fill
  body: Colibri has a new app icon, a paper-cut hummingbird. On Android 13 and newer it also picks up your wallpaper colours if your launcher tints icons.
  kind: feature
  -->

- 2b1173c: Adds a Google Play production release path to CI.

  The client and wrapper packages are now a fixed version group, so they always release under the same version.

- 81e1408: Makes the direct-distribution macOS build reliable.
- 2b3a886: Ships the macOS icon asset catalog as a prebuilt `Assets.car` instead of compiling it during the bundle step.

  `actool` exits non-zero on the GitHub macOS runners when the bundler compiles the Icon Composer source, which broke both macOS legs of the release (the notarized desktop build and the App Store package) even though the identical command succeeds locally on the same Xcode 26.6. Tauri accepts an already compiled `.car` in `bundle.icon` and copies it straight into the app bundle, so `icons/Assets.car` is committed next to `Colibri.icon` and the bundler never runs `actool` again.

  `pnpm --filter @colibri-social/wrapper assets-car` regenerates the catalog, and `pnpm --filter @colibri-social/wrapper icon` now does it as part of the icon pipeline. The hash of the Icon Composer source is recorded in `icons/Assets.car.sha256` and verified in CI, so changing `Colibri.icon` without regenerating the catalog fails the build instead of quietly shipping the previous icon.

- fd0c7c7: Better emoji grid spacing on mobile
- fd0c7c7: Proper font size handling
- fd0c7c7: Improves native back behavior on mobile devices

  <!-- whatsnew
  title: Back Behavior
  icon: rewind-fill
  body: Using your mobile device's "navigate back" action should behave more predictably.
  kind: fix
  -->

- fd0c7c7: Fixes invite modal terminology
- 2c24e97: Improves keyboard pinning on Android

  <!-- whatsnew
  title: Keyboard pinning
  icon: keyboard-fill
  body: The channel should now stay pinned to the bottom after sending a message.
  kind: fix
  -->

- 112389a: Fixes the app icon on the home and splash screen.
- 244c83e: Colibri on macOS, Windows and Linux now draws its own window title bar instead of using the plain system one, so the desktop app has the same branded header as the web app. The bar shows the community and channel you're in, and that same name is now what you see in the taskbar, in Alt-Tab and in Mission Control.
  There's a new "Use system window controls" switch in Settings under Preferences to go back to native controls.

  Also fixes the video viewer on desktop, which used a stand-in fullscreen mode that ignored Escape, and stops a trackpad pinch-zoom from shifting the whole app down.

  <!-- whatsnew
  title: A window title bar of our own
  icon: browser-fill
  body: The desktop app now has the same branded header as the web app, with the channel you're in shown in the title bar and the taskbar.
  kind: feature
  -->

- 692d211: Adds the new Liquid Glass app icon for macOS and iOS, built from an Icon Composer source so it renders with the real adaptive glass effect on macOS 26+ and iOS 26+ (with a flattened fallback on older systems).

  <!-- whatsnew
  title: New app icon on macOS
  icon: sparkle-fill
  body: Colibri has a new Liquid Glass app icon on macOS and iOS.
  kind: feature
  -->

- 7696331: Adds support for custom badges and auto-updating where supported, and fixes an issue where mobile invite modals would overflow
- ec472e1: Adds proper error handling and a timeout to the login screen
- 4bf4d94: Fixes the profile cards on the profile setup screen not filling available space on mobile
- e509882: fix: Safe-area padding no longer disappears after an Android WebView reload
- b3c9635: Moves twemoji to tauri bundled resources
- a5ea422: fix: On-screen keyboard no longer overlaps the message input on Android
- 2cdb3cf: Fixes sourcemap generation and adjusts the publish workflow to upload them to Sentry
- 112389a: Fixes an issue where the app would not handle logins properly
- 9dedb4a: Hides the "support" page in the settings on apps which get distributed to app stores
- Updated dependencies [57f95ee]
- Updated dependencies [9f5b509]
- Updated dependencies [e7d5e80]
- Updated dependencies [abc0d59]
- Updated dependencies [cfabe53]
- Updated dependencies [1a88b5d]
- Updated dependencies [ce7d4d5]
- Updated dependencies [9c7af6d]
- Updated dependencies [c30cba7]
- Updated dependencies [e0a5e5f]
- Updated dependencies [b315479]
- Updated dependencies [7f4ad84]
- Updated dependencies [2ceec79]
- Updated dependencies [536b3a3]
- Updated dependencies [171968c]
- Updated dependencies [0de7ee1]
- Updated dependencies [764a8bc]
- Updated dependencies [1a0b6b5]
- Updated dependencies [5480a4d]
- Updated dependencies [835198b]
- Updated dependencies [342ee16]
- Updated dependencies [66c6c75]
- Updated dependencies [9ae0edd]
- Updated dependencies [17e109e]
- Updated dependencies [5d90118]
- Updated dependencies [9dc8d8f]
- Updated dependencies [64fca4e]
- Updated dependencies [32714ae]
- Updated dependencies [0b6cd46]
- Updated dependencies [a924645]
- Updated dependencies [979f968]
- Updated dependencies [98c23f0]
- Updated dependencies [0eea035]
- Updated dependencies [6cb2c4f]
- Updated dependencies [97bd8f3]
- Updated dependencies [fa5297b]
- Updated dependencies [3b27f31]
- Updated dependencies [857aa9e]
- Updated dependencies [9364086]
- Updated dependencies [36cc84a]
- Updated dependencies [1cde6b4]
- Updated dependencies [85385b3]
- Updated dependencies [a7ca279]
- Updated dependencies [39a219f]
- Updated dependencies [d526785]
- Updated dependencies [795f9c7]
- Updated dependencies [9b84667]
- Updated dependencies [5258c62]
- Updated dependencies [9aaad31]
- Updated dependencies [702c3ae]
- Updated dependencies [f1597ae]
- Updated dependencies [32fd184]
- Updated dependencies [5258c62]
- Updated dependencies [df106e7]
- Updated dependencies [cd33c8c]
- Updated dependencies [9faa84c]
- Updated dependencies [bf105c0]
- Updated dependencies [7058ba3]
- Updated dependencies [b1536c7]
- Updated dependencies [b1536c7]
- Updated dependencies [df806af]
- Updated dependencies [8539830]
- Updated dependencies [fa3a6a8]
- Updated dependencies [0e459f3]
- Updated dependencies [fe04ee1]
- Updated dependencies [7696331]
- Updated dependencies [979f968]
- Updated dependencies [042f2c0]
- Updated dependencies [5cdb331]
- Updated dependencies [7379b04]
- Updated dependencies [e48ba9b]
- Updated dependencies [5160d9f]
- Updated dependencies [ddfd10c]
- Updated dependencies [5383a82]
- Updated dependencies [2607072]
- Updated dependencies [99e3e50]
- Updated dependencies [93374b8]
- Updated dependencies [fd0c7c7]
- Updated dependencies [fd0c7c7]
- Updated dependencies [fd0c7c7]
- Updated dependencies [fd0c7c7]
- Updated dependencies [2c24e97]
- Updated dependencies [244c83e]
- Updated dependencies [0c87079]
- Updated dependencies [7696331]
- Updated dependencies [8ddea05]
- Updated dependencies [75bfff8]
- Updated dependencies [5855f50]
- Updated dependencies [7ae9314]
- Updated dependencies [c57c2ea]
- Updated dependencies [3f1f55d]
- Updated dependencies [7136be7]
- Updated dependencies [ec472e1]
- Updated dependencies [dc43c69]
- Updated dependencies [0ec83ae]
- Updated dependencies [985043a]
- Updated dependencies [297bf92]
- Updated dependencies [7696331]
- Updated dependencies [9fe5418]
- Updated dependencies [0f3daca]
- Updated dependencies [3560f64]
- Updated dependencies [e7b2afe]
- Updated dependencies [9becfc4]
- Updated dependencies [733fa34]
- Updated dependencies [b3c9635]
- Updated dependencies [c57c2ea]
- Updated dependencies [99e3e50]
- Updated dependencies [618b27f]
- Updated dependencies [5412688]
- Updated dependencies [733fa34]
- Updated dependencies [2cdb3cf]
- Updated dependencies [4536e73]
- Updated dependencies [5019928]
- Updated dependencies [7cd245e]
- Updated dependencies [27b383b]
- Updated dependencies [fd0c7c7]
- Updated dependencies [3c54a9a]
- Updated dependencies [cb3eaa4]
- Updated dependencies [99e3e50]
- Updated dependencies [5262109]
- Updated dependencies [dff7523]
- Updated dependencies [ec91e45]
- Updated dependencies [9dedb4a]
  - @colibri-social/client@0.2.0
  - @colibri-social/assets@0.0.2

## 0.1.0-rc.15

### Patch Changes

- 9aaad31: Classifies wrapped network failures correctly and only shows a reference for reports that reached us
- b1536c7: Signs in inside the app on iOS. The authorization page now opens in a native web authentication sheet, the same one macOS already used, instead of switching over to Safari and waiting for a deep link to come back. If the sheet cannot be presented, the old browser handoff still takes over.
- 2b3a886: Ships the macOS icon asset catalog as a prebuilt `Assets.car` instead of compiling it during the bundle step.

  `actool` exits non-zero on the GitHub macOS runners when the bundler compiles the Icon Composer source, which broke both macOS legs of the release (the notarized desktop build and the App Store package) even though the identical command succeeds locally on the same Xcode 26.6. Tauri accepts an already compiled `.car` in `bundle.icon` and copies it straight into the app bundle, so `icons/Assets.car` is committed next to `Colibri.icon` and the bundler never runs `actool` again.

  `pnpm --filter @colibri-social/wrapper assets-car` regenerates the catalog, and `pnpm --filter @colibri-social/wrapper icon` now does it as part of the icon pipeline. The hash of the Icon Composer source is recorded in `icons/Assets.car.sha256` and verified in CI, so changing `Colibri.icon` without regenerating the catalog fails the build instead of quietly shipping the previous icon.

- Updated dependencies [66c6c75]
- Updated dependencies [9dc8d8f]
- Updated dependencies [9aaad31]
- Updated dependencies [b1536c7]
- Updated dependencies [b1536c7]
- Updated dependencies [df806af]
- Updated dependencies [fe04ee1]
- Updated dependencies [ddfd10c]
- Updated dependencies [5383a82]
- Updated dependencies [9fe5418]
- Updated dependencies [0f3daca]
  - @colibri-social/client@0.1.0-rc.15

## 0.1.0-rc.14

### Patch Changes

- 979f968: Swaps in the new paper-cut hummingbird as the app icon everywhere: desktop, iOS, Android, Windows, the favicons, the web app manifest, and the sign-in provider list.

  Android 13 and newer now get a monochrome layer, so launchers that tint icons to the wallpaper palette render Colibri properly instead of falling back to the untinted foreground. The adaptive foreground is also rendered separately at each density and inset to the safe zone, which fixes the beak and tail being clipped by round and squircle launcher masks. The status bar notification icon is redrawn from the same artwork.

  The three vector variants of the mark are committed under `packages/assets/brand`, and every raster target is rendered from them by `pnpm brand:render`, so the icon set is reproducible rather than a pile of hand-exported files. `favicon.svg` drops from 300 KB of base64-encoded PNG to a 15 KB vector along the way.

  <!-- whatsnew
  title: A new app icon
  icon: sparkle-fill
  body: Colibri has a new app icon, a paper-cut hummingbird. On Android 13 and newer it also picks up your wallpaper colours if your launcher tints icons.
  kind: feature
  -->

- 2b1173c: Adds a Google Play production release path to CI.

  The client and wrapper packages are now a fixed version group, so they always release under the same version.

- 81e1408: Makes the direct-distribution macOS build reliable.
- 244c83e: Colibri on macOS, Windows and Linux now draws its own window title bar instead of using the plain system one, so the desktop app has the same branded header as the web app. The bar shows the community and channel you're in, and that same name is now what you see in the taskbar, in Alt-Tab and in Mission Control.
  There's a new "Use system window controls" switch in Settings under Preferences to go back to native controls.

  Also fixes the video viewer on desktop, which used a stand-in fullscreen mode that ignored Escape, and stops a trackpad pinch-zoom from shifting the whole app down.

  <!-- whatsnew
  title: A window title bar of our own
  icon: browser-fill
  body: The desktop app now has the same branded header as the web app, with the channel you're in shown in the title bar and the taskbar.
  kind: feature
  -->

- 692d211: Adds the new Liquid Glass app icon for macOS and iOS, built from an Icon Composer source so it renders with the real adaptive glass effect on macOS 26+ and iOS 26+ (with a flattened fallback on older systems).

  <!-- whatsnew
  title: New app icon on macOS
  icon: sparkle-fill
  body: Colibri has a new Liquid Glass app icon on macOS and iOS.
  kind: feature
  -->

- Updated dependencies [e0a5e5f]
- Updated dependencies [979f968]
- Updated dependencies [98c23f0]
- Updated dependencies [97bd8f3]
- Updated dependencies [3b27f31]
- Updated dependencies [36cc84a]
- Updated dependencies [39a219f]
- Updated dependencies [8539830]
- Updated dependencies [fa3a6a8]
- Updated dependencies [0e459f3]
- Updated dependencies [979f968]
- Updated dependencies [7379b04]
- Updated dependencies [99e3e50]
- Updated dependencies [93374b8]
- Updated dependencies [244c83e]
- Updated dependencies [7136be7]
- Updated dependencies [99e3e50]
- Updated dependencies [618b27f]
- Updated dependencies [99e3e50]
  - @colibri-social/client@0.1.0-rc.14
  - @colibri-social/assets@0.0.2-rc.3

## 0.1.0-rc.13

### Patch Changes

- 64fca4e: Fixes a few issues with console error spam
- Updated dependencies [64fca4e]
- Updated dependencies [7058ba3]
  - @colibri-social/client@0.1.0-rc.11

## 0.1.0-rc.12

### Patch Changes

- ce7d4d5: Add login telemetry
- fd0c7c7: Better emoji grid spacing on mobile
- fd0c7c7: Proper font size handling
- fd0c7c7: Improves native back behavior on mobile devices

  <!-- whatsnew
  title: Back Behavior
  icon: rewind-fill
  body: Using your mobile device's "navigate back" action should behave more predictably.
  kind: fix
  -->

- fd0c7c7: Fixes invite modal terminology
- 2c24e97: Improves keyboard pinning on Android

  <!-- whatsnew
  title: Keyboard pinning
  icon: keyboard-fill
  body: The channel should now stay pinned to the bottom after sending a message.
  kind: fix
  -->

- 9dedb4a: Hides the "support" page in the settings on apps which get distributed to app stores
- Updated dependencies [57f95ee]
- Updated dependencies [1a88b5d]
- Updated dependencies [ce7d4d5]
- Updated dependencies [536b3a3]
- Updated dependencies [0de7ee1]
- Updated dependencies [5d90118]
- Updated dependencies [0b6cd46]
- Updated dependencies [fd0c7c7]
- Updated dependencies [fd0c7c7]
- Updated dependencies [fd0c7c7]
- Updated dependencies [fd0c7c7]
- Updated dependencies [2c24e97]
- Updated dependencies [c57c2ea]
- Updated dependencies [985043a]
- Updated dependencies [733fa34]
- Updated dependencies [c57c2ea]
- Updated dependencies [733fa34]
- Updated dependencies [fd0c7c7]
- Updated dependencies [9dedb4a]
  - @colibri-social/client@0.1.0-rc.10
  - @colibri-social/assets@0.0.2-rc.2

## 0.1.0-rc.11

### Patch Changes

- 5258c62: Fixes issues related to FCM notifications and pings in-app
- Updated dependencies [e7d5e80]
- Updated dependencies [1a0b6b5]
- Updated dependencies [5258c62]
- Updated dependencies [5258c62]
  - @colibri-social/client@0.1.0-rc.9

## 0.1.0-rc.10

### Patch Changes

- 84e878d: Adds support for Microsoft Store deployments
- d526785: Fixes for iOS and macOS login flows
- b3c9635: Moves twemoji to tauri bundled resources
- Updated dependencies [764a8bc]
- Updated dependencies [342ee16]
- Updated dependencies [6cb2c4f]
- Updated dependencies [fa5297b]
- Updated dependencies [1cde6b4]
- Updated dependencies [85385b3]
- Updated dependencies [d526785]
- Updated dependencies [f1597ae]
- Updated dependencies [32fd184]
- Updated dependencies [cd33c8c]
- Updated dependencies [9faa84c]
- Updated dependencies [0c87079]
- Updated dependencies [dc43c69]
- Updated dependencies [9becfc4]
- Updated dependencies [b3c9635]
- Updated dependencies [5019928]
- Updated dependencies [cb3eaa4]
  - @colibri-social/client@0.1.0-rc.8
  - @colibri-social/assets@0.0.2-rc.1

## 0.1.0-rc.9

### Patch Changes

- abc0d59: Adds better emoji handling and twemoji fallbacks
- 171968c: Adds native FCM notifications for Android apps
- 702c3ae: Fixes iOS app issues related to login and padding
- Updated dependencies [abc0d59]
- Updated dependencies [cfabe53]
- Updated dependencies [171968c]
- Updated dependencies [835198b]
- Updated dependencies [a924645]
- Updated dependencies [0eea035]
- Updated dependencies [702c3ae]
- Updated dependencies [297bf92]
- Updated dependencies [4536e73]
- Updated dependencies [7cd245e]
  - @colibri-social/assets@0.0.2-rc.0
  - @colibri-social/client@0.1.0-rc.7

## 0.1.0-rc.8

### Patch Changes

- 4b45d38: Fixes deeplink issues on Windows
- 7696331: Adds support for team and play store tester labels and auto updating on supported platforms
- 7696331: Adds support for custom badges and auto-updating where supported, and fixes an issue where mobile invite modals would overflow
- ec472e1: Adds proper error handling and a timeout to the login screen
- Updated dependencies [9f5b509]
- Updated dependencies [9c7af6d]
- Updated dependencies [7f4ad84]
- Updated dependencies [7696331]
- Updated dependencies [042f2c0]
- Updated dependencies [5160d9f]
- Updated dependencies [7696331]
- Updated dependencies [ec472e1]
- Updated dependencies [7696331]
- Updated dependencies [e7b2afe]
  - @colibri-social/client@0.1.0-rc.6

## 0.1.0-rc.7

### Patch Changes

- Updated dependencies [df106e7]
- Updated dependencies [8ddea05]
- Updated dependencies [75bfff8]
- Updated dependencies [5855f50]
- Updated dependencies [7ae9314]
- Updated dependencies [3f1f55d]
- Updated dependencies [0ec83ae]
  - @colibri-social/client@0.0.1-rc.5

## 0.1.0-rc.6

### Patch Changes

- 2cdb3cf: Fixes sourcemap generation and adjusts the publish workflow to upload them to Sentry
- Updated dependencies [5480a4d]
- Updated dependencies [a7ca279]
- Updated dependencies [2cdb3cf]
  - @colibri-social/client@0.0.1-rc.4

## 0.1.0-rc.5

### Patch Changes

- e509882: fix: Safe-area padding no longer disappears after an Android WebView reload
- Updated dependencies [e48ba9b]
  - @colibri-social/client@0.0.1-rc.3

## 0.1.0-rc.4

### Patch Changes

- Updated dependencies [17e109e]
- Updated dependencies [5cdb331]
- Updated dependencies [3560f64]
  - @colibri-social/client@0.0.1-rc.2

## 0.1.0-rc.3

### Patch Changes

- a5ea422: fix: On-screen keyboard no longer overlaps the message input on Android
- Updated dependencies [b315479]
- Updated dependencies [bf105c0]
  - @colibri-social/client@0.0.1-rc.1

## 0.1.0-rc.2

### Patch Changes

- c30cba7: fix: Padding issues on Android devices
- 24ce2db: feat: Sentry releases setup
- 4bf4d94: Fixes the profile cards on the profile setup screen not filling available space on mobile
- Updated dependencies [c30cba7]
- Updated dependencies [2ceec79]
  - @colibri-social/client@0.0.1-rc.0

## 0.1.0-rc.1

### Patch Changes

- 112389a: Fixes the app icon on the home and splash screen.
- 112389a: Fixes an issue where the app would not handle logins properly

## 0.1.0-rc.0

### Minor Changes

- 8424c6d: Set up automated Homebrew cask and Scoop bucket distribution for the desktop app.
