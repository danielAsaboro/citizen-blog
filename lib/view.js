// The Autobase view: a Hyperbee every peer builds from the same log.
//
// Two kinds of writer append to the log:
//
// - Editors are real Autobase writers. They vet members face to face, publish
//   the member list, and tick the day. They cannot post as anyone.
// - Citizens are never added as writers. Their ops reach the log one of two
//   ways, and apply treats both the same: it accepts an op only when its
//   Semaphore proof checks out.
//     Relayed: the citizen hands the op to a seeder (lib/submit.js), which
//     appends it with `as`, 32 random bytes the proof covers in place of a
//     writer key. This is how a device that must stay hidden posts.
//     Direct: an optimistic block from the citizen's own core, acked
//     (host.ackWriter) when it passes. Dropped blocks are undone by Autobase.
//
// Keys in the view:
//   meta/day                 the editors' current day, YYYY-MM-DD
//   meta/name                the blog's name, set by an editor
//   meta/seeders             editors' Hyperswarm public keys, for direct DHT dials
//   meta/count               number of accepted posts
//   group/size, group/count  leaves ever added, members still in
//   group/index/<c>          leaf index of commitment c
//   tree/<level>/<index>     the group's Merkle tree, one node per key (lib/tree.js)
//   group/roots              Merkle roots proofs may use
//   nullifier/<n>            burner nullifiers already spent
//   rate/<pseudonym>/<day>   posts and votes a pseudonym made that day
//   post/<id>                a report with its score and status
//   feed/<seq>               post ids, oldest first
//   pol/<slug>               a politician's reported and confirmed totals
//   pol-post/<slug>/<seq>    that politician's post ids
//   rep/<pseudonym>          reputation, posts and votes
//   vote/<post>/<pseudonym>  one vote per pseudonym per post

import Hyperbee from 'hyperbee'
import crypto from 'hypercore-crypto'
import b4a from 'b4a'
import { verifyPseudonym, verifyBurner } from './verify.js'
import { insertLeaf, updateLeaf } from './tree.js'
import { checkReport, checkVote, contentHash, addClaims } from './report.js'
import { tallyVote } from './reputation.js'

export const BURNER_DAILY_LIMIT = 3
export const PSEUDONYM_DAILY_LIMIT = 20
// A proof made just before a new member joined still uses the old root.
const KEEP_ROOTS = 8

const EDITOR_OPS = new Set(['add-member', 'remove-member', 'day', 'name', 'seeder', 'add-editor'])
const MAX_SEEDERS = 8
const HEX64 = /^[0-9a-f]{64}$/
const TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z$/

// The Hyperbee extension stays on (the default): a fresh reader's cold read
// asks a peer that already has the view which blocks it will touch, and
// fetches them in one wave, two or three round trips instead of nine to fifteen.
export function openView(store) {
  return new Hyperbee(store.get('view'), { keyEncoding: 'utf-8', valueEncoding: 'json' })
}

export function postId(writerKey, hash) {
  return b4a.toString(crypto.hash(b4a.concat([writerKey, hash])), 'hex')
}

// getGroupId is a function because the blog's key is only known once the base is ready.
export function createApply(getGroupId) {
  return async function apply(nodes, view, host) {
    for (const node of nodes) {
      const op = node.value
      if (!op || typeof op !== 'object') continue

      if (EDITOR_OPS.has(op.type)) {
        // An optimistic block comes from someone who was never added. Ignore
        // anything it says about membership.
        if (!node.optimistic) await applyEditor(view, host, op)
        continue
      }

      // A relayed op names the key its proof is bound to. Who carried it
      // doesn't matter: the proof covers the key and the content.
      const writerKey = op.as === undefined ? node.from.key : relayedKey(op)
      if (!writerKey) continue
      const accepted = await applyCitizen(view, op, writerKey, getGroupId())
      if (accepted && node.optimistic) await host.ackWriter(node.from.key)
    }
  }
}

