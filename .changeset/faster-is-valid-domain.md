---
'@bsky/sdk': minor
---

Export `isValidDomain` from `@bsky/sdk/richtext`, and speed up facet detection by looking up the TLD in a `Set` instead of searching the text for every known TLD.
