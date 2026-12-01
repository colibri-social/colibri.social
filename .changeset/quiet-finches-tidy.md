---
"@colibri-social/app": patch
"@colibri-social/ui": patch
---

Fixes four issues in Spaces and emoji packs:

- A new Space banner or picture stays on screen until the saved image has loaded, and the old one no longer flashes. The same fix applies to profile banners and avatars.
- Any legacy community can be removed from the sidebar, through its right-click or long-press menu or from its screen. This includes communities you choose not to move to Spaces and communities owned by other people.
- Opening several emoji pack links in a row opens each pack. On desktop, a new pack link replaces the open pack, and packs created after Colibri loaded open without a reload.
- The member count of a Space updates when someone joins or leaves.
