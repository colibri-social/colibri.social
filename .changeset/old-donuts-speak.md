---
"@colibri-social/app": patch
---

Fixes images failing to send with "BlobNotFound" while your data is moving to your own server. Attachments now upload to wherever the channel's data lives, and a send whose files went missing uploads them again once before it gives up.
