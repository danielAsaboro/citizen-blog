// Copies Semaphore's Groth16 verification key for TREE_DEPTH out of
// @semaphore-protocol/proof (MIT), so lib/groth16.js can verify proofs
// without snarkjs. Rerun after upgrading Semaphore.
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { TREE_DEPTH } from '@testigo/authorship'

const require = createRequire(import.meta.url)
const src = readFileSync(require.resolve('@semaphore-protocol/proof').replace(/index\.node\.cjs$/, 'index.node.js'), 'utf8')

const grab = (name) => JSON.parse(src.match(new RegExp(`var ${name} = ([\\s\\S]*?);\\n`))[1])
const vk = {
  depth: TREE_DEPTH,
  alpha1: grab('vk_alpha_1'),
  beta2: grab('vk_beta_2'),
  gamma2: grab('vk_gamma_2'),
  delta2: grab('vk_delta_2')[TREE_DEPTH - 1],
  IC: grab('IC')[TREE_DEPTH - 1]
}

writeFileSync(new URL('../lib/semaphore-vk.json', import.meta.url), JSON.stringify(vk, null, 2) + '\n')
console.log('wrote lib/semaphore-vk.json for depth', TREE_DEPTH)
