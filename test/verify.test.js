import test from 'brittle'
import crypto from 'hypercore-crypto'
import { generateProof, verifyProof as semaphoreVerify } from '@semaphore-protocol/core'
import { TREE_DEPTH as TESTIGO_DEPTH, dailyScope, postMessage, createMember, createGroup, artifactPaths, close } from '@testigo/authorship'
import { verifyProof } from '../lib/groth16.js'
import { TREE_DEPTH, burnerScope, contentMessage, rootOf } from '../lib/verify.js'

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

test('teardown', async () => {
  await close()
})
