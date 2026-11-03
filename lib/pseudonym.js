// Pseudonymous authorship, so reputation has something to stick to.
//
// @testigo/authorship gives burner posts: a new nullifier every slot, so two
// posts by the same member can't be linked. That is the safest mode, but it
// means no track record. A pseudonym is the other end of the dial: the member
// proves membership with a scope that never changes, so Semaphore returns the
// same nullifier every time. That nullifier is the pseudonym. Readers can see
// that "pseudonym 1f3a..." has been right ten times, but not which member it is.
//
// The scope includes the group, so one member gets exactly one pseudonym per
// blog. Editors can't hand out extra pseudonyms without adding fake members,
// which everyone can see in the member list.

import { generateProof } from '@semaphore-protocol/core'
import { TREE_DEPTH, artifactPaths } from '@testigo/authorship'
import { existsSync } from 'node:fs'
import crypto from 'hypercore-crypto'
import b4a from 'b4a'
import { pseudonymScope, contentMessage } from './verify.js'

export { pseudonymScope, contentMessage }

// The Hypercore key pair a pseudonym writes with. Derived from the member's
// secret, so the same pseudonym gets the same writer core on a new device,
// and the writer key says nothing about the commitment.
export function pseudonymKeyPair(member, groupId) {
  const seed = crypto.hash(b4a.from(`citizen-blog/writer/${groupId}/${member.export()}`))
  return crypto.keyPair(seed)
}

export async function provePseudonym({ member, group, groupId, writerKey, contentHash, artifacts = artifactPaths() }) {
  // Same rule as Testigo: never let Semaphore fetch artifacts from the uploader's IP.
  if (!artifacts || !existsSync(artifacts.wasm) || !existsSync(artifacts.zkey)) {
    throw new Error('Semaphore artifacts missing. Run `npm run fetch-artifacts` on a safe network first.')
  }

  const proof = await generateProof(
    member,
    group,
    contentMessage(writerKey, contentHash),
    pseudonymScope(groupId),
    TREE_DEPTH,
    artifacts
  )

  return { mode: 'pseudonym', groupId, proof }
}
