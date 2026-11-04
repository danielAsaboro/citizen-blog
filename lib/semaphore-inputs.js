// The Semaphore circuit's inputs, and the proof object built from a raw
// Groth16 result, so a native prover (witnesscalc + rapidsnark on iOS) gives
// exactly what @semaphore-protocol/proof's generateProof() gives. No snarkjs,
// no WebAssembly: this runs in the Bare worklet.
//
// Mirrors @semaphore-protocol/proof 4.14 generateProof(): siblings padded with
// 0 to the tree depth, scope and message passed through Semaphore's hash().

import { Group } from '@semaphore-protocol/group'
import { packGroth16Proof } from '@zk-kit/utils/proof-packing'
import { semaphoreHash, TREE_DEPTH } from './verify.js'

export function semaphoreInputs({ member, commitments, message, scope }) {
  const group = new Group(commitments.map(BigInt))
  const merkleProof = group.generateMerkleProof(group.indexOf(member.commitment))
  const siblings = merkleProof.siblings.slice()
  while (siblings.length < TREE_DEPTH) siblings.push(0n)

  const inputs = {
    secret: member.secretScalar,
    merkleProofLength: merkleProof.siblings.length,
    merkleProofIndex: merkleProof.index,
    merkleProofSiblings: siblings,
    scope: semaphoreHash(scope),
    message: semaphoreHash(message)
  }
  return { inputs: JSON.stringify(inputs, (k, v) => (typeof v === 'bigint' ? v.toString() : v)), root: merkleProof.root.toString() }
}

// `proof` and `publicSignals` as snarkjs and rapidsnark return them.
export function semaphoreProof({ proof, publicSignals, root, message, scope }) {
  return {
    merkleTreeDepth: TREE_DEPTH,
    merkleTreeRoot: root,
    nullifier: String(publicSignals[1]),
    message: BigInt(message).toString(),
    scope: BigInt(scope).toString(),
    points: packGroth16Proof(proof)
  }
}
