---
'@bsky/sdk': patch
---

Speed up `matchMuteWords` (and so `moderatePost`) by preparing each muted word once per `mutedWords` array instead of once per post, and reading the clock at most once per call for expiring words. Matches are unchanged, except that all expiry checks within one call now use the same timestamp.
