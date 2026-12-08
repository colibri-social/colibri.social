---
"@colibri-social/wrapper": patch
---

On Linux, the desktop app keeps your sign-in and other app data in `~/.local/share/social.colibri.app` (or your `XDG_DATA_HOME`). Clearing `~/.cache` no longer signs you out. Existing data moves there on the next launch.
