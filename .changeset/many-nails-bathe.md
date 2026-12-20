---
"@colibri-social/app": patch
"@colibri-social/ui": patch
"@colibri-social/wrapper": patch
---

Fixed messages showing more than one action toolbar at once on desktop, mostly after reacting or while scrolling. Only the message under the pointer, or the one whose menu is open, shows its toolbar now, and the toolbar follows the pointer as the list scrolls.

<!-- whatsnew
title: Last toolbar standing
icon: cursor
body: Reacting or scrolling no longer leaves extra message toolbars behind!
platforms: macos
kind: fix
-->
