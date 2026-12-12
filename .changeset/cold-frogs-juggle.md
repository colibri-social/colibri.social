---
"@colibri-social/app": patch
"@colibri-social/lib": patch
"@colibri-social/ui": patch
---

Creating a private channel or category keeps you in its audience, so you no longer land on an error screen when your own role isn't picked. Saving channel or category permissions that would hide it from you stops with a message explaining how to keep access.

Roles you can't change for a member show greyed out, as they do for roles above yours. That covers members at or above your highest role. On a role's members page, those members can't be added or removed. Failed role changes explain why.

Permission previews match the AppView's override order: the default role's override first, then the other roles' overrides together, where any role's Allow beats any role's Deny, then the member override.
