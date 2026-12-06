---
"@colibri-social/app": patch
"@colibri-social/ui": patch
---

Fixes reordering roles as a member with Manage roles. Only roles below your own move, and they keep the positions they already had between them.

Adds the Administrator role permission. Members with it can do everything the Space owner can except delete the Space, and channel permissions never hide a channel from them or stop them posting.

Adds an "Attach files" permission. Where it's turned off, the composer hides the upload and GIF buttons, ignores pasted and dropped files, and forwarding a message with files skips that channel. GIF and media links from members without it show as plain links.
