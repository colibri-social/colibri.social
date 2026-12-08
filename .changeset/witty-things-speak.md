---
"@colibri-social/sdk": patch
---

Bots can read a channel's name and the permissions they hold in it. Before the first event from a channel, the client fetches the channel once, and live events keep the name and permissions current.

Bots can moderate messages directly. They can hide a message with a reason, remove its link previews, and ban the author from the same message. New events report bans, kicks, unbans, hidden messages, and channels that were created, changed, or deleted.
