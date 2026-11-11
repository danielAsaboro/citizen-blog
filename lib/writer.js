// A member writing to the blog, with the prover passed in. Nothing here
// imports snarkjs, so it also runs in the iPad worklet, where WebAssembly is
// off and proofs are made somewhere that has it (a hidden WebView).
//
// `generate({ member, merkleProof, message, scope })` returns a Semaphore
// proof. The Merkle proof comes from the tree stored in the view. citizen.js passes one that runs snarkjs in Node.
//
// `submit({ op, store })` hands a finished op to a seeder (lib/submit.js) and
// `outbox()` makes the throwaway store that goes with it. With both, this
// device writes nothing to the network itself: it holds no writer core, so
// there is nothing of its own to serve, announce or fingerprint. Without
// them, pseudonym posts fall back to the member's own writer core, which is
// fine for someone who doesn't need to hide (the command line, tests) and
// wrong for anyone who does. Anonymous posts are never written directly.

import ProtomuxWakeup from 'protomux-wakeup'
import crypto from 'hypercore-crypto'
import b4a from 'b4a'
import { CitizenBlog } from './blog.js'
import { attach, openDrive } from './evidence.js'
import { postId } from './view.js'
import { burnerScope, contentMessage, pseudonymScope } from './verify.js'
import { checkReport, checkVote, contentHash } from './report.js'

export const MIN_GROUP = 5

// The Hypercore key pair a pseudonym writes with when it writes directly.
// Derived from the member's secret, so the same pseudonym gets the same
// writer core on a new device, and the writer key says nothing about the
// commitment.
export function pseudonymKeyPair(member, groupId) {
  const seed = crypto.hash(b4a.from(`citizen-blog/writer/${groupId}/${member.export()}`))
  return crypto.keyPair(seed)
}

// - report() and vote() go out under the member's pseudonym, which builds reputation.
// - reportAnonymously() goes out under a one-time nullifier, unlinkable to
//   the pseudonym or to other anonymous posts. No reputation.
export class Writer {
  constructor(store, blog, member, wakeup, generate, submit, outbox, minGroup = MIN_GROUP) {
    this.store = store
    this.blog = blog
    this.member = member
    this.wakeup = wakeup
    this.generate = generate
    this.submit = submit
    this.outbox = outbox
    this.minGroup = minGroup
    // Only used when writing directly: the pseudonym's documents
    // (lib/evidence.js). Its key is as linkable as the pseudonym.
    this.drive = submit ? null : openDrive(store.namespace('pseudonym-evidence'))
  }

  // minGroup: reportAnonymously() refuses below this many members unless told
  //   allowSmallGroup. A proof hides its author among the members and no further.
  static async open(store, bootstrap, member, { generate, submit = null, outbox = null, minGroup = MIN_GROUP } = {}) {
    if (submit && !outbox) throw new Error('submit needs an outbox')
    const groupId = b4a.toString(bootstrap, 'hex')
    const wakeup = new ProtomuxWakeup()
    // A submitting member opens the blog exactly as a reader does: same
    // namespace, random local key that is never written to.
    const blog = submit
      ? new CitizenBlog(store.namespace('reader'), { bootstrap, wakeup })
      : new CitizenBlog(store.namespace('pseudonym'), { bootstrap, keyPair: pseudonymKeyPair(member, groupId), wakeup })
    await blog.ready()
    return new this(store, blog, member, wakeup, generate, submit, outbox, minGroup)
  }

  replicate(isInitiator, opts) {
    const stream = this.store.replicate(isInitiator, opts)
    this.wakeup.addStream(stream)
    return stream
  }

  // Claims may carry `source.file` (bytes). It is written to a drive and
  // replaced by a { sha256, drive, path } pointer before posting.
  async report(body) {
    if (this.submit) return (await this._submit('report', body, (key, hash) => this._provePseudonym(hash, key))).id

    body = await withEvidence(body, () => this.drive)
    const err = checkReport(body)
    if (err) throw new Error(err)
    const hash = contentHash(body)
    const auth = await this._provePseudonym(hash)
    await this.blog.base.append({ type: 'report', body, auth }, { optimistic: true })
    return postId(this.blog.base.local.key, hash)
  }

