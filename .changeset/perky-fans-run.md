---
"@colibri-social/app": patch
"@colibri-social/wrapper": patch
---

Use the GPU video encoder on Linux when the driver offers one through VA-API, which lowers CPU use during screen shares. Screen shares also use a GPU encoder that only works without layered video, and drop frames before resolution when bandwidth runs short, at every frame rate. Set `COLIBRI_NO_VAAPI=1` to encode in software on Linux.
