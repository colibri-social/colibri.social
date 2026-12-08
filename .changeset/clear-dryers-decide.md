---
"@colibri-social/app": patch
---

After a minute without traffic, Colibri sends one request to your PDS first and holds the rest until it answers. Waking the app no longer sends a burst of rejected requests to self-hosted PDSes, which could trip rate limiters such as Fail2ban.
