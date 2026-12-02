---
"@colibri-social/app": patch
---

Marking many pings as read sends at most four requests at a time and one per message. Pings from a channel or thread that no longer exists drop out of the inbox instead of turning unread again, and when one request fails, only the pings it covered turn unread.
