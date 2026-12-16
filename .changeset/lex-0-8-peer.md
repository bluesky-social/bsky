---
'@bsky/sdk': major
'@bsky/jetstream': major
---

**Breaking peer change:** require `@atproto/lex` `^0.8.0` (was `^0.3.0`), and move `@bsky/sdk` to `@atproto/syntax` `^0.8.0`. Upgrade `@atproto/lex` alongside this release; lex 0.3 consumers stay on the previous major.

Lex 0.8 widens `AtUriString` to include permissioned space URIs (`at:space/...`). The SDK's record delete and unblock actions now throw a `TypeError` for a space URI instead of sending the space DID to the PDS as the repo, and moderation attributes lists and external-view records in a space to their author rather than the space.

Migrate the SDK lexicon manifest to version 2, listing every vendored schema as a root so newer installers keep them, and run code generation with `--pretty`. The generated lexicon code is unchanged.
