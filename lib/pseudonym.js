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

import { generateProof, verifyProof } from '@semaphore-protocol/core'
import { TREE_DEPTH, artifactPaths } from '@testigo/authorship'
import { existsSync } from 'node:fs'
import crypto from 'hypercore-crypto'
import b4a from 'b4a'

export function pseudonymScope(groupId) {
  return toField(`citizen-blog/pseudonym/${groupId}`)
}

// Binds the proof to the writer core and the content, like Testigo's postMessage.
export function contentMessage(writerKey, contentHash) {
  return toField(b4a.concat([writerKey, contentHash]))
}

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

export async function verifyPseudonym(auth, { groupId, writerKey, contentHash, roots }) {
  const { proof } = auth || {}
  if (!proof) return reject('missing proof')

  if (auth.groupId !== groupId) return reject('proof is for another group')
  if (proof.merkleTreeDepth !== TREE_DEPTH) return reject('wrong tree depth')
  if (!new Set(roots.map(String)).has(String(proof.merkleTreeRoot))) return reject('unknown or retired group root')
  if (BigInt(proof.message) !== contentMessage(writerKey, contentHash)) return reject('proof is for another post')
  if (BigInt(proof.scope) !== pseudonymScope(groupId)) return reject('proof is for another scope')
  if (!(await verifyProof(proof))) return reject('invalid proof')

  return { ok: true, reason: null, pseudonym: shortId(proof.nullifier) }
}

// The nullifier is a ~77 digit decimal. A hash of it is easier to show and key on.
export function shortId(nullifier) {
  return b4a.toString(crypto.hash(b4a.from(String(nullifier))), 'hex').slice(0, 32)
}

function toField(data) {
  return BigInt('0x' + b4a.toString(crypto.hash(b4a.from(data)), 'hex'))
}

function reject(reason) {
  return { ok: false, reason, pseudonym: null }
}
