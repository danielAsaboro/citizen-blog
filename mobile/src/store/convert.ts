// Pure helpers: peer records into the shapes the screens draw, a draft into a
// post body, and worklet errors into sentences.
import type { Claim, Draft, Politician, Report } from '../data/types'
import type { PeerPolitician, PeerPost } from './feed'

export function toReport(p: PeerPost): Report {
  return {
    id: p.id,
    seq: p.seq,
    mode: p.mode,
    author: p.author,
    politician: p.body.politician.slug,
    title: p.body.title,
    text: p.body.text ?? '',
    claims: p.body.claims.map((cl) => ({
      kind: cl.kind as Claim['kind'],
      amount: cl.amount,
      currency: cl.currency as Claim['currency'],
      date: cl.date,
      source: { ...cl.source, label: cl.source.label || (cl.source.url ? cl.source.url.replace(/^https:\/\//, '') : `Document ${cl.source.sha256?.slice(0, 8)}`) }
    })),
    score: p.score,
    status: p.status,
    votes: p.voteList
      .map((v) => ({ pseudonym: v.pseudonym, stance: v.stance, weight: v.weight, note: v.note, at: v.at ? v.at.replace(/Z$/, ':00Z') : '' }))
      .sort((a, b) => b.at.localeCompare(a.at)),
    // Posts handed to a seeder carry its hour stamp (`at`), not the author's clock
    postedAt: (p.body.postedAt || p.at || '').replace(/Z$/, ':00Z')
  }
}

// Totals in naira only; other currencies are kept by the view but not drawn yet.
export function toPoliticians(politicians: PeerPolitician[], feed: PeerPost[]): Politician[] {
  const offices = new Map<string, string>()
  for (const p of feed) if (p.body.politician.office) offices.set(p.body.politician.slug, p.body.politician.office)
  const sum = (byKind: Record<string, number> = {}) => Object.values(byKind).reduce((a, b) => a + b, 0)
  return politicians.map((p) => ({
    slug: p.slug,
    name: p.name,
    office: offices.get(p.slug) ?? '',
    initials: p.name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase(),
    posts: p.posts,
    reported: sum(p.reported.NGN),
    confirmed: Math.max(0, sum(p.confirmed.NGN))
  }))
}

export function politicianOf(politicians: Politician[], slug: string) {
  return politicians.find((p) => p.slug === slug)
}

// The name a report row shows: a string, so a memoised row compares it by value
export const politicianNameOf = (politicians: Politician[], slug: string) => politicianOf(politicians, slug)?.name ?? ''

export function toPostBody(draft: Draft) {
  const amount = Math.round(Number(draft.amount.replace(/[^0-9.]/g, '')) * 100)
  const name = draft.politician?.name ?? draft.newPolitician.split(',')[0].trim()
  const office = draft.politician?.office ?? draft.newPolitician.split(',').slice(1).join(',').trim()
  const slug = draft.politician?.slug ?? slugOf(name)
  const url = draft.source.trim()
  return {
    politician: { slug, name, ...(office ? { office } : {}) },
    title: draft.title.trim(),
    ...(draft.text.trim() ? { text: draft.text.trim() } : {}),
    claims: [{ kind: draft.kind, amount, currency: 'NGN', date: draft.date, source: { url, label: url.replace(/^https:\/\//, '') } }]
  }
}

function slugOf(name: string) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 64) || 'unnamed'
}

export const isBlogKey = (key: string) => /^[0-9a-f]{64}$/.test(key)

export const NOT_A_KEY = 'That isn’t a blog key. A key is 64 letters and numbers, from a link or a QR code an editor shares.'
export const NO_PEERS = 'No peers are connected, so the post stayed on this device. It will send when one connects.'

// What a call gets once the worklet has exited (a crash, or the OS ended it)
export const PEER_STOPPED = 'Peer stopped'

export function reason(err: unknown) {
  const m = String((err as Error)?.message || err)
  if (/not a member/.test(m)) return 'An editor hasn’t added your member key to this blog yet.'
  if (/day yet/.test(m)) return 'The editors haven’t opened today yet, so anonymous posts are paused.'
  if (/no anonymous posts left/.test(m)) return 'You’ve used today’s 3 anonymous posts. They reset tomorrow.'
  if (m === PEER_STOPPED) return 'The app’s peer stopped, so this wasn’t sent. Reopen the app to try again.'
  return m
}