  async vote(post, stance, note, { at } = {}) {
    // A submitted vote carries no time from this device's clock; the seeder stamps it
    const body = { post, stance, ...(note ? { note } : {}), ...(at && !this.submit ? { at } : {}) }
    if (this.submit) return void (await this._submit('vote', body, (key, hash) => this._provePseudonym(hash, key)))

    const err = checkVote(body)
    if (err) throw new Error(err)
    const auth = await this._provePseudonym(contentHash(body))
    await this.blog.base.append({ type: 'vote', body, auth }, { optimistic: true })
  }

  // Always handed to a seeder. Resolves once the seeder holds the post and
  // its documents; it lists the post a little later, on its own schedule.
  async reportAnonymously(body, { slot = 0, allowSmallGroup = false } = {}) {
    if (!this.submit) throw new Error('anonymous posts go through a seeder: open the writer with submit and outbox')
    await this.blog.update()
    const members = await this.blog.memberCount()
    if (members < this.minGroup && !allowSmallGroup) {
      const err = new Error(`Only ${members} ${members === 1 ? 'member is' : 'members are'} in this blog. An anonymous post from so few is easy to trace back.`)
      err.code = 'SMALL_GROUP'
      throw err
    }
    const date = await this.blog.day()
    if (!date) throw new Error('the editors have not set a day yet')
    const groupId = this.blog.groupId

    return this._submit('report', body, async (key, hash) => {
      const proof = await this.generate({
        member: this.member,
        merkleProof: await this._merkleProof(),
        message: contentMessage(key, hash),
        scope: burnerScope(groupId, date, slot)
      })
      return { mode: 'burner', version: 1, groupId, date, slot, proof }
    })
  }

  // One op, one throwaway store, one connection. The store has its own
  // primary key, so a document drive in it links to nothing else, and it is
  // deleted whether or not the seeder took the op.
  async _submit(type, body, authFor) {
    const key = crypto.randomBytes(32)
    const box = await this.outbox()
    let drive = null
    try {
      if (type === 'report') body = await withEvidence(body, () => (drive = drive || openDrive(box.store)))
      const err = type === 'report' ? checkReport(body) : checkVote(body)
      if (err) throw new Error(err)
      const hash = contentHash(body)
      const auth = await authFor(key, hash)
      const op = { type, body, auth, as: b4a.toString(key, 'hex') }
      const res = await this.submit({ op, store: box.store })
      if (!res || !res.ok) throw new Error((res && res.reason) || 'the seeder refused it')
      return { id: postId(key, hash) }
    } finally {
      if (drive) await drive.close().catch(() => {})
      await box.close()
    }
  }

  async close() {
    if (this.drive) await this.drive.close()
    await this.blog.close()
    this.wakeup.destroy()
  }

  async _provePseudonym(hash, key = this.blog.base.local.key) {
    const groupId = this.blog.groupId
    const proof = await this.generate({
      member: this.member,
      merkleProof: await this._merkleProof(),
      message: contentMessage(key, hash),
      scope: pseudonymScope(groupId)
    })
    return { mode: 'pseudonym', groupId, proof }
  }

  async _merkleProof() {
    await this.blog.update()
    const proof = await this.blog.proofFor(this.member.commitment.toString())
    if (!proof) throw new Error('not a member of this blog yet')
    return proof
  }
}

async function withEvidence(body, getDrive) {
  if (!body || !Array.isArray(body.claims) || !body.claims.some((c) => c.source && c.source.file)) return body
  const claims = []
  for (const claim of body.claims) {
    const { file, label, ...rest } = claim.source || {}
    claims.push(file ? { ...claim, source: { ...rest, ...(await attach(getDrive(), file, { label })) } } : claim)
  }
  return { ...body, claims }
}