async function applyEditor(view, host, op) {
  if (op.type === 'day') {
    if (/^\d{4}-\d{2}-\d{2}$/.test(op.date || '')) await view.put('meta/day', op.date)
    return
  }

  if (op.type === 'name') {
    if (typeof op.name === 'string' && op.name.trim() && op.name.length <= 80) await view.put('meta/name', op.name.trim())
    return
  }

  // Peers dial these straight over HyperDHT (swarm.joinPeer), holepunching
  // through NATs, instead of waiting for the topic lookup to find them.
  if (op.type === 'seeder') {
    if (!/^[0-9a-f]{64}$/.test(op.key || '')) return
    const seeders = (await value(view, 'meta/seeders', [])).filter((k) => k !== op.key)
    await view.put('meta/seeders', [op.key, ...seeders].slice(0, MAX_SEEDERS))
    return
  }

  if (op.type === 'add-editor') {
    if (/^[0-9a-f]{64}$/.test(op.key || '')) await host.addWriter(b4a.from(op.key, 'hex'), { indexer: true })
    return
  }

  if (!/^\d+$/.test(op.commitment || '')) return

  // The tree lives in the view as flat nodes (lib/tree.js), so this touches
  // one leaf-to-root path. Membership is a point lookup, not a scan.
  const indexKey = 'group/index/' + op.commitment
  const size = await value(view, 'group/size', 0)
  const count = await value(view, 'group/count', 0)
  let roots = await value(view, 'group/roots', [])

  if (op.type === 'add-member') {
    if (await view.get(indexKey)) return
    const { index, root } = await insertLeaf(view, op.commitment, size)
    await view.put(indexKey, index)
    await view.put('group/size', size + 1)
    await view.put('group/count', count + 1)
    roots = [...roots, root].slice(-KEEP_ROOTS)
  } else {
    const node = await view.get(indexKey)
    if (!node) return
    // Semaphore removes by zeroing the leaf, which keeps every other index.
    const root = await updateLeaf(view, node.value, 0, size)
    await view.del(indexKey)
    await view.put('group/count', count - 1)
    // Retire every old root, so a removed member (or whoever took their
    // phone) can't keep proving against a tree that still has them in it.
    roots = count - 1 > 0 ? [root] : []
  }

  await view.put('group/roots', roots)
}

async function applyCitizen(view, op, writerKey, groupId) {
  if (op.type === 'report') return applyReport(view, op, writerKey, groupId)
  if (op.type === 'vote') return applyVote(view, op, writerKey, groupId)
  return false
}

async function applyReport(view, { body, auth, at }, writerKey, groupId) {
  if (checkReport(body)) return false

  const hash = contentHash(body)
  const id = postId(writerKey, hash)
  if (await view.get('post/' + id)) return false

  const author = await authorize(view, auth, writerKey, hash, groupId)
  if (!author.ok) return false

  await author.spend()

  const seq = await value(view, 'meta/count', 0)
  const slug = body.politician.slug

  await view.put('post/' + id, {
    id,
    seq,
    mode: auth.mode,
    author: author.pseudonym,
    body,
    // Stamped by the seeder that relayed it, to the hour
    at: TIME.test(at || '') ? at : null,
    score: 0,
    status: 'open',
    votes: 0
  })
  await view.put('meta/count', seq + 1)
  await view.put('feed/' + pad(seq), id)
  await view.put(`pol-post/${slug}/${pad(seq)}`, id)

  const pol = await value(view, 'pol/' + slug, { slug, name: body.politician.name, posts: 0, reported: {}, confirmed: {} })
  pol.posts++
  addClaims(pol.reported, body.claims)
  await view.put('pol/' + slug, pol)

  if (author.pseudonym) {
    const rep = await reputationOf(view, author.pseudonym)
    rep.posts++
    await view.put('rep/' + author.pseudonym, rep)
  }

  return true
}

async function applyVote(view, { body, auth, at }, writerKey, groupId) {
  if (checkVote(body)) return false
  // Burners can't vote: one member could otherwise vote three times a day.
  if (!auth || auth.mode !== 'pseudonym') return false

  const post = await value(view, 'post/' + body.post, null)
  if (!post) return false

  const author = await authorize(view, auth, writerKey, contentHash(body), groupId)
  if (!author.ok) return false

  const voter = author.pseudonym
  if (voter === post.author) return false
  if (await view.get(`vote/${post.id}/${voter}`)) return false
  await author.spend()

  const voterRep = await reputationOf(view, voter)
  const before = post.status
  const { score, status, weight, authorDelta } = tallyVote(post, body.stance, voterRep.score)

  post.score = score
  post.status = status
  post.votes++
  await view.put('post/' + post.id, post)
  await view.put(`vote/${post.id}/${voter}`, { stance: body.stance, weight, note: body.note || '', at: body.at || (TIME.test(at || '') ? at : null) })

  voterRep.votes++
  await view.put('rep/' + voter, voterRep)

  if (authorDelta && post.author) {
    const rep = await reputationOf(view, post.author)
    rep.score += authorDelta
    await view.put('rep/' + post.author, rep)
  }

  // Confirmed totals only count claims the community has backed.
  if (before !== status && (before === 'confirmed' || status === 'confirmed')) {
    const slug = post.body.politician.slug
    const pol = await value(view, 'pol/' + slug, null)
    addClaims(pol.confirmed, post.body.claims, status === 'confirmed' ? 1 : -1)
    await view.put('pol/' + slug, pol)
  }

  return true
}

