---
"@colibri-social/sdk": patch
"@colibri-social/app": patch
---

Turns the SDK's transport, node directory and live connection into the `Transport`, `NodeDirectory` and `LiveConnection` classes. A transport finds and measures the AppView's nodes on its own, and a live connection watches every Space the account belongs to and reports messages, reactions and member changes as named events.
