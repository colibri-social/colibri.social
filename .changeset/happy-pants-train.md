---
"@colibri-social/app": patch
"@colibri-social/ui": patch
"@colibri-social/lib": patch
"@colibri-social/wrapper": patch
---

Opening a Space loads every channel's threads with one request. Confirm dialogs opened from inside another dialog keep keyboard focus. Swiping a drawer closed on Android no longer throws an error. The live connection asks you to grant missing access when your sign-in lacks it, and it waits out a stalled browser storage. On Mac, a file picker that can't open no longer closes Colibri. On Linux, Colibri prints why it can't start, and it no longer crashes, when its files are missing.
