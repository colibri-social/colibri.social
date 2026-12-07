---
"@colibri-social/app": patch
"@colibri-social/ui": patch
---

Bridge history imports no longer mark channels unread, and an open channel holds its place while an import adds earlier messages above what you're reading. Imported messages also stay in order after your own messages. When a bridge can't see a room or read its earlier messages, the failed import says so and tells you which permission to give. The room picker greys out rooms the bridge can't see and notes rooms it can't import from.
