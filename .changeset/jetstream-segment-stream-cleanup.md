---
'@bsky/jetstream': patch
---

Close segment stream readers on completion or early exit and retry transient 5xx/429 responses during Range resume.
