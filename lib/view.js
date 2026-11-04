// The Autobase view: a Hyperbee every peer builds from the same log.
//
// Two kinds of writer append to the log:
//
// - Editors are real Autobase writers. They vet members face to face, publish
//   the member list, and tick the day. They cannot post as anyone.
// - Citizens are never added as writers. They append optimistic blocks, and
//   apply only acks a block (host.ackWriter) when its Semaphore proof checks
//   out. A block that fails is dropped by every peer, and Autobase undoes
//   whatever apply wrote for it.
//
// Keys in the view:
//   meta/day                 the editors' current day, YYYY-MM-DD
//   meta/name                the blog's name, set by an editor
//   meta/seeders             editors' Hyperswarm public keys, for direct DHT dials
//   meta/count               number of accepted posts
//   group/members            vetted commitments, in order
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
import { verifyPseudonym, verifyBurner, rootOf } from './verify.js'
import { checkReport, checkVote, contentHash, addClaims } from './report.js'
import { tallyVote } from './reputation.js'

export const BURNER_DAILY_LIMIT = 3
export const PSEUDONYM_DAILY_LIMIT = 20
// A proof made just before a new member joined still uses the old root.
const KEEP_ROOTS = 8

const EDITOR_OPS = new Set(['add-member', 'remove-member', 'day', 'name', 'seeder', 'add-editor'])
const MAX_SEEDERS = 8

export function openView(store) {
  return new Hyperbee(store.get('view'), { extension: false, keyEncoding: 'utf-8', valueEncoding: 'json' })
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

      const accepted = await applyCitizen(view, op, node.from.key, getGroupId())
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

  const members = await value(view, 'group/members', [])
  let roots = await value(view, 'group/roots', [])

  if (op.type === 'add-member') {
    if (members.includes(op.commitment)) return
    members.push(op.commitment)
    roots = [...roots, rootOf(members)].slice(-KEEP_ROOTS)
  } else {
    const i = members.indexOf(op.commitment)
    if (i === -1) return
    members.splice(i, 1)
    // Retire every old root, so a removed member (or whoever took their
    // phone) can't keep proving against a tree that still has them in it.
    roots = members.length ? [rootOf(members)] : []
  }

  await view.put('group/members', members)
  await view.put('group/roots', roots)
}

async function applyCitizen(view, op, writerKey, groupId) {
  if (op.type === 'report') return applyReport(view, op, writerKey, groupId)
  if (op.type === 'vote') return applyVote(view, op, writerKey, groupId)
  return false
}

async function applyReport(view, { body, auth }, writerKey, groupId) {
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

async function applyVote(view, { body, auth }, writerKey, groupId) {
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
  await view.put(`vote/${post.id}/${voter}`, { stance: body.stance, weight, note: body.note || '', at: body.at || null })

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
