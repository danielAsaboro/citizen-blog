// Everything the screens read. Overrides from the preview page win, then the
// peer's state, then a default. Derived lists are memoized with createSelector.
import { createSelector } from '@reduxjs/toolkit'
import type { Blog, LoadState, Membership, Network, Politician, Report, Reputation } from '../data/types'
import { toPoliticians, toReport } from './convert'
import { politiciansAdapter, postsAdapter, type PeerPost } from './feed'
import type { RootState } from './index'

// How long after joining an empty peer list still reads as "finding peers".
export const CONNECTING_MS = 20000

const NO_REPORTS: Report[] = []
const NO_POLITICIANS: Politician[] = []

const posts = postsAdapter.getSelectors((s: RootState) => s.feed.posts)
const rawPoliticians = politiciansAdapter.getSelectors((s: RootState) => s.feed.politicians)

export const selectStarted = (s: RootState) => s.session.started
export const selectOnboarded = (s: RootState) => s.session.onboarded
export const selectCommitment = (s: RootState) => s.session.commitment
export const selectIdentity = (s: RootState): 'none' | 'creating' | 'ready' => (s.session.commitment ? 'ready' : s.session.creating ? 'creating' : 'none')
export const selectJoinError = (s: RootState) => s.joining.joinError
export const selectProving = (s: RootState) => s.proving.current
export const selectOverridden = (s: RootState) => Object.keys(s.overrides).length > 0

const selectLive = (s: RootState) => s.feed.head

export const selectBlog = createSelector([selectLive], (live): Blog | null =>
  live ? { key: live.key, name: live.name || 'Untitled blog', members: live.members, day: live.day } : null
)

// Unchanged posts keep their object identity across updates, so each one is
// converted once, when it changes.
const converted = new WeakMap<PeerPost, Report>()
function reportOf(p: PeerPost) {
  let r = converted.get(p)
  if (!r) converted.set(p, (r = toReport(p)))
  return r
}

export const selectReports = createSelector([selectLive, posts.selectAll], (live, all) => (live ? all.map(reportOf) : NO_REPORTS))

export const selectReport = createSelector([selectReports, (_: RootState, id: string) => id], (reports, id) => reports.find((r) => r.id === id))

export const selectReportsAbout = createSelector([selectReports, (_: RootState, slug: string) => slug], (reports, slug) => reports.filter((r) => r.politician === slug))

export const selectPoliticians = createSelector([selectLive, rawPoliticians.selectAll, posts.selectAll], (live, pols, feed) =>
  live ? toPoliticians(pols, feed) : NO_POLITICIANS
)

const livePeers = (s: RootState) => s.feed.head?.peers ?? 0

export const selectPeers = (s: RootState) => {
  const forced = s.overrides.network
  return forced ? (forced === 'online' ? Math.max(livePeers(s), 1) : 0) : livePeers(s)
}

export const selectNetwork = (s: RootState): Network =>
  s.overrides.network ?? (livePeers(s) > 0 ? 'online' : s.clock.now - s.joining.joinedAt < CONNECTING_MS ? 'connecting' : 'offline')

export const selectLastSynced = (s: RootState) => s.feed.head?.synced ?? new Date(s.clock.now).toISOString()

export const selectFeedState = (s: RootState): LoadState => s.overrides.feed ?? (s.feed.head ? 'ready' : 'loading')

export const selectMembership = (s: RootState): Membership =>
  s.overrides.membership ?? s.feed.head?.membership ?? (s.session.commitment ? 'pending' : 'none')

export const selectPseudonym = (s: RootState) => s.feed.head?.pseudonym ?? null

export const selectReputation = createSelector(
  [(s: RootState) => s.feed.head?.reputation, selectPseudonym],
  (rep, pseudonym): Reputation => rep ?? { pseudonym: pseudonym ?? '', score: 0, posts: 0, votes: 0 }
)

export const selectBurnerSlotsLeft = (s: RootState) => s.overrides.burnerSlotsLeft ?? s.feed.head?.burnerSlotsLeft ?? 3
