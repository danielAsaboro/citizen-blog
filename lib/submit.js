// Handing a post to a seeder instead of writing it to the network yourself.
//
// A member's device never authors a core other peers can see. A core it wrote
// would be served first from its own address, on the same stream as the rest
// of its cores, and every Autobase entry records the tips its writer had
// seen, which is a fingerprint of that device's view. So the device sends one
// self-contained op to a seeder (an editor), and the seeder appends it:
//
//   { type, body, auth, as }
//
// `as` is 32 random bytes that stand where the writer core's key used to: the
// proof covers `as` and the content hash, so the seeder can't change a word
// or move the proof onto another post, and any peer checks it exactly as
// before (lib/view.js). The seeder is trusted for nothing but delivery.
//
// The stream replicates a throwaway Corestore that holds, at most, the
// documents the post cites. The seeder pulls those before it answers, so the
// device can delete its copy and go offline.
//
// `connect` decides how the device reaches the seeder. Today that is a
// one-off HyperDHT dial, which shows the seeder (and only the seeder) the
// device's address. The Tor transport replaces `connect` and nothing else.

import Protomux from 'protomux'
import Hyperbee from 'hyperbee'
import c from 'compact-encoding'
import b4a from 'b4a'
import { fetchEvidence } from './evidence.js'
import { precheck } from './view.js'

export const SUBMIT_PROTOCOL = 'citizen-blog/submit/v1'
const HOUR = 60 * 60_000

const result = {
  preencode(state, m) {
    c.bool.preencode(state, m.ok)
    c.string.preencode(state, m.reason || '')
  },
  encode(state, m) {
    c.bool.encode(state, m.ok)
    c.string.encode(state, m.reason || '')
  },
  decode(state) {
    const ok = c.bool.decode(state)
    const reason = c.string.decode(state)
    return { ok, reason: reason || null }
  }
}

// `stream` is what replicate() returned. Returns null if the channel is
// already open on it.
export function openSubmitChannel(stream, { onsubmit, onresult } = {}) {
  const mux = Protomux.from(stream.noiseStream || stream)
  const channel = mux.createChannel({ protocol: SUBMIT_PROTOCOL })
  if (channel === null) return null
  channel.submit = channel.addMessage({ encoding: c.json, onmessage: onsubmit })
  channel.result = channel.addMessage({ encoding: result, onmessage: onresult })
  channel.open()
  return channel
}

// The device's side. Returns the `submit` a Writer takes.
// connect() resolves to a duplex stream to a seeder: a raw socket (TCP, Tor)
// or an already encrypted one (a HyperDHT socket).
export function submitOver(connect, { timeout = 5 * 60_000 } = {}) {
  return async function submit({ op, store }) {
    const socket = await connect()
    let stream
    if (socket.noiseStream) {
      stream = store.replicate(socket)
    } else {
      // A raw socket has no Noise layer, so Corestore adds one. Its key pair
      // is fresh for this stream and tied to nothing.
      stream = store.replicate(true)
      socket.pipe(stream).pipe(socket)
    }
    try {
      return await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('the seeder did not answer in time')), timeout)
        const done = (err, res) => {
          clearTimeout(timer)
          if (err) reject(err)
          else resolve(res)
        }
        socket.on('error', done)
        stream.on('error', done)
        stream.on('close', () => done(new Error('the connection closed before the seeder answered')))
        const channel = openSubmitChannel(stream, { onresult: (res) => done(null, res) })
        channel.submit.send(op)
      })
    } finally {
      stream.destroy()
      if (socket !== stream) socket.destroy()
    }
  }
}

