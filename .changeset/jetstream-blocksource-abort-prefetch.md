---
'@bsky/jetstream': patch
---

Abort in-flight prefetches when `blockSource` tears down so retrying tails do not hang early exits or head failures, and clamp non-positive high-water mark values.
