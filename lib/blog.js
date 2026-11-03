// The blog itself: an Autobase plus the read and write calls the app needs.
//
// const blog = new CitizenBlog(store)                 // an editor starts a blog
// const blog = new CitizenBlog(store, { bootstrap })  // anyone opens it to read
// const me = await Citizen.open(store, bootstrap, member)  // a vetted member writes

import Autobase from 'autobase'
import ReadyResource from 'ready-resource'
import ProtomuxWakeup from 'protomux-wakeup'
import crypto from 'hypercore-crypto'
import b4a from 'b4a'
import { createGroup, createPostKey, prove, today } from '@testigo/authorship'
import { openView, createApply, postId } from './view.js'
import { provePseudonym, pseudonymKeyPair } from './pseudonym.js'
import { checkReport, checkVote, contentHash } from './report.js'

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

  async setDay(date = today()) {
    await this.base.append({ type: 'day', date })
  }

  async addEditor(key) {
    await this.base.append({ type: 'add-editor', key: b4a.toString(key, 'hex') })
  }

  // Reads.

  async members() {
    return this._value('group/members', [])
  }

  async day() {
    return this._value('meta/day', null)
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

// A vetted member. Holds their Semaphore identity and two ways to write:
//
// - report() and vote() go out under the member's pseudonym, which builds reputation.
// - reportAnonymously() goes out under a burner key and a one-time nullifier,
//   unlinkable to the pseudonym or to other burner posts. No reputation.
//
// The pseudonym and every burner are separate Autobases on one Corestore.
// They share one wakeup protocol, so a single replicate() per connection
// carries all of them.
export class Citizen {
  constructor(store, blog, member, wakeup, artifacts) {
    this.store = store
    this.blog = blog
    this.member = member
    this.wakeup = wakeup
    this.artifacts = artifacts
    this.burners = []
  }

  // `artifacts` is { wasm, zkey }: paths to the Semaphore circuit. Leave it
  // out to use the copy in @testigo/authorship.
  static async open(store, bootstrap, member, { artifacts } = {}) {
    const groupId = b4a.toString(bootstrap, 'hex')
    const keyPair = pseudonymKeyPair(member, groupId)
    const wakeup = new ProtomuxWakeup()
    const blog = new CitizenBlog(store.namespace('pseudonym'), { bootstrap, keyPair, wakeup })
    await blog.ready()
    return new Citizen(store, blog, member, wakeup, artifacts)
  }

  replicate(isInitiator, opts) {
    const stream = this.store.replicate(isInitiator, opts)
    this.wakeup.addStream(stream)
    return stream
  }

  async report(body) {
    const err = checkReport(body)
    if (err) throw new Error(err)
    const hash = contentHash(body)
    const auth = await provePseudonym({ ...(await this._proofArgs(this.blog)), contentHash: hash })
    await this.blog.base.append({ type: 'report', body, auth }, { optimistic: true })
    return postId(this.blog.base.local.key, hash)
  }

  async vote(post, stance, note) {
    const body = note ? { post, stance, note } : { post, stance }
    const err = checkVote(body)
    if (err) throw new Error(err)
    const auth = await provePseudonym({ ...(await this._proofArgs(this.blog)), contentHash: contentHash(body) })
    await this.blog.base.append({ type: 'vote', body, auth }, { optimistic: true })
  }

  // Each burner post writes from its own throwaway core. Keep the returned
  // blog open and replicating until a peer has the post, then close it.
  async reportAnonymously(body, { slot = 0 } = {}) {
    const err = checkReport(body)
    if (err) throw new Error(err)

    const date = await this.blog.day()
    if (!date) throw new Error('the editors have not set a day yet')

    const ns = 'burner-' + b4a.toString(crypto.randomBytes(16), 'hex')
    const burner = new CitizenBlog(this.store.namespace(ns), {
      bootstrap: this.blog.key,
      keyPair: createPostKey(),
      wakeup: this.wakeup
    })
    await burner.ready()
    this.burners.push(burner)

    const { member, group, groupId, artifacts } = await this._proofArgs(this.blog)
    const postKey = burner.base.local.key
    const hash = contentHash(body)
    const auth = await prove({ member, group, groupId, postKey, contentHash: hash, date, slot, artifacts })

    await burner.base.append({ type: 'report', body, auth: { mode: 'burner', ...auth } }, { optimistic: true })
    return { id: postId(postKey, hash), burner }
  }

  async close() {
    for (const b of this.burners) await b.close()
    await this.blog.close()
    this.wakeup.destroy()
  }

  async _proofArgs(blog) {
    await blog.update()
    const members = await blog.members()
    if (!members.includes(this.member.commitment.toString())) throw new Error('not a member of this blog yet')
    return {
      ...(this.artifacts ? { artifacts: this.artifacts } : {}),
      member: this.member,
      group: createGroup(members),
      groupId: blog.groupId,
      writerKey: blog.base.local.key
    }
  }
}