// The seeder's side: checks each op, keeps its documents, holds it, appends it.
//
// tick: ms. Ops are appended only on multiples of it and stamped with the
//   tick, to the hour at finest. The log replicates live, so without this the
//   moment an op appears is the moment its author was online.
// jitter: ms. A random extra hold on every op.
export class Submissions {
  constructor(blog, store, { tick = 0, jitter = 0, evidenceTimeout = 60_000 } = {}) {
    this.blog = blog
    this.store = store
    this.tick = tick
    this.jitter = jitter
    this.evidenceTimeout = evidenceTimeout
    // Held ops, in a local core nobody else has the key of, so a restart
    // loses nothing and leaks nothing.
    this.pending = new Hyperbee(store.get({ name: 'submissions/pending' }), { keyEncoding: 'utf-8', valueEncoding: 'json' })
    this.held = new Set() // post keys and burner nullifiers waiting to go out
    this.timers = new Set()
    this.closing = false
  }

  async ready() {
    await this.pending.ready()
    for await (const { key, value } of this.pending.createReadStream()) this._schedule(key, value)
  }

  // Call with the stream of every incoming connection.
  attach(stream) {
    const channel = openSubmitChannel(stream, {
      // Not returned: Protomux corks the stream until handlers settle, and
      // fetching the documents needs it flowing.
      onsubmit: (op) => {
        this._onsubmit(channel, op).catch((err) => ({ ok: false, reason: err.message })).then((res) => channel.result.send(res))
      }
    })
    return channel
  }

  async _onsubmit(channel, op) {
    if (!op || typeof op !== 'object') return { ok: false, reason: 'not an op' }
    // Only what peers check. Anything else a client adds is dropped here.
    op = { type: op.type, body: op.body, auth: op.auth, as: op.as }

    await this.blog.update()
    const reason = await precheck(this.blog.view, op, this.blog.groupId)
    if (reason) return { ok: false, reason }

    const nullifier = op.auth.mode === 'burner' ? 'n/' + op.auth.proof.nullifier : null
    if (this.held.has(op.as) || (nullifier && this.held.has(nullifier))) return { ok: false, reason: 'already sent' }
    this.held.add(op.as)
    if (nullifier) this.held.add(nullifier)

    try {
      // The author goes offline after this, so every cited document must be
      // here first. fetchEvidence checks each against the hash in the claim.
      for (const { source } of op.type === 'report' ? op.body.claims : []) {
        if (!source.drive) continue
        const bytes = await fetchEvidence(this.store.namespace('evidence'), source, { timeout: this.evidenceTimeout })
        if (!bytes) throw new Error('a cited document did not arrive')
      }
      const entry = { op, at: this._publishAt() }
      await this.pending.put(op.as, entry)
      this._schedule(op.as, entry)
    } catch (err) {
      this.held.delete(op.as)
      if (nullifier) this.held.delete(nullifier)
      throw err
    }
    return { ok: true, reason: null }
  }

  _publishAt() {
    let at = Date.now() + Math.random() * this.jitter
    if (this.tick) at = Math.ceil(at / this.tick) * this.tick
    return at
  }

  _schedule(id, { op, at }) {
    this.held.add(id)
    const publish = async () => {
      this.timers.delete(timer)
      if (this.closing) return
      // The time readers see: the hour, never the author's own clock
      const stamp = new Date(Math.floor((this.tick ? at : Date.now()) / HOUR) * HOUR).toISOString().slice(0, 16) + 'Z'
      await this.blog.relay(op, stamp)
      await this.pending.del(id)
      this.held.delete(id)
      if (op.auth.mode === 'burner') this.held.delete('n/' + op.auth.proof.nullifier)
    }
    const timer = setTimeout(() => publish().catch(() => {}), Math.max(0, at - Date.now()))
    this.timers.add(timer)
  }

  // Appends everything held, now. For tests and a clean shutdown.
  async flush() {
    for (const timer of this.timers) clearTimeout(timer)
    this.timers.clear()
    for await (const { key, value } of this.pending.createReadStream()) {
      await this.blog.relay(value.op, new Date(Math.floor(Date.now() / HOUR) * HOUR).toISOString().slice(0, 16) + 'Z')
      await this.pending.del(key)
    }
    this.held.clear()
  }

  async close() {
    this.closing = true
    for (const timer of this.timers) clearTimeout(timer)
    await this.pending.close()
  }
}
