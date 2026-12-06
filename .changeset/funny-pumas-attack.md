---
"@colibri-social/app": patch
"@colibri-social/ui": patch
"@colibri-social/lib": patch
---

Owners of a Space hosted on their own account can add their server's rate limit bypass key under **Manage Space** > **Hosting**. Colibri checks the key with the server before it saves it, then bridges and history imports for the Space skip the server's rate limits. The Hosting page shows when the server stops accepting the key, and the key can be replaced or removed there.
