---
"@colibri-social/app": patch
"@colibri-social/lib": patch
"@colibri-social/sdk": patch
---

Orders messages by the placement the AppView assigns, so a reply from a device with a slow clock sorts below its parent and moved messages appear at the bottom of the destination. Read positions and unread markers follow the same order. The SDK exports `placementOf` and `byPlacement`, gives `Message` a `placement`, and orders catch-up and `MessageIndex.latest()` by placement.
