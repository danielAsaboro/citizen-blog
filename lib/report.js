// What a report about public money looks like, and how its claims add up.
//
// A report names one politician and lists claims: an asset, a contract, a
// budget line, a donation or an expense, each with an amount and a source.
// Amounts are whole minor units (kobo, cents) so totals never drift.

import crypto from 'hypercore-crypto'
import b4a from 'b4a'

export const CLAIM_KINDS = ['asset', 'contract', 'budget', 'donation', 'expense']

const SLUG = /^[a-z0-9-]{1,64}$/
const CURRENCY = /^[A-Z]{3}$/
const DATE = /^\d{4}-\d{2}-\d{2}$/
const HEX64 = /^[0-9a-f]{64}$/
// Minutes only, so a post's time narrows down its author no more than it has to.
const TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z$/

// Returns an error message, or null when the report is valid.
export function checkReport(body) {
  if (!body || typeof body !== 'object') return 'report must be an object'
  const { politician, title, text, claims } = body

  if (!politician || !SLUG.test(politician.slug || '')) return 'politician.slug must be lowercase letters, digits and dashes'
  if (!isText(politician.name, 120)) return 'politician.name is required'
  if (!isText(title, 200)) return 'title is required, up to 200 characters'
  if (text !== undefined && !isText(text, 20000, true)) return 'text is up to 20,000 characters'
  if (!Array.isArray(claims) || claims.length > 50) return 'claims must be a list of up to 50'
  if (body.postedAt !== undefined && !TIME.test(body.postedAt)) return 'postedAt must be an ISO time to the minute'

  for (const claim of claims) {
    if (!CLAIM_KINDS.includes(claim.kind)) return `claim kind must be one of ${CLAIM_KINDS.join(', ')}`
    if (!Number.isSafeInteger(claim.amount) || claim.amount < 0) return 'claim amount must be a whole number of minor units'
    if (!CURRENCY.test(claim.currency || '')) return 'claim currency must be a 3 letter code like NGN'
    if (!DATE.test(claim.date || '')) return 'claim date must be YYYY-MM-DD'
    // A source is the SHA-256 of the document (a contract PDF, a gazette page),
    // so anyone holding the file can check it is the one cited, or a public
    // https link when the document is already online.
    const { source } = claim
    const hasHash = source && HEX64.test(source.sha256 || '')
    const hasUrl = source && /^https:\/\/\S{3,500}$/.test(source.url || '')
    if (!hasHash && !hasUrl) return 'claim source needs the sha256 of the document or an https link'
    // A copy in a Hyperdrive (lib/evidence.js) is stored under its own hash.
    if (source.drive !== undefined) {
      if (!hasHash || !HEX64.test(source.drive) || source.path !== '/evidence/' + source.sha256) return 'claim source drive needs its sha256 and path /evidence/<sha256>'
    }
  }

  return null
}

export function checkVote(body) {
  if (!body || typeof body !== 'object') return 'vote must be an object'
  if (typeof body.post !== 'string' || !/^[0-9a-f]{64}$/.test(body.post)) return 'vote.post must be a post id'
  if (body.stance !== 'confirm' && body.stance !== 'dispute') return 'vote.stance must be confirm or dispute'
  if (body.note !== undefined && !isText(body.note, 2000, true)) return 'vote.note is up to 2,000 characters'
  if (body.at !== undefined && !TIME.test(body.at)) return 'vote.at must be an ISO time to the minute'
  return null
}

// Hash of the body with keys in a fixed order, so every peer gets the same id.
export function contentHash(body) {
  return crypto.hash(b4a.from(canonical(body)))
}

export function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']'
  if (value && typeof value === 'object') {
    const keys = Object.keys(value).filter((k) => value[k] !== undefined).sort()
    return '{' + keys.map((k) => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}'
  }
  return JSON.stringify(value)
}

// totals[currency][kind] += sign * amount
export function addClaims(totals, claims, sign = 1) {
  for (const { kind, amount, currency } of claims) {
    const byKind = (totals[currency] = totals[currency] || {})
    byKind[kind] = (byKind[kind] || 0) + sign * amount
  }
  return totals
}

function isText(value, max, allowEmpty = false) {
  return typeof value === 'string' && (allowEmpty || value.trim().length > 0) && value.length <= max
}
