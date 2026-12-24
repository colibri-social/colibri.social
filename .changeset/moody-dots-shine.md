---
"@colibri-social/sdk": patch
---

The outbox retries writes after a rejected session, and retried sends get a new record key unless an earlier try may have landed
