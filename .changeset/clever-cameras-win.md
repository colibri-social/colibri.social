---
"@colibri-social/app": patch
---

Marking a channel read no longer raises an unhandled error when its newest message can't be loaded. The channel stays unread until the next successful load.
