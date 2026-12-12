---
"@colibri-social/app": patch
"@colibri-social/ui": patch
"@colibri-social/wrapper": patch
---

Fixed memory usage that kept growing while you switched between Spaces and channels. Channels you left stayed in memory along with their images. The app now levels off at about half of what it used before.

<!-- whatsnew
title: Do you remember?
icon: cpu-bolt
body: Switching between Spaces and channels no longer makes Colibri use more and more memory. It now needs about half of what it used before!
platforms: all
kind: fix
-->
