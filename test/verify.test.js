import test from 'brittle'
import crypto from 'hypercore-crypto'
import { generateProof, verifyProof as semaphoreVerify } from '@semaphore-protocol/core'
import { TREE_DEPTH as TESTIGO_DEPTH, dailyScope, postMessage, createMember, createGroup, artifactPaths, close } from '@testigo/authorship'
import { verifyProof } from '../lib/groth16.js'
import { groth16 } from 'snarkjs'
import { semaphoreInputs, semaphoreProof } from '../lib/semaphore-inputs.js'
import { TREE_DEPTH, burnerScope, contentMessage, pseudonymOf, pseudonymScope, rootOf, shortId } from '../lib/verify.js'

test('scopes and messages match the ones Testigo proves with', (t) => {
  const key = crypto.randomBytes(32)
  const hash = crypto.randomBytes(32)
  t.is(TREE_DEPTH, TESTIGO_DEPTH)
  t.is(burnerScope('g', '2026-11-03', 2), dailyScope('g', '2026-11-03', 2))
  t.is(contentMessage(key, hash), postMessage(key, hash))
  const members = [createMember(), createMember()].map((m) => m.commitment)
  t.is(rootOf(members), createGroup(members).root.toString())
})

test('the pure JavaScript verifier agrees with Semaphore', async (t) => {
  const member = createMember()
  const group = createGroup([member.commitment, createMember().commitment])
  const proof = await generateProof(member, group, 42n, 7n, TREE_DEPTH, artifactPaths())

  t.ok(await semaphoreVerify(proof))
  t.ok(await verifyProof(proof), 'valid proof accepted')

  const tampered = [
    { ...proof, nullifier: String(BigInt(proof.nullifier) + 1n) },
    { ...proof, message: '43' },
    { ...proof, merkleTreeRoot: String(BigInt(proof.merkleTreeRoot) + 1n) },
    { ...proof, points: proof.points.slice(0, 7) },
    { ...proof, points: [...proof.points.slice(0, 7), '1'] }
  ]
  for (const bad of tampered) t.absent(await verifyProof(bad))
})

test('a pseudonym can be worked out before the first proof', async (t) => {
  const member = createMember()
  const groupId = 'cd'.repeat(32)
  const proof = await generateProof(member, createGroup([member.commitment]), 1n, pseudonymScope(groupId), TREE_DEPTH, artifactPaths())
  t.is(pseudonymOf(member, groupId), shortId(proof.nullifier))
})

test('native prover inputs give the proof Semaphore gives', async (t) => {
  const member = createMember()
  const commitments = [createMember(), member, createMember()].map((m) => m.commitment.toString())
  const message = 42n
  const scope = pseudonymScope('ef'.repeat(32))
  const group = createGroup(commitments)
  const merkleProof = group.generateMerkleProof(group.indexOf(member.commitment))
  const { inputs, root } = semaphoreInputs({ member, merkleProof, message, scope })
  const { proof, publicSignals } = await groth16.fullProve(JSON.parse(inputs), artifactPaths().wasm, artifactPaths().zkey)
  const packed = semaphoreProof({ proof, publicSignals, root, message, scope })
  t.ok(await verifyProof(packed), 'accepted by the peer verifier')
  t.is(shortId(packed.nullifier), pseudonymOf(member, 'ef'.repeat(32)))
})

test('teardown', async () => {
  await close()
})
