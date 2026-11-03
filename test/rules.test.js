import test from 'brittle'
import { voteWeight, statusOf, tallyVote, MAX_WEIGHT } from '../lib/reputation.js'
import { checkReport, checkVote, contentHash, addClaims } from '../lib/report.js'
import { report } from './helpers.js'

test('vote weight grows with the log of reputation and is capped', (t) => {
  t.is(voteWeight(0), 1)
  t.is(voteWeight(-10), 1, 'bad reputation never goes below one vote')
  t.is(voteWeight(1), 2)
  t.is(voteWeight(3), 3)
  t.is(voteWeight(1_000_000), MAX_WEIGHT)
})

test('a post is confirmed or disputed past a threshold', (t) => {
  t.is(statusOf(0), 'open')
  t.is(statusOf(3), 'confirmed')
  t.is(statusOf(-3), 'disputed')

  const res = tallyVote({ score: 2, author: 'abc' }, 'confirm', 0)
  t.alike(res, { score: 3, status: 'confirmed', weight: 1, authorDelta: 1 })

  const burner = tallyVote({ score: 0, author: null }, 'dispute', 3)
  t.is(burner.authorDelta, 0, 'a burner post has no author to move')
  t.is(burner.score, -3)
})

test('reports are checked before anyone proves anything', (t) => {
  t.is(checkReport(report()), null)
  t.ok(checkReport(report({ politician: { slug: 'Bad Slug', name: 'x' } })))
  t.ok(checkReport(report({ claims: [{ ...report().claims[0], amount: 1.5 }] })), 'no fractional amounts')
  t.ok(checkReport(report({ claims: [{ ...report().claims[0], source: {} }] })), 'a claim needs a source hash')
  t.ok(checkVote({ post: 'x', stance: 'confirm' }))
  t.is(checkVote({ post: 'f'.repeat(64), stance: 'dispute' }), null)
})

test('content hash ignores key order', (t) => {
  t.alike(contentHash({ a: 1, b: [1, { c: 2, d: 3 }] }), contentHash({ b: [1, { d: 3, c: 2 }], a: 1 }))
})

test('claims add up per currency and kind', (t) => {
  const totals = addClaims({}, [
    { kind: 'contract', amount: 5, currency: 'NGN' },
    { kind: 'contract', amount: 7, currency: 'NGN' },
    { kind: 'asset', amount: 1, currency: 'USD' }
  ])
  t.alike(totals, { NGN: { contract: 12 }, USD: { asset: 1 } })
  addClaims(totals, [{ kind: 'contract', amount: 12, currency: 'NGN' }], -1)
  t.is(totals.NGN.contract, 0)
})
