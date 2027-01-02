import { AtUri } from '@atproto/syntax'

/**
 * Parses the URI of a record in an account's repo. Record actions write
 * through `com.atproto.repo.*`, which cannot address records in a
 * permissioned space (`at:space/...` URIs), so those are rejected rather
 * than sent to the PDS with the space DID as the repo.
 */
export function parseRepoRecordUri(uri: string): AtUri {
  const urip = new AtUri(uri)
  if (urip.isSpace) {
    throw new TypeError(`Expected a repo record URI, got a space URI: ${uri}`)
  }
  return urip
}
