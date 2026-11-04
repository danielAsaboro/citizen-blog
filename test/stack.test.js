// The parts of the Holepunch stack beyond Autobase: evidence in Hyperdrive,
// fetched sparsely, and editors' seeders dialled directly over HyperDHT.
import test from 'brittle'
import Corestore from 'corestore'
import Hyperswarm from 'hyperswarm'
import createTestnet from 'hyperdht/testnet.js'
import b4a from 'b4a'
import { close } from '@testigo/authorship'
import { CitizenBlog } from '../lib/blog.js'
import { fetchEvidence, openDrive } from '../lib/evidence.js'
import { setup, report, eventually } from './helpers.js'

test('a cited document travels in the author\'s Hyperdrive and is fetched on demand', async (t) => {
  const { editor, citizens, stores, sync } = await setup(t, 2)
  const [alice] = citizens
  const pdf = b4a.from('%PDF-1.4 2025 budget, page 214: Ikorodu-Itoikin road, contract 4,500,000,000 '.repeat(2000))

  const body = report()
  body.claims[0].source = { file: pdf, label: '2025 budget, page 214' }
  const id = await alice.report(body)
  await sync()

  const post = await eventually(() => editor.post(id))
  const source = post.body.claims[0].source
  t.is(source.path, '/evidence/' + source.sha256, 'the log holds a pointer, not the file')
  t.absent(source.file)

  // The editor has the post but none of the file's blocks until it asks.
  const drive = openDrive(stores[0].namespace('check'), b4a.from(source.drive, 'hex'))
  await drive.ready()
  await eventually(async () => (await drive.entry(source.path)) !== null)
  const entry = await drive.entry(source.path)
  const blobs = await drive.getBlobs()
  const { blockOffset, blockLength } = entry.value.blob
  let held = 0
  for (let i = blockOffset; i < blockOffset + blockLength; i++) if (await blobs.core.has(i)) held++
  t.is(held, 0, 'no file blocks before the source is opened')
  await drive.close()

  const bytes = await fetchEvidence(stores[0].namespace('reader'), source)
  t.alike(bytes, pdf, 'fetched and matches the SHA-256 in the claim')
})

test('a document swapped after posting is refused', async (t) => {
  const { citizens, stores, sync } = await setup(t, 1)
  const [alice] = citizens
  const body = report()
  body.claims[0].source = { file: b4a.from('the real contract') }
  await alice.report(body)
  await sync()

  const source = (await alice.blog.feed())[0].body.claims[0].source
  await alice.drive.put(source.path, b4a.from('a forged contract'))

  await t.exception(() => fetchEvidence(stores[0].namespace('reader'), source), /does not match the claim/)
})

test('readers dial the editors\' seeders directly over HyperDHT', async (t) => {
  const testnet = await createTestnet(3, { teardown: t.teardown })

  const edStore = new Corestore(await t.tmp())
  await edStore.ready()
  const editor = new CitizenBlog(edStore)
  await editor.ready()
  const edSwarm = new Hyperswarm({ bootstrap: testnet.bootstrap, keyPair: await edStore.createKeyPair('citizen-blog/swarm') })
  edSwarm.on('connection', (c) => editor.replicate(c))
  await editor.addSeeder(edSwarm.keyPair.publicKey)
  await editor.setName('Lagos Public Money')
  // Listening only: the editor never announces the topic.
  await edSwarm.listen()

  const rdStore = new Corestore(await t.tmp())
  const reader = new CitizenBlog(rdStore, { bootstrap: editor.key })
  await reader.ready()
  const rdSwarm = new Hyperswarm({ bootstrap: testnet.bootstrap })
  const dialled = new Promise((resolve) => rdSwarm.on('connection', (c, info) => {
    reader.replicate(c)
    resolve(info.publicKey)
  }))

  // In the app the key comes from the view; here the reader learns it out of band.
  for (const key of await editor.seeders()) rdSwarm.joinPeer(key)

  t.alike(await dialled, edSwarm.keyPair.publicKey, 'connected by key, no topic lookup')
  t.is(await eventually(() => reader.name()), 'Lagos Public Money', 'replicated over that connection')

  t.teardown(async () => {
    await rdSwarm.destroy()
    await edSwarm.destroy()
    await reader.close()
    await editor.close()
    await rdStore.close()
    await edStore.close()
  })
})

test('teardown', async () => {
  await close()
})
