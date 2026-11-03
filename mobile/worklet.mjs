/* global Bare, BareKit */
// The peer. It runs in a Bare worklet on the iPad, in its own thread, and
// talks to the React Native screen over IPC, one JSON message per line.
// It is the same lib/ the CLI and the tests use.
import 'bare-node-runtime/global'
import fs from 'bare-fs'
import Corestore from 'corestore'
import Hyperswarm from 'hyperswarm'
import b4a from 'b4a'
import * as snarkjs from 'snarkjs'
import { createMember } from '@testigo/authorship'
import { Citizen } from '../lib/blog.js'
import wasm from './artifacts/semaphore-16.wasm' with { type: 'binary' }
import zkey from './artifacts/semaphore-16.zkey' with { type: 'binary' }

const { IPC } = BareKit
const [documents, joinKey] = Bare.argv
const root = decodeURIComponent(documents.replace(/^file:\/\//, '')).replace(/\/$/, '') + '/citizen-blog'
fs.mkdirSync(root, { recursive: true })

// snarkjs proves on worker threads, which Bare's web-worker shim can't start.
// Cache a single-threaded curve where snarkjs looks for one first.
globalThis.curve_bn128 = await snarkjs.curves.getCurveFromName('bn128', { singleThread: true })

const artifacts = { wasm: `${root}/semaphore-16.wasm`, zkey: `${root}/semaphore-16.zkey` }
if (!fs.existsSync(artifacts.zkey)) {
  fs.writeFileSync(artifacts.wasm, wasm)
  fs.writeFileSync(artifacts.zkey, zkey)
}

const member = loadMember()
send({ event: 'identity', commitment: member.commitment.toString() })

const store = new Corestore(`${root}/store`)
const swarm = new Hyperswarm()
let citizen = null
let peers = 0

if (joinKey) await join(joinKey)

const commands = {
  join: ({ key }) => join(key),
  async report({ politician, name, title, text, kind, amount, currency, url }) {
    const body = {
      politician: { slug: slugify(politician), name: name || politician },
      title,
      text: text || '',
      claims: [{ kind, amount: Math.round(Number(amount) * 100), currency, date: today(), source: { url } }]
    }
    const id = await citizen.report(body)
    await sendState()
    return id
  },
  async vote({ post, stance }) {
    await citizen.vote(post, stance)
    await sendState()
  }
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
  if (citizen) return
  citizen = await Citizen.open(store, b4a.from(key, 'hex'), member, { artifacts })
  citizen.blog.base.on('update', sendState)

  swarm.on('connection', (conn) => {
    peers++
    citizen.replicate(conn)
    conn.on('close', () => {
      peers--
      sendState()
    })
    sendState()
  })

  send({ event: 'joined', key })
  await sendState()
  await swarm.join(citizen.blog.discoveryKey).flushed()
}

let pending = null
function sendState() {
  // Coalesce bursts of Autobase updates into one read.
  if (!pending) pending = readState().finally(() => (pending = null))
  return pending
}

async function readState() {
  if (!citizen) return
  const blog = citizen.blog
  const members = await blog.members()
  const feed = (await blog.feed({ limit: 30 })).filter(Boolean)
  const slugs = [...new Set(feed.map((p) => p.body.politician.slug))]
  const politicians = []
  for (const slug of slugs) politicians.push(await blog.politician(slug))
  send({
    event: 'state',
    state: {
      member: members.includes(member.commitment.toString()),
      members: members.length,
      day: await blog.day(),
      peers,
      feed,
      politicians
    }
  })
}

function loadMember() {
  const file = `${root}/identity.txt`
  if (fs.existsSync(file)) return createMember(fs.readFileSync(file, 'utf-8').trim())
  const m = createMember()
  fs.writeFileSync(file, m.export())
  return m
}

function send(msg) {
  IPC.write(b4a.from(JSON.stringify(msg) + '\n'))
}

function slugify(name) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 64)
}

function today() {
  return new Date().toISOString().slice(0, 10)
}
