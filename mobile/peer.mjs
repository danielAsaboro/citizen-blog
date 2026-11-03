/* global Bare, BareKit */
// The peer. It runs in a Bare worklet on the iPad, in its own thread, and
// talks to the React Native screen over IPC, one JSON message per line.
//
// It reads and seeds the blog, checking every proof itself with the same
// lib/ the Mac uses. It can't post or vote yet: making a proof needs snarkjs,
// which needs WebAssembly, and iOS runs Bare without it.
import 'bare-encoding/global'
import fs from 'bare-fs'
import Corestore from 'corestore'
import Hyperswarm from 'hyperswarm'
import b4a from 'b4a'
import { CitizenBlog } from '../lib/blog.js'

const { IPC } = BareKit
const [documents, joinKey] = Bare.argv
const root = decodeURIComponent(documents.replace(/^file:\/\//, '')).replace(/\/$/, '') + '/citizen-blog'
fs.mkdirSync(root, { recursive: true })

const store = new Corestore(`${root}/store`)
const swarm = new Hyperswarm()
let blog = null
let peers = 0
let pending = null

send({ event: 'ready' })
if (joinKey) await join(joinKey)

const commands = {
  join: ({ key }) => join(key)
}

let buffered = ''
IPC.on('data', async (data) => {
  buffered += b4a.toString(data)
  let nl
  while ((nl = buffered.indexOf('\n')) !== -1) {
    const { id, cmd, args } = JSON.parse(buffered.slice(0, nl))
    buffered = buffered.slice(nl + 1)
    try {
      send({ id, ok: true, result: (await commands[cmd](args || {})) ?? null })
    } catch (err) {
      send({ id, ok: false, error: err.message })
    }
  }
})

async function join(key) {
  if (blog) return
  blog = new CitizenBlog(store, { bootstrap: b4a.from(key, 'hex') })
  await blog.ready()
  blog.base.on('update', sendState)

  swarm.on('connection', (conn) => {
    peers++
    blog.replicate(conn)
    conn.on('close', () => {
      peers--
      sendState()
    })
    sendState()
  })

  send({ event: 'joined', key })
  await sendState()
  await swarm.join(blog.discoveryKey).flushed()
}

function sendState() {
  // Coalesce bursts of Autobase updates into one read.
  if (!pending) pending = readState().finally(() => (pending = null))
  return pending
}

async function readState() {
  if (!blog) return
  const feed = (await blog.feed({ limit: 30 })).filter(Boolean)
  const slugs = [...new Set(feed.map((p) => p.body.politician.slug))]
  const politicians = []
  for (const slug of slugs) politicians.push(await blog.politician(slug))
  send({
    event: 'state',
    state: { members: (await blog.members()).length, day: await blog.day(), peers, feed, politicians }
  })
}

function send(msg) {
  IPC.write(b4a.from(JSON.stringify(msg) + '\n'))
}
