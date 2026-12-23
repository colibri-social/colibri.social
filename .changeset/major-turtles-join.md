---
"@colibri-social/app": patch
---

When Colibri wakes up on a slow or unreliable connection, it keeps holding requests until your PDS answers, and tries one more every three seconds. Rejected requests no longer pile up in a burst that can trip Fail2ban on a self-hosted PDS.
