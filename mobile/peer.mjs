/* global Bare, BareKit */
// The peer. It runs in a Bare worklet on the iPad, in its own thread, and
// talks to the React Native screens over IPC, one JSON message per line.
//
// It holds the member's secret, joins and seeds the blog, checks every proof
// with the same lib/ the Mac uses, and posts and votes through lib/writer.js.
// Making a proof needs WebAssembly, which iOS turns off here, so the peer
// builds the circuit inputs and asks the app for each proof (a `prove`
// event). The app proves natively, or in a hidden WebView as a fallback.
//
// Files in Documents/citizen-blog: store/ (Corestore), identity.txt (the
// member's secret), blog.txt (the joined blog's key), seen-member (set once
// an editor has added this member, so a later removal can be told apart from
// never being added), burners.json (anonymous posts used today).
import 'bare-encoding/global'
import fs from 'bare-fs'
import Corestore from 'corestore'
import Hyperswarm from 'hyperswarm'
import crypto from 'hypercore-crypto'
import b4a from 'b4a'
import { Identity } from '@semaphore-protocol/identity'
import { CitizenBlog } from '../lib/blog.js'
import { Writer } from '../lib/writer.js'
import { pseudonymOf } from '../lib/verify.js'
import { semaphoreInputs, semaphoreProof } from '../lib/semaphore-inputs.js'
import { fetchEvidence } from '../lib/evidence.js'
import { BURNER_DAILY_LIMIT } from '../lib/view.js'

