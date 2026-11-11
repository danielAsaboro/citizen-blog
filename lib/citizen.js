// A member writing to the blog from Node or desktop Bare, where snarkjs and
// WebAssembly work. The writing itself lives in writer.js; this file only
// supplies the prover.
//
// const me = await Citizen.open(store, bootstrap, member)

import { generateProof } from '@semaphore-protocol/core'
import { TREE_DEPTH, artifactPaths } from '@testigo/authorship'
import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Corestore from 'corestore'
import { Writer } from './writer.js'

export class Citizen extends Writer {
  // `artifacts` is { wasm, zkey }: paths to the Semaphore circuit. Leave it
  // out to use the copy in @testigo/authorship.
  // `submit` (lib/submit.js) hands posts to a seeder instead of writing them
  // from this machine. Anonymous posts need it.
  static async open(store, bootstrap, member, { artifacts = artifactPaths(), submit = null, outbox = submit ? nodeOutbox() : null, minGroup } = {}) {
    return super.open(store, bootstrap, member, { generate: nodeProver(artifacts), submit, outbox, minGroup })
  }
}

// A throwaway Corestore per submission, deleted when the submission ends.
export function nodeOutbox(root = tmpdir()) {
  return async () => {
    const dir = await mkdtemp(join(root, 'outbox-'))
    const store = new Corestore(dir)
    return {
      store,
      async close() {
        await store.close().catch(() => {})
        await rm(dir, { recursive: true, force: true })
      }
    }
  }
}

export function nodeProver(artifacts) {
  return async ({ member, merkleProof, message, scope }) => {
    // Never let Semaphore fetch artifacts from the citizen's IP.
    if (!artifacts || !existsSync(artifacts.wasm) || !existsSync(artifacts.zkey)) {
      throw new Error('Semaphore artifacts missing. Run `npm run fetch-artifacts` on a safe network first.')
    }
    return generateProof(member, merkleProof, message, scope, TREE_DEPTH, artifacts)
  }
}
