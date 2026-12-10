import test from 'brittle'
import Corestore from 'corestore'
import { close, createGroup } from '@testigo/authorship'
import { nodeProver } from '../lib/citizen.js'
import { contentMessage, pseudonymScope } from '../lib/verify.js'
import { artifactPaths } from '@testigo/authorship'
import { contentHash } from '../lib/report.js'
import { CitizenBlog } from '../lib/blog.js'
import { setup, report, replicateAll, eventually } from './helpers.js'

test('a pseudonymous report earns reputation when others confirm it', async (t) => {
  const { editor, citizens, sync } = await setup(t, 4)
  const [alice, bob, carol, dan] = citizens

  const id = await alice.report(report())
  await sync()

  const post = await eventually(() => editor.post(id))
  t.ok(post, 'every peer accepted the report')
  t.ok(bob.blog.base.view.extension, 'the view has the Hyperbee extension, so a cold read asks a peer which blocks to fetch')
  t.is(post.mode, 'pseudonym')
  t.is(post.status, 'open')
  t.is(post.author.length, 32, 'author is a pseudonym, not a key or commitment')

  const pol = await editor.politician('gov-okafor')
  t.is(pol.reported.NGN.contract, 2_000_000_000_00)
  t.alike(pol.confirmed, {}, 'nothing is confirmed yet')

  await alice.vote(id, 'confirm') // own post, ignored
  await bob.vote(id, 'confirm')
  await carol.vote(id, 'confirm')
  await sync()
  await eventually(async () => (await editor.post(id)).votes === 2)
  await sync()
  t.is((await editor.post(id)).score, 2, 'self-vote did not count')

  await bob.vote(id, 'confirm') // second vote by the same pseudonym, ignored
  await dan.vote(id, 'confirm', 'Matches the gazette, page 41')
  await sync()
  await eventually(async () => (await editor.post(id)).votes === 3)
  await sync()

  const confirmed = await editor.post(id)
  t.is(confirmed.score, 3)
  t.is(confirmed.status, 'confirmed')
  t.is((await editor.votes(id)).length, 3)

  const rep = await editor.reputation(confirmed.author)
  t.is(rep.score, 3)
  t.is(rep.posts, 1)

  const after = await editor.politician('gov-okafor')
  t.is(after.confirmed.NGN.contract, 2_000_000_000_00, 'confirmed totals count backed claims')

  const seen = await eventually(async () => (await bob.blog.post(id))?.status === 'confirmed')
  t.ok(seen, 'citizens see the same view')
})

test('a burner report is unlinkable and limited per slot', async (t) => {
  const { editor, citizens, sync } = await setup(t, 2, { submit: true })
  const [alice] = citizens

  const pseudoId = await alice.report(report({ title: 'Signed under my pseudonym' }))
  const first = await alice.reportAnonymously(report({ title: 'Anonymous one' }), { slot: 0 })
  await t.exception(() => alice.reportAnonymously(report({ title: 'Same slot again' }), { slot: 0 }), /already sent|not allowed/, 'the seeder turns a second post in the same slot away')
  await sync()

  const signed = await eventually(() => editor.post(pseudoId))
  const anon = await eventually(() => editor.post(first.id))
  t.is(anon.mode, 'burner')
  t.is(anon.author, null, 'no author, so nothing links it to the pseudonym')
  t.not(anon.id, signed.id)
  t.is((await editor.feed()).length, 2)
})

test('a seeder that relays a spent slot anyway is overruled by every peer', async (t) => {
  const { editor, citizens, sync } = await setup(t, 2, { submit: true })
  const [alice, bob] = citizens

  // Capture what Alice sends, and let a careless seeder append both
  const sent = []
  alice.submit = async ({ op }) => (sent.push(op), { ok: true })
  const first = await alice.reportAnonymously(report({ title: 'One' }), { slot: 0 })
  const again = await alice.reportAnonymously(report({ title: 'Two' }), { slot: 0 })
  for (const op of sent) await editor.relay(op)
  await sync()

  await eventually(() => bob.blog.post(first.id))
  t.ok(await bob.blog.post(first.id))
  t.absent(await bob.blog.post(again.id), 'the second is dropped by apply, on every peer')
})

test('a proof lifted onto other content is rejected', async (t) => {
  const { editor, citizens, sync } = await setup(t, 2)
  const [alice] = citizens

  const id = await alice.report(report())
  await sync()
  await eventually(() => editor.post(id))
  const { node } = await findOp(alice.blog, 'report')

  // Eve isn't a member. She copies Alice's proof onto her own report.
  const eveStore = new Corestore(await t.tmp())
  const eve = new CitizenBlog(eveStore, { bootstrap: editor.key })
  await eve.ready()
  t.teardown(async () => {
    await eve.close()
    await eveStore.close()
  })
  const [s1] = replicateAll([eve, editor])
  t.teardown(() => s1.destroy())

  const forged = report({ title: 'Opposition leader stole everything' })
  await eve.base.append({ type: 'report', body: forged, auth: node.auth }, { optimistic: true })

  // Make sure the editor really received Eve's block before checking it was dropped.
  const copy = editor.store.get({ key: eve.base.local.key })
  t.teardown(() => copy.close())
  t.ok(await eventually(async () => (await copy.update(), copy.length === 1)), 'the forged block reached the editor')
  await sync()

  t.ok(await editor.post(id))
  t.is((await editor.feed()).length, 1, 'only the real report is in the feed')
})

test('a removed member can no longer post', async (t) => {
  const { editor, citizens, members, sync } = await setup(t, 3)
  const carol = citizens[2]

  await editor.removeMember(members[2].commitment)
  await sync()

  await t.exception(() => carol.report(report()), /not a member/)
  t.is((await editor.members()).length, 2)

  // Whoever seized Carol's phone still has her identity and an old member list.
  const stale = createGroup(members.map((m) => m.commitment))
  const body = report({ title: 'Planted story' })
  const proof = await nodeProver(artifactPaths())({
    member: members[2],
    merkleProof: stale.generateMerkleProof(2),
    message: contentMessage(carol.blog.base.local.key, contentHash(body)),
    scope: pseudonymScope(editor.groupId)
  })
  const auth = { mode: 'pseudonym', groupId: editor.groupId, proof }
  await carol.blog.base.append({ type: 'report', body, auth }, { optimistic: true })
  await sync()

  t.is((await editor.feed()).length, 0, 'proof against a retired root is dropped')
})

test('teardown', async () => {
  await close()
})

async function findOp(blog, type) {
  const core = blog.base.local
  for (let i = core.length - 1; i >= 0; i--) {
    const block = await core.get(i)
    if (block.node && block.node.value) {
      const value = JSON.parse(block.node.value.toString())
      if (value.type === type) return { node: value }
    }
  }
  throw new Error('no op of type ' + type)
}