const { IPC } = BareKit
const [documents] = Bare.argv
const root = decodeURIComponent(documents.replace(/^file:\/\//, '')).replace(/\/$/, '') + '/citizen-blog'
fs.mkdirSync(root, { recursive: true })

const store = new Corestore(`${root}/store`)
const swarm = new Hyperswarm()
const proofs = new Map()
let nextProof = 0
let member = readMember()
let writer = null
let blog = null
let joining = null
let pending = null
let burnersUsed = JSON.parse(read('burners.json') || '{"date":null,"count":0}')

swarm.on('connection', (conn) => {
  if (writer) writer.replicate(conn)
  else if (blog) blog.replicate(conn)
  conn.on('error', () => {})
  conn.on('close', () => sendState())
  sendState()
})

const commands = {
  // What the app needs to pick its first screen.
  start: () => ({ commitment: member ? member.commitment.toString() : null, blog: read('blog.txt') }),

  createIdentity: () => {
    if (!member) {
      member = new Identity(crypto.randomBytes(32))
      fs.writeFileSync(`${root}/identity.txt`, member.export())
    }
    return { commitment: member.commitment.toString() }
  },

  join: ({ key }) => join(key),

  leave: async () => {
    await closeBlog()
    for (const f of ['blog.txt', 'seen-member']) remove(f)
    send({ event: 'state', state: null })
  },

  refresh: async () => {
    await swarm.flush()
    await sendState()
  },

  post: async ({ body, mode }) => {
    const w = await needWriter()
    body = { ...body, postedAt: minute() }
    if (mode === 'burner') {
      const slot = await nextBurnerSlot()
      const { id } = await w.reportAnonymously(body, { slot })
      burnersUsed.count++
      fs.writeFileSync(`${root}/burners.json`, JSON.stringify(burnersUsed))
      sendState()
      return { id }
    }
    const id = await w.report(body)
    sendState()
    return { id }
  },

  vote: async ({ post, stance, note }) => {
    const w = await needWriter()
    await w.vote(post, stance, note || undefined, { at: minute() })
    sendState()
    return null
  },

  // Fetches one document a claim cites from the author's Hyperdrive, only its
  // blocks, checks its SHA-256 and keeps a copy to show and to seed.
  evidence: async ({ source }) => {
    if (!blog) throw new Error('join a blog first')
    const dir = `${root}/evidence`
    const known = fs.existsSync(dir) && fs.readdirSync(dir).find((f) => f.startsWith(source.sha256))
    if (known) return { found: true, path: `${dir}/${known}`, size: fs.statSync(`${dir}/${known}`).size }
    const bytes = await fetchEvidence(store.namespace('evidence'), source)
    if (!bytes) return { found: false }
    // Named by hash, with an extension from the file's own first bytes so
    // WebKit knows how to show it.
    const file = `${dir}/${source.sha256}${extensionOf(bytes)}`
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(file, bytes)
    return { found: true, path: file, size: bytes.byteLength }
  },

  // The app's answer to a `prove` event.
  proved: ({ id, ok, proof, error }) => {
    const p = proofs.get(id)
    if (!p) return null
    proofs.delete(id)
    if (ok) p.resolve(proof)
    else p.reject(new Error(error))
    return null
  }
}

let buffered = ''
IPC.on('data', (data) => {
  buffered += b4a.toString(data)
  let nl
  while ((nl = buffered.indexOf('\n')) !== -1) {
    const { id, cmd, args } = JSON.parse(buffered.slice(0, nl))
    buffered = buffered.slice(nl + 1)
    run(id, cmd, args)
  }
})

send({ event: 'ready' })
const saved = read('blog.txt')
if (saved) join(saved).catch((err) => send({ event: 'error', error: err.message }))

async function run(id, cmd, args) {
  try {
    if (!commands[cmd]) throw new Error('unknown command ' + cmd)
    send({ id, ok: true, result: (await commands[cmd](args || {})) ?? null })
  } catch (err) {
    send({ id, ok: false, error: err.message })
  }
}

function join(key, { reopen = false } = {}) {
  if (!/^[0-9a-f]{64}$/.test(key || '')) throw new Error('not a blog key')
  if (!reopen && blog && b4a.toString(blog.key, 'hex') === key) return joining
  joining = (async () => {
    await closeBlog()
    const bootstrap = b4a.from(key, 'hex')
    if (member) {
      writer = await Writer.open(store, bootstrap, member, { generate: proveInApp })
      blog = writer.blog
    } else {
      blog = new CitizenBlog(store.namespace('reader'), { bootstrap })
      await blog.ready()
    }
    blog.base.on('update', () => {
      dialSeeders()
      sendState()
    })
    fs.writeFileSync(`${root}/blog.txt`, key)
    await sendState()
    await swarm.join(blog.discoveryKey).flushed()
    await dialSeeders()
    await sendState()
    return { key }
  })()
  return joining
}

// Editors publish their swarm keys in the view. Dialling them by key goes
// straight over HyperDHT, holepunching through NAT, so a reader reaches a
// seeder even before the topic lookup turns it up.
const dialled = new Set()
async function dialSeeders() {
  if (!blog) return
  for (const key of await blog.seeders()) {
    const hex = b4a.toString(key, 'hex')
    if (dialled.has(hex)) continue
    dialled.add(hex)
    swarm.joinPeer(key)
  }
}

async function closeBlog() {
  if (!blog) return
  await swarm.leave(blog.discoveryKey).catch(() => {})
  for (const hex of dialled) swarm.leavePeer(b4a.from(hex, 'hex'))
  dialled.clear()
  if (writer) await writer.close()
  else await blog.close()
  writer = null
  blog = null
}

// A member who created their key after joining as a reader gets a writer on
// the next post or vote.
async function needWriter() {
  if (!member) throw new Error('create your member key first')
  if (!blog) throw new Error('join a blog first')
  // With no peers the block waits in the writer core and goes out when one connects.
  if (!writer) await join(b4a.toString(blog.key, 'hex'), { reopen: true })
  return writer
}

// The app proves natively (witnesscalc + rapidsnark) from `inputs`, or in
// the WebView from the member and group if the native prover fails. A native
// result comes back raw and is packed here, so both give the same proof.
function proveInApp({ commitments, message, scope }) {
  const id = ++nextProof
  const { inputs, root } = semaphoreInputs({ member, commitments, message, scope })
  return new Promise((resolve, reject) => {
    proofs.set(id, {
      resolve: (result) => resolve(result.raw ? semaphoreProof({ ...result.raw, root, message, scope }) : result),
      reject
    })
    send({
      event: 'prove',
      id,
      request: { inputs, member: member.export(), commitments, message: String(message), scope: String(scope) }
    })
  })
}

async function nextBurnerSlot() {
  const day = await blog.day()
  if (!day) throw new Error('the editors have not set a day yet')
  if (burnersUsed.date !== day) burnersUsed = { date: day, count: 0 }
  if (burnersUsed.count >= BURNER_DAILY_LIMIT) throw new Error('no anonymous posts left today')
  return burnersUsed.count
}

function sendState() {
  // Coalesce bursts of Autobase updates into one read.
  if (!pending) pending = readState().finally(() => (pending = null))
  return pending
}

async function readState() {
  if (!blog) return
  const feed = (await blog.feed({ limit: 100 })).filter(Boolean)
  const posts = []
  for (const post of feed) posts.push({ ...post, voteList: await blog.votes(post.id) })

  const slugs = [...new Set(feed.map((p) => p.body.politician.slug))]
  const politicians = []
  for (const slug of slugs) politicians.push(await blog.politician(slug))

  const members = await blog.members()
  const pseudonym = member ? pseudonymOf(member, blog.groupId) : null
  const listed = !!member && members.includes(member.commitment.toString())
  if (listed && !read('seen-member')) fs.writeFileSync(`${root}/seen-member`, '1')
  const membership = !member ? 'none' : listed ? 'member' : read('seen-member') ? 'removed' : 'pending'

  const day = await blog.day()
  if (burnersUsed.date !== day) burnersUsed = { date: day, count: 0 }

  send({
    event: 'state',
    state: {
      key: b4a.toString(blog.key, 'hex'),
      name: await blog.name(),
      members: members.length,
      day,
      peers: swarm.connections.size,
      synced: new Date().toISOString(),
      membership,
      pseudonym,
      reputation: pseudonym ? await blog.reputation(pseudonym) : null,
      burnerSlotsLeft: BURNER_DAILY_LIMIT - burnersUsed.count,
      feed: posts,
      politicians
    }
  })
}

function readMember() {
  const text = read('identity.txt')
  return text ? Identity.import(text) : null
}

function read(file) {
  try {
    return fs.readFileSync(`${root}/${file}`, 'utf-8').trim() || null
  } catch {
    return null
  }
}

function remove(file) {
  try {
    fs.unlinkSync(`${root}/${file}`)
  } catch {}
}

function extensionOf(bytes) {
  const head = b4a.toString(bytes.subarray(0, 8), 'latin1')
  if (head.startsWith('%PDF')) return '.pdf'
  if (head.startsWith('\x89PNG')) return '.png'
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return '.jpg'
  return '.txt'
}

function minute() {
  return new Date().toISOString().slice(0, 16) + 'Z'
}

function send(msg) {
  IPC.write(b4a.from(JSON.stringify(msg) + '\n'))
}
