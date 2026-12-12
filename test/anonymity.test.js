// What a peer, a seeder or a reader can learn about who wrote a post when
// members hand their posts to a seeder (lib/submit.js).

import test from 'brittle'
import b4a from 'b4a'
import { close } from '@testigo/authorship'
import { fetchEvidence } from '../lib/evidence.js'
import { setup, report, eventually } from './helpers.js'

test('a submitting member authors no core at all', async (t) => {
  const { editor, citizens, sync } = await setup(t, 3, { submit: true })
  const [alice, bob] = citizens

  const signed = await alice.report(report({ title: 'Under my pseudonym' }))
  const anon = await alice.reportAnonymously(report({ title: 'With no name' }))
  await sync()
  await eventually(() => bob.blog.post(anon.id))
  await bob.vote(signed, 'confirm')
  await sync()
  await eventually(async () => (await editor.post(signed)).votes === 1)

  for (const c of [alice, bob]) {
    t.is(c.blog.base.local.length, 0, 'own writer core is empty')
    // Everything this device could serve that it also wrote
    const written = [...c.store.cores].filter((core) => core.writable && core.length > 0)
    t.is(written.length, 0, 'nothing written by this device is in its store')
  }

  // Every op in the log came from the editor's core, so the log's shape
  // (who wrote what, and which tips they had seen) says nothing about members
  const writers = new Set()
  for (const id of [signed, anon.id]) writers.add((await editor.post(id)).mode)
  t.alike([...writers].sort(), ['burner', 'pseudonym'])
  t.is(editor.base.activeWriters.size, 1, 'the editor is the only writer the log knows')
})

test('an anonymous post and a pseudonym post from one member share nothing', async (t) => {
  const { editor, citizens, sync } = await setup(t, 3, { submit: true })
  const [alice] = citizens

  const sent = []
  const submit = alice.submit
  alice.submit = (s) => (sent.push(s.op), submit(s))

  const file = b4a.from('%PDF-1.7 the contract')
  const claim = (bytes) => [{ kind: 'contract', amount: 100, currency: 'NGN', date: '2025-03-14', source: { file: bytes } }]
  await alice.report(report({ title: 'Signed', claims: claim(file) }))
  await alice.reportAnonymously(report({ title: 'Unsigned', claims: claim(file) }))
  await sync()

  const [a, b] = sent
  t.not(a.as, b.as, 'different post keys')
  t.not(a.auth.proof.nullifier, b.auth.proof.nullifier, 'different nullifiers')
  t.not(a.body.claims[0].source.drive, b.body.claims[0].source.drive, 'the same document sits in two unrelated drives')
  t.alike(Object.keys(a).sort(), ['as', 'auth', 'body', 'type'], 'an op is its content, its proof and its key')
  t.absent(JSON.stringify(sent).includes(alice.member.commitment.toString()), 'the commitment is in neither')

  // The author is gone (each outbox is deleted); the seeder has the documents
  for (const op of sent) {
    const bytes = await fetchEvidence(editor.store.namespace('evidence'), op.body.claims[0].source, { timeout: 2000 })
    t.alike(bytes, file, 'the seeder kept the cited document')
  }
})

test('a post shows the seeder’s hour, and nothing appears before the tick', async (t) => {
  const { editor, citizens, submissions } = await setup(t, 2, { submit: true, tick: 2000 })
  const [alice] = citizens

  const before = editor.base.local.length
  const { id } = await alice.reportAnonymously(report({ title: 'Held' }))
  t.is(editor.base.local.length, before, 'the log did not move when the post was handed over')
  t.absent(await editor.post(id))

  const post = await eventually(() => editor.post(id))
  t.ok(/T\d\d:00Z$/.test(post.at), 'stamped to the hour: ' + post.at)
  t.absent(post.body.postedAt, 'no time from the author’s clock')
  // The seeder forgets the op just after relaying it, not at the same instant
  t.ok(await eventually(() => submissions.held.size === 0), 'nothing left held')
})

test('the seeder cannot change a word of what it relays', async (t) => {
  const { editor, citizens, sync } = await setup(t, 2, { submit: true })
  const [alice, bob] = citizens

  let op
  alice.submit = async (s) => ((op = s.op), { ok: true })
  await alice.reportAnonymously(report({ title: 'What I wrote' }))

  await editor.relay({ ...op, body: { ...op.body, title: 'What the seeder wishes I wrote' } })
  await sync()
  t.is((await bob.blog.feed()).length, 0, 'the edited post is dropped by every peer')

  await editor.relay(op)
  await sync()
  const feed = await eventually(async () => ((await bob.blog.feed()).length ? bob.blog.feed() : null))
  t.is(feed[0].body.title, 'What I wrote')
})

test('an anonymous post from a tiny group is refused unless the author insists', async (t) => {
  const { editor, citizens } = await setup(t, 2, { submit: true })
  const [alice] = citizens
  alice.minGroup = 5

  const err = await alice.reportAnonymously(report()).catch((e) => e)
  t.is(err.code, 'SMALL_GROUP')
  const { id } = await alice.reportAnonymously(report(), { allowSmallGroup: true })
  t.ok(await eventually(() => editor.post(id)))
})

test('teardown', async () => {
  await close()
})