function relayedKey(op) {
  return typeof op.as === 'string' && HEX64.test(op.as) ? b4a.from(op.as, 'hex') : null
}

// What apply would say to a relayed op, without writing anything. A seeder
// runs this before it spends a block of its own core on someone's op.
// Returns a reason, or null when the op would be accepted.
export async function precheck(view, op, groupId) {
  const key = relayedKey(op)
  if (!key) return 'missing post key'
  if (!op.auth || !op.auth.proof) return 'missing proof'

  if (op.type === 'report') {
    const err = checkReport(op.body)
    if (err) return err
    const hash = contentHash(op.body)
    if (await view.get('post/' + postId(key, hash))) return 'already posted'
    const author = await authorize(view, op.auth, key, hash, groupId)
    return author.ok ? null : author.reason || 'not allowed: wrong day, spent slot or over the limit'
  }

  if (op.type === 'vote') {
    const err = checkVote(op.body)
    if (err) return err
    if (op.auth.mode !== 'pseudonym') return 'votes need a pseudonym'
    const post = await value(view, 'post/' + op.body.post, null)
    if (!post) return 'no such post'
    const author = await authorize(view, op.auth, key, contentHash(op.body), groupId)
    if (!author.ok) return author.reason || 'not allowed'
    if (author.pseudonym === post.author) return 'that is your own post'
    if (await view.get(`vote/${post.id}/${author.pseudonym}`)) return 'already voted'
    return null
  }

  return 'unknown op'
}

// Checks the proof and the limits for either mode. Returns { ok, pseudonym, spend },
// and the caller calls spend() once it has accepted the op.
async function authorize(view, auth, writerKey, hash, groupId) {
  const roots = await value(view, 'group/roots', [])
  const day = await value(view, 'meta/day', null)

  if (auth && auth.mode === 'pseudonym') {
    const res = await verifyPseudonym(auth, { groupId, writerKey, contentHash: hash, roots })
    if (!res.ok) return res

    const rateKey = `rate/${res.pseudonym}/${day || 'none'}`
    const used = await value(view, rateKey, 0)
    if (used >= PSEUDONYM_DAILY_LIMIT) return { ok: false }

    return { ok: true, pseudonym: res.pseudonym, spend: () => view.put(rateKey, used + 1) }
  }

  if (auth && auth.mode === 'burner') {
    // The date is the author's claim. Pin it to the editors' day (or the day
    // before, for posts written offline), so nobody mints fresh slots by
    // claiming another day.
    if (!day || (auth.date !== day && auth.date !== previousDay(day))) return { ok: false }

    const nullifier = auth.proof && auth.proof.nullifier
    if (!nullifier || (await view.get('nullifier/' + nullifier))) return { ok: false }

    const res = await verifyBurner(auth, { groupId, writerKey, contentHash: hash, roots, limit: BURNER_DAILY_LIMIT })
    if (!res.ok) return res

    return { ok: true, pseudonym: null, spend: () => view.put('nullifier/' + nullifier, b4a.toString(writerKey, 'hex')) }
  }

  return { ok: false }
}

async function reputationOf(view, pseudonym) {
  return value(view, 'rep/' + pseudonym, { pseudonym, score: 0, posts: 0, votes: 0 })
}

async function value(view, key, fallback) {
  const node = await view.get(key)
  return node ? node.value : fallback
}

function previousDay(day) {
  return new Date(Date.parse(day + 'T00:00:00Z') - 86400000).toISOString().slice(0, 10)
}

export function pad(n) {
  return String(n).padStart(12, '0')
}
