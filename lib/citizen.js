// A member writing to the blog from Node or desktop Bare, where snarkjs and
// WebAssembly work. The writing itself lives in writer.js; this file only
// supplies the prover.
//
// const me = await Citizen.open(store, bootstrap, member)

import { generateProof } from '@semaphore-protocol/core'
import { TREE_DEPTH, artifactPaths, createGroup } from '@testigo/authorship'
import { existsSync } from 'node:fs'
import { Writer } from './writer.js'

export class Citizen extends Writer {
  // `artifacts` is { wasm, zkey }: paths to the Semaphore circuit. Leave it
  // out to use the copy in @testigo/authorship.
  static async open(store, bootstrap, member, { artifacts = artifactPaths() } = {}) {
    return super.open(store, bootstrap, member, { generate: nodeProver(artifacts) })
  }
}

export function nodeProver(artifacts) {
  return async ({ member, commitments, message, scope }) => {
    // Never let Semaphore fetch artifacts from the citizen's IP.
    if (!artifacts || !existsSync(artifacts.wasm) || !existsSync(artifacts.zkey)) {
      throw new Error('Semaphore artifacts missing. Run `npm run fetch-artifacts` on a safe network first.')
    }
    return generateProof(member, createGroup(commitments), message, scope, TREE_DEPTH, artifacts)
  }
}
