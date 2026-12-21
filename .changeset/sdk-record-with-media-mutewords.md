---
'@bsky/sdk': patch
---

Evaluate mute words on `app.bsky.embed.recordWithMedia` outer media even when the quoted record is unavailable, and match `exclude-following` against the outer post's author rather than the quoted post's author.
