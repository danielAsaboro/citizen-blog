// The member group's Merkle tree, kept in the Hyperbee view as a flat array
// of nodes addressed by (level, index). It is Semaphore's LeanIMT built one
// leaf at a time, so its root is exactly what `new Group(commitments).root`
// gives, but adding or removing a member touches only the path from that
// leaf to the root: at most TREE_DEPTH Poseidon hashes, not a rebuild of the
// whole tree.
//
//   tree/<level>/<index>   node value (decimal string); level 0 holds the leaves
//   group/size             leaves ever added (a removed member's leaf is 0)
//   group/index/<c>        leaf index of commitment c, for O(1) membership
//
// Mirrors @zk-kit/lean-imt insert(), update() and generateProof(). A node with
// no right sibling carries its child's value up unhashed.

import poseidonLite from 'poseidon-lite'

const { poseidon2 } = poseidonLite

export function nodeKey(level, index) {
  return 'tree/' + String(level).padStart(2, '0') + '/' + String(index).padStart(10, '0')
}

// LeanIMT's depth for `size` leaves.
export function depthOf(size) {
  return size <= 1 ? 0 : Math.ceil(Math.log2(size))
}

function hash(a, b) {
  return poseidon2([BigInt(a), BigInt(b)]).toString()
}

async function get(view, level, index) {
  const node = await view.get(nodeKey(level, index))
  return node ? node.value : undefined
}

// Appends a leaf; returns its index and the new root.
export async function insertLeaf(view, leaf, size) {
  const depth = depthOf(size + 1)
  let node = String(leaf)
  let index = size
  for (let level = 0; level < depth; level++) {
    await view.put(nodeKey(level, index), node)
    if (index & 1) node = hash(await get(view, level, index - 1), node)
    index >>= 1
  }
  await view.put(nodeKey(depth, 0), node)
  return { index: size, root: node }
}

// Replaces the leaf at `index` (0 removes a member, as Semaphore's Group does).
export async function updateLeaf(view, index, leaf, size) {
  const depth = depthOf(size)
  let node = String(leaf)
  for (let level = 0; level < depth; level++) {
    await view.put(nodeKey(level, index), node)
    if (index & 1) {
      node = hash(await get(view, level, index - 1), node)
    } else {
      const sibling = await get(view, level, index + 1)
      if (sibling !== undefined) node = hash(node, sibling)
    }
    index >>= 1
  }
  await view.put(nodeKey(depth, 0), node)
  return node
}

// The Merkle proof for one leaf, read from the stored nodes: TREE_DEPTH point
// reads instead of rebuilding the tree from every commitment.
export async function leafProof(view, index, size) {
  const depth = depthOf(size)
  const leaf = await get(view, 0, index)
  const siblings = []
  const path = []
  let i = index
  for (let level = 0; level < depth; level++) {
    const right = i & 1
    const sibling = await get(view, level, right ? i - 1 : i + 1)
    if (sibling !== undefined) {
      path.push(right)
      siblings.push(BigInt(sibling))
    }
    i >>= 1
  }
  return {
    root: BigInt(await get(view, depth, 0)),
    leaf: BigInt(leaf),
    index: path.length === 0 ? 0 : Number.parseInt(path.reverse().join(''), 2),
    siblings
  }
}
