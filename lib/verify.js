// Every proof check a peer makes, with no snarkjs and no WebAssembly, so the
// same code runs in Node, on desktop Bare and on an iPad.
//
// The scopes and messages must match the ones provers use exactly:
// lib/writer.js builds both from the helpers below, and the burner ones match
// @testigo/authorship's dailyScope and postMessage. test/verify.test.js checks they agree.

import { Group } from '@semaphore-protocol/group'
// CommonJS, and Bare can't see its named exports, so take the default.
import poseidonLite from 'poseidon-lite'
import { keccak_256 as keccak } from '@noble/hashes/sha3'
import crypto from 'hypercore-crypto'
import b4a from 'b4a'
import { verifyProof } from './groth16.js'

const { poseidon2 } = poseidonLite

// Same as @testigo/authorship's TREE_DEPTH.
export const TREE_DEPTH = 16

export function pseudonymScope(groupId) {
  return toField(`citizen-blog/pseudonym/${groupId}`)
}

// Binds a proof to the writer core and the content, so it can't be lifted onto another post.
export function contentMessage(writerKey, contentHash) {
  return toField(b4a.concat([writerKey, contentHash]))
}

export function burnerScope(groupId, date, slot) {
  return toField(`testigo/post/${groupId}/${date}/${slot}`)
}

export function rootOf(commitments) {
  return new Group(commitments.map(BigInt)).root.toString()
}

export async function verifyPseudonym(auth, { groupId, writerKey, contentHash, roots }) {
  const { proof } = auth || {}
  if (!proof) return reject('missing proof')

  if (auth.groupId !== groupId) return reject('proof is for another group')
  const shape = checkShape(proof, roots, contentMessage(writerKey, contentHash), pseudonymScope(groupId))
  if (shape) return reject(shape)
  if (!(await verifyProof(proof))) return reject('invalid proof')

  return { ok: true, reason: null, pseudonym: shortId(proof.nullifier) }
}

// Burner posts carry Testigo's authorship object: { groupId, date, slot, proof }.
export async function verifyBurner(auth, { groupId, writerKey, contentHash, roots, limit }) {
  const { date, slot, proof } = auth || {}
  if (!proof) return reject('missing proof')

  if (auth.groupId !== groupId) return reject('proof is for another group')
  if (!Number.isInteger(slot) || slot < 0 || slot >= limit) return reject('slot over the daily limit')
  const shape = checkShape(proof, roots, contentMessage(writerKey, contentHash), burnerScope(groupId, date, slot))
  if (shape) return reject(shape)
  if (!(await verifyProof(proof))) return reject('invalid proof')

  return { ok: true, reason: null, nullifier: String(proof.nullifier) }
}

// A member's pseudonym on a blog, worked out from their secret without making
// a proof. It is the nullifier their pseudonym proofs carry: Poseidon of the
// hashed scope and the secret scalar, as in Semaphore's circuit.
export function pseudonymOf(member, groupId) {
  return shortId(poseidon2([semaphoreHash(pseudonymScope(groupId)), member.secretScalar]))
}

// Semaphore's hash() for scopes and messages: keccak256 of the 32 byte value, shifted into the field.
export function semaphoreHash(value) {
  const bytes = b4a.from(BigInt(value).toString(16).padStart(64, '0'), 'hex')
  return BigInt('0x' + b4a.toString(keccak(bytes), 'hex')) >> 8n
}

// The nullifier is a ~77 digit decimal. A hash of it is easier to show and key on.
export function shortId(nullifier) {
  return b4a.toString(crypto.hash(b4a.from(String(nullifier))), 'hex').slice(0, 32)
}

function checkShape(proof, roots, message, scope) {
  if (proof.merkleTreeDepth !== TREE_DEPTH) return 'wrong tree depth'
  if (!roots.map(String).includes(String(proof.merkleTreeRoot))) return 'unknown or retired group root'
  if (BigInt(proof.message) !== message) return 'proof is for another post'
  if (BigInt(proof.scope) !== scope) return 'proof is for another scope'
  return null
}

function toField(data) {
  return BigInt('0x' + b4a.toString(crypto.hash(b4a.from(data)), 'hex'))
}

function reject(reason) {
  return { ok: false, reason, pseudonym: null }
}
