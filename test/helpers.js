import net from 'node:net'
import Corestore from 'corestore'
import helpers from 'autobase-test-helpers'
import { createMember } from '@testigo/authorship'
import { CitizenBlog } from '../lib/blog.js'
import { Citizen } from '../lib/citizen.js'
import { Submissions, submitOver } from '../lib/submit.js'

export const DAY = '2026-11-03'

export function report(overrides = {}) {
  return {
    politician: { slug: 'gov-okafor', name: 'Gov. A. Okafor' },
    title: 'Road contract paid twice',
    text: 'The same 12 km road appears in the 2024 and 2025 budgets.',
    claims: [
      {
        kind: 'contract',
        amount: 2_000_000_000_00,
        currency: 'NGN',
        date: '2025-03-14',
        source: { sha256: 'a'.repeat(64) }
      }
    ],
    ...overrides
  }
}

// One editor and n vetted citizens, each on its own Corestore, replicating
// with each other the whole time.
// submit: citizens hand their posts to the editor (lib/submit.js) instead of
// writing them from their own cores.
export async function setup(t, n, { submit = false, tick = 0, jitter = 0 } = {}) {
  const editorStore = new Corestore(await t.tmp())
  const editor = new CitizenBlog(editorStore)
  await editor.ready()

  const members = []
  for (let i = 0; i < n; i++) {
    const member = createMember()
    members.push(member)
    await editor.addMember(member.commitment)
  }
  await editor.setDay(DAY)

  const submissions = new Submissions(editor, editorStore, { tick, jitter })
  await submissions.ready()
  const port = await listen(t, editorStore, submissions)

  const stores = [editorStore]
  const citizens = []
  for (const member of members) {
    const store = new Corestore(await t.tmp())
    stores.push(store)
    citizens.push(await Citizen.open(store, editor.key, member, submit ? { submit: submitOver(tcp(port)), minGroup: 0 } : {}))
  }

  const streams = replicateAll([editor, ...citizens])

  t.teardown(async () => {
    for (const s of streams) s.destroy()
    for (const c of citizens) await c.close()
    await submissions.close()
    await editor.close()
    for (const s of stores) await s.close()
  })

  const blogs = [editor, ...citizens.map((c) => c.blog)]
  await sync(blogs)

  return { editor, citizens, members, stores, blogs, submissions, port, sync: (extra = []) => sync([...blogs, ...extra]) }
}

// Only pass blogs whose writes are all valid: a peer whose own block was
// rejected keeps it in its heads, so it never matches the others.
// Waits until every blog has the same heads, then gives wakeup hints a moment
// to bring in optimistic writers nobody has seen yet, and waits again.
export async function sync(blogs) {
  const bases = blogs.map((b) => b.base)
  await helpers.sync(bases, { checkHash: false })
  await new Promise((resolve) => setTimeout(resolve, 300))
  await helpers.sync(bases, { checkHash: false })
}

// Polls until fn() returns something truthy. For results that need a citizen's
// optimistic block to reach the other peers first.
export async function eventually(fn, { timeout = 15000, interval = 100 } = {}) {
  const end = Date.now() + timeout
  while (Date.now() < end) {
    const res = await fn()
    if (res) return res
    await new Promise((resolve) => setTimeout(resolve, interval))
  }
  return fn()
}

// Every peer connected to every other, as Hyperswarm would do. Each peer is a
// CitizenBlog or a Citizen; both have replicate().
export function replicateAll(peers) {
  const streams = []
  for (let i = 0; i < peers.length; i++) {
    for (let j = i + 1; j < peers.length; j++) {
      const a = peers[i].replicate(true)
      const b = peers[j].replicate(false)
      a.on('error', () => {})
      b.on('error', () => {})
      a.pipe(b).pipe(a)
      streams.push(a, b)
    }
  }
  return streams
}

// The seeder's door for submissions: a plain TCP port, standing in for the
// port an onion service forwards to.
export async function listen(t, store, submissions) {
  const sockets = new Set()
  const server = net.createServer((socket) => {
    sockets.add(socket)
    socket.on('close', () => sockets.delete(socket))
    const stream = store.replicate(false)
    socket.pipe(stream).pipe(socket)
    socket.on('error', () => stream.destroy())
    stream.on('error', () => socket.destroy())
    submissions.attach(stream)
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.teardown(() => {
    for (const s of sockets) s.destroy()
    return new Promise((resolve) => server.close(resolve))
  })
  return server.address().port
}

export function tcp(port) {
  return () =>
    new Promise((resolve, reject) => {
      const socket = net.connect(port, '127.0.0.1')
      socket.once('connect', () => resolve(socket))
      socket.once('error', reject)
    })
}
