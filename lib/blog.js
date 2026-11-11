// The blog itself: an Autobase plus the read and write calls the app needs.
// Writing as a member lives in citizen.js, which needs the Semaphore prover;
// this file doesn't, so it also runs where WebAssembly can't (an iPad).
//
// const blog = new CitizenBlog(store)                 // an editor starts a blog
// const blog = new CitizenBlog(store, { bootstrap })  // anyone opens it to read

import Autobase from 'autobase'
import ReadyResource from 'ready-resource'
import b4a from 'b4a'
import { openView, createApply } from './view.js'
import { leafProof, nodeKey } from './tree.js'

export class CitizenBlog extends ReadyResource {
  constructor(store, { bootstrap = null, keyPair = null, wakeup = null } = {}) {
    super()
    this.store = store
    this.base = new Autobase(store, bootstrap, {
      keyPair,
      wakeup,
      optimistic: true,
      valueEncoding: 'json',
      open: openView,
      apply: createApply(() => this.groupId)
    })
  }

  async _open() {
    await this.base.ready()
  }

  async _close() {
    await this.base.close()
  }

  get key() {
    return this.base.key
  }

  get discoveryKey() {
    return this.base.discoveryKey
  }

  // Proofs are scoped to this blog, so a pseudonym here means nothing anywhere else.
  get groupId() {
    return b4a.toString(this.base.key, 'hex')
  }

  get view() {
    return this.base.view
  }

  // Goes through Autobase, not the Corestore, so the stream also carries
  // wakeup hints. Without them peers never learn about citizens' writer
  // cores, because citizens are never added as writers.
  replicate(isInitiator, opts) {
    return this.base.replicate(isInitiator, opts)
  }

  async update() {
    await this.base.update()
  }

  // Editor calls. They only take effect when appended by an added writer.

  async addMember(commitment) {
    await this.base.append({ type: 'add-member', commitment: String(commitment) })
  }

  async removeMember(commitment) {
    await this.base.append({ type: 'remove-member', commitment: String(commitment) })
  }

  async setDay(date = new Date().toISOString().slice(0, 10)) {
    await this.base.append({ type: 'day', date })
  }

  async setName(name) {
    await this.base.append({ type: 'name', name: String(name) })
  }

  async addSeeder(swarmPublicKey) {
    await this.base.append({ type: 'seeder', key: b4a.toString(swarmPublicKey, 'hex') })
  }

  // A citizen's op, handed over by lib/submit.js. `at` is this seeder's
  // stamp for it. Needs a writer; the proof inside is what peers check.
  async relay(op, at = null) {
    await this.base.append({ type: op.type, body: op.body, auth: op.auth, as: op.as, ...(at ? { at } : {}) })
  }

  async addEditor(key) {
    await this.base.append({ type: 'add-editor', key: b4a.toString(key, 'hex') })
  }

  // Reads.

  // Members still in, by leaf order. Reads every leaf, so use isMember(),
  // memberCount() or proofFor() when that is all you need.
  async members() {
    const out = []
    for await (const { value } of this.view.createReadStream({ gte: nodeKey(0, 0), lt: 'tree/01/' })) {
      if (value !== '0') out.push(value)
    }
    return out
  }

  async isMember(commitment) {
    return (await this.view.get('group/index/' + commitment)) !== null
  }

  async memberCount() {
    return this._value('group/count', 0)
  }

  // A member's Merkle proof, straight from the stored tree: one read per level.
  async proofFor(commitment) {
    const node = await this.view.get('group/index/' + commitment)
    if (!node) return null
    return leafProof(this.view, node.value, await this._value('group/size', 0))
  }

  async day() {
    return this._value('meta/day', null)
  }

  async name() {
    return this._value('meta/name', null)
  }

  async seeders() {
    return (await this._value('meta/seeders', [])).map((k) => b4a.from(k, 'hex'))
  }

  async post(id) {
    return this._value('post/' + id, null)
  }

  async politician(slug) {
    return this._value('pol/' + slug, null)
  }

  async reputation(pseudonym) {
    return this._value('rep/' + pseudonym, { pseudonym, score: 0, posts: 0, votes: 0 })
  }

  async votes(id) {
    const out = []
    for await (const { key, value } of this.view.createReadStream({ gt: `vote/${id}/`, lt: `vote/${id}0` })) {
      out.push({ pseudonym: key.slice(key.lastIndexOf('/') + 1), ...value })
    }
    return out
  }

  // Newest first.
  async feed({ limit = 50, politician = null } = {}) {
    const prefix = politician ? `pol-post/${politician}/` : 'feed/'
    const out = []
    for await (const { value } of this.view.createReadStream({ gt: prefix, lt: prefix + '~', reverse: true, limit })) {
      out.push(await this.post(value))
    }
    return out
  }

  async _value(key, fallback) {
    const node = await this.view.get(key)
    return node ? node.value : fallback
  }
}
