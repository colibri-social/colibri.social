---
"@colibri-social/app": patch
"@colibri-social/ui": patch
---

Fixed memory usage that kept growing while you switched between Spaces and channels. Channels you left stayed in memory along with their images. The app now levels off at about half of what it used before.
