// Everything the screens read, as plain functions of store state (tested in
// Node) and the named hooks screens call (hooks.ts). Forced preview values win,
// then the peer's state, then a default. Derived lists are memoised on the
// entity records they come from.
import { ago } from '../format'
import type { Blog, LoadState, Membership, Network, Politician, Report, Reputation } from '../data/types'
import { toPoliticians, toReport } from './convert'
import { allOf } from './entities'
import type { Feed, PeerPost } from './feed'
import type { Overrides } from './preview'
import type { Session } from './session'

// How long after joining an empty peer list still reads as "finding peers".
export const CONNECTING_MS = 20000

const NO_REPORTS: Report[] = []
const NO_POLITICIANS: Politician[] = []

// Recomputes only when one of its inputs changes identity (createSelector's
// default, one result deep).
function memo<A extends unknown[], R>(derive: (...args: A) => R) {
  let last: { args: A; result: R } | null = null
  return (...args: A) => {
    if (last && args.length === last.args.length && args.every((a, i) => Object.is(a, last!.args[i]))) return last.result
    last = { args, result: derive(...args) }
    return last.result
  }
}

// Unchanged posts keep their object identity across updates, so each one is
// converted once, when it changes.
const converted = new WeakMap<PeerPost, Report>()
function reportOf(p: PeerPost) {
  let r = converted.get(p)
  if (!r) converted.set(p, (r = toReport(p)))
  return r
}

// --- session

export const selectIdentity = (s: Session): 'none' | 'creating' | 'ready' => (s.commitment ? 'ready' : s.creating ? 'creating' : 'none')
export const selectConnecting = (s: Session) => s.now - s.joinedAt < CONNECTING_MS
// "5 min ago" at the store's clock. A string, so a hook on it re-renders only
// when the label changes, not on every tick.
export const selectAgo = (s: Session, iso: string) => ago(iso, s.now)

// --- feed

const hasBlog = (f: Feed) => f.head !== null

const reports = memo((live: boolean, posts: Feed['posts']) => (live ? allOf(posts).map(reportOf) : NO_REPORTS))
export const selectReports = (f: Feed) => reports(hasBlog(f), f.posts)

export const selectReport = (f: Feed, id: string) => selectReports(f).find((r) => r.id === id)

export const selectReportsAbout = (f: Feed, slug: string) => selectReports(f).filter((r) => r.politician === slug)

const politicians = memo((live: boolean, pols: Feed['politicians'], posts: Feed['posts']) =>
  live ? toPoliticians(allOf(pols), allOf(posts)) : NO_POLITICIANS
)
export const selectPoliticians = (f: Feed) => politicians(hasBlog(f), f.politicians, f.posts)

export const selectPolitician = (f: Feed, slug: string) => selectPoliticians(f).find((p) => p.slug === slug)

const blog = memo((key?: string, name?: string | null, members?: number, day?: string | null): Blog | null =>
  key === undefined ? null : { key, name: name || 'Untitled blog', members: members ?? 0, day: day ?? null }
)
export const selectBlog = ({ head: h }: Feed) => blog(h?.key, h?.name, h?.members, h?.day)

export const selectPseudonym = (f: Feed) => f.head?.pseudonym ?? null

const reputation = memo((rep: Reputation | null | undefined, pseudonym: string | null): Reputation => rep ?? { pseudonym: pseudonym ?? '', score: 0, posts: 0, votes: 0 })
export const selectReputation = (f: Feed) => reputation(f.head?.reputation, selectPseudonym(f))

// --- across stores: the preview's forced value, then the live one

export const peersOf = (forced: Network | undefined, live: number) => (forced ? (forced === 'online' ? Math.max(live, 1) : 0) : live)

export const networkOf = (forced: Network | undefined, live: number, connecting: boolean): Network =>
  forced ?? (live > 0 ? 'online' : connecting ? 'connecting' : 'offline')

export const feedStateOf = (forced: LoadState | undefined, live: boolean): LoadState => forced ?? (live ? 'ready' : 'loading')

export const membershipOf = (forced: Membership | undefined, live: Membership | undefined, commitment: string | null): Membership =>
  forced ?? live ?? (commitment ? 'pending' : 'none')

export const burnerSlotsOf = (forced: number | undefined, live: number | undefined) => forced ?? live ?? 3

export const lastSyncedOf = (live: string | undefined, now: number) => live ?? new Date(now).toISOString()

export const selectOverridden = (o: Overrides) => Object.keys(o).length > 0
