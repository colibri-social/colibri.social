---
"@colibri-social/app": patch
---

Moving to another server node during a restart no longer keeps the old connection open when there is nothing to subscribe to or the new node doesn't confirm in time, and a node that closes the connection for a restart is skipped on reconnect.
