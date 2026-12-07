---
"@colibri-social/ui": patch
"@colibri-social/app": patch
---

Reduce lag with many animated custom emoji on screen. Animated emoji now redraw only when their next frame is due, decode at a smaller size, and pause while their pane is covered.
