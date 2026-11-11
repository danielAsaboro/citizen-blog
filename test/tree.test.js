// The group tree stored node by node in the view must give Semaphore's own
// roots and Merkle proofs, through any mix of adds and removes.
import test from 'brittle'
import Corestore from 'corestore'
import { createGroup, createMember } from '@testigo/authorship'
import { CitizenBlog } from '../lib/blog.js'

test('the stored tree matches the Semaphore Group through adds and removes', async (t) => {
  const store = new Corestore(await t.tmp())
  const blog = new CitizenBlog(store)
  await blog.ready()
  t.teardown(async () => {
    await blog.close()
    await store.close()
  })

  const all = Array.from({ length: 37 }, () => createMember().commitment.toString())
  const group = createGroup()
  let removed = 0
  for (let i = 0; i < all.length; i++) {
    await blog.addMember(all[i])
    group.addMember(BigInt(all[i]))
    if (i % 7 === 6) {
      const gone = all[i - 3]
      await blog.removeMember(gone)
      group.removeMember(group.indexOf(BigInt(gone)))
      removed++
    }
    await blog.update()
    const roots = (await blog.view.get('group/roots')).value
    t.is(roots[roots.length - 1], group.root.toString(), `root after ${i + 1} adds`)
  }

  t.is(await blog.memberCount(), all.length - removed)
  const someone = all[20]
  const ours = await blog.proofFor(someone)
  const theirs = group.generateMerkleProof(group.indexOf(BigInt(someone)))
  t.alike(ours, theirs, 'same Merkle proof as Semaphore')
  t.absent(await blog.proofFor(all[3]), 'a removed member has no proof')
  t.ok(await blog.isMember(someone))
})
