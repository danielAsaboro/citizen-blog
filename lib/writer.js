// A member writing to the blog, with the prover passed in. Nothing here
// imports snarkjs, so it also runs in the iPad worklet, where WebAssembly is
// off and proofs are made somewhere that has it (a hidden WebView).
//
// `generate({ member, commitments, message, scope })` returns a Semaphore
// proof. citizen.js passes one that runs snarkjs in Node.

import ProtomuxWakeup from 'protomux-wakeup'
import crypto from 'hypercore-crypto'
import b4a from 'b4a'
import { CitizenBlog } from './blog.js'
import { attach, openDrive } from './evidence.js'
import { postId } from './view.js'
import { burnerScope, contentMessage, pseudonymScope } from './verify.js'
import { checkReport, checkVote, contentHash } from './report.js'

// The Hypercore key pair a pseudonym writes with. Derived from the member's
// secret, so the same pseudonym gets the same writer core on a new device,
// and the writer key says nothing about the commitment.
export function pseudonymKeyPair(member, groupId) {
  const seed = crypto.hash(b4a.from(`citizen-blog/writer/${groupId}/${member.export()}`))
  return crypto.keyPair(seed)
}

// - report() and vote() go out under the member's pseudonym, which builds reputation.
// - reportAnonymously() goes out under a burner key and a one-time nullifier,
//   unlinkable to the pseudonym or to other burner posts. No reputation.
//
// The pseudonym and every burner are separate Autobases on one Corestore.
// They share one wakeup protocol, so a single replicate() per connection
// carries all of them.
export class Writer {
  constructor(store, blog, member, wakeup, generate) {
    this.store = store
    this.blog = blog
    // The pseudonym's documents (lib/evidence.js). Its key is as linkable as the pseudonym.
    this.drive = openDrive(store.namespace('pseudonym-evidence'))
    this.member = member
    this.wakeup = wakeup
    this.generate = generate
    this.burners = []
    this.drives = []
  }

  static async open(store, bootstrap, member, { generate }) {
    const groupId = b4a.toString(bootstrap, 'hex')
    const wakeup = new ProtomuxWakeup()
    const blog = new CitizenBlog(store.namespace('pseudonym'), {
      bootstrap,
      keyPair: pseudonymKeyPair(member, groupId),
      wakeup
    })
    await blog.ready()
    return new this(store, blog, member, wakeup, generate)
  }

  replicate(isInitiator, opts) {
    const stream = this.store.replicate(isInitiator, opts)
    this.wakeup.addStream(stream)
    return stream
  }

  // Claims may carry `source.file` (bytes). It is written to the author's
  // drive and replaced by a { sha256, drive, path } pointer before posting.
  async report(body) {
    body = await withEvidence(body, this.drive)
    const err = checkReport(body)
    if (err) throw new Error(err)
    const hash = contentHash(body)
    const auth = await this._provePseudonym(hash)
    await this.blog.base.append({ type: 'report', body, auth }, { optimistic: true })
    return postId(this.blog.base.local.key, hash)
  }

  async vote(post, stance, note, { at } = {}) {
    const body = { post, stance, ...(note ? { note } : {}), ...(at ? { at } : {}) }
    const err = checkVote(body)
    if (err) throw new Error(err)
    const auth = await this._provePseudonym(contentHash(body))
    await this.blog.base.append({ type: 'vote', body, auth }, { optimistic: true })
  }

  // Each burner post writes from its own throwaway core. Keep the returned
  // blog open and replicating until a peer has the post, then close it.
  async reportAnonymously(body, { slot = 0 } = {}) {
    const date = await this.blog.day()
    if (!date) throw new Error('the editors have not set a day yet')

    const ns = 'burner-' + b4a.toString(crypto.randomBytes(16), 'hex')
    // Its own drive too, so the drive key can't link this post to any other.
    const drive = openDrive(this.store.namespace(ns + '-evidence'))
    this.drives.push(drive)
    body = await withEvidence(body, drive)
    const err = checkReport(body)
    if (err) throw new Error(err)

    const burner = new CitizenBlog(this.store.namespace(ns), {
      bootstrap: this.blog.key,
      keyPair: crypto.keyPair(),
      wakeup: this.wakeup
    })
    await burner.ready()
    this.burners.push(burner)

    const postKey = burner.base.local.key
    const hash = contentHash(body)
    const groupId = this.blog.groupId
    const proof = await this.generate({
      member: this.member,
      commitments: await this._commitments(),
      message: contentMessage(postKey, hash),
      scope: burnerScope(groupId, date, slot)
    })

    const auth = { mode: 'burner', version: 1, groupId, date, slot, proof }
    await burner.base.append({ type: 'report', body, auth }, { optimistic: true })
    return { id: postId(postKey, hash), burner }
  }

  async close() {
    for (const d of this.drives) await d.close()
    await this.drive.close()
    for (const b of this.burners) await b.close()
    await this.blog.close()
    this.wakeup.destroy()
  }

  async _provePseudonym(hash) {
    const groupId = this.blog.groupId
    const proof = await this.generate({
      member: this.member,
      commitments: await this._commitments(),
      message: contentMessage(this.blog.base.local.key, hash),
      scope: pseudonymScope(groupId)
    })
    return { mode: 'pseudonym', groupId, proof }
  }

  async _commitments() {
    await this.blog.update()
    const members = await this.blog.members()
    if (!members.includes(this.member.commitment.toString())) throw new Error('not a member of this blog yet')
    return members
  }
}

async function withEvidence(body, drive) {
  if (!body || !Array.isArray(body.claims) || !body.claims.some((c) => c.source && c.source.file)) return body
  const claims = []
  for (const claim of body.claims) {
    const { file, label, ...rest } = claim.source || {}
    claims.push(file ? { ...claim, source: { ...rest, ...(await attach(drive, file, { label })) } } : claim)
  }
  return { ...body, claims }
}
