// The named hooks screens read state through. Each subscribes to the fewest
// fields it needs: atomic values directly, built objects and lists through
// useShallow or a memoised selector, so a screen re-renders only when what it
// draws changes. A clock tick re-renders nothing unless "connecting" flips.
import { useStore } from 'zustand'
import { useShallow } from 'zustand/react/shallow'
import { feedStore } from './feed'
import { previewStore } from './preview'
import { provingStore } from './proving'
import { sessionStore } from './session'
import {
  burnerSlotsOf,
  feedStateOf,
  lastSyncedOf,
  membershipOf,
  networkOf,
  peersOf,
  selectBlog,
  selectAgo,
  selectConnecting,
  selectIdentity,
  selectOverridden,
  selectPolitician,
  selectPoliticians,
  selectPseudonym,
  selectReport,
  selectReports,
  selectReportsAbout,
  selectReputation
} from './selectors'

export const useStarted = () => useStore(sessionStore, (s) => s.started)
export const useOnboarded = () => useStore(sessionStore, (s) => s.onboarded)
export const useCommitment = () => useStore(sessionStore, (s) => s.commitment)
export const useIdentity = () => useStore(sessionStore, selectIdentity)
export const useJoinError = () => useStore(sessionStore, (s) => s.joinError)

export const useProving = () => useStore(provingStore, (s) => s.current)
export const useOverridden = () => useStore(previewStore, selectOverridden)

export const useBlog = () => useStore(feedStore, selectBlog)
export const useReports = () => useStore(feedStore, selectReports)
export const useReport = (id: string) => useStore(feedStore, (f) => selectReport(f, id))
export const useReportsAbout = (slug: string) => useStore(feedStore, useShallow((f) => selectReportsAbout(f, slug)))
export const usePoliticians = () => useStore(feedStore, selectPoliticians)
export const usePolitician = (slug: string) => useStore(feedStore, (f) => selectPolitician(f, slug))
export const usePseudonym = () => useStore(feedStore, selectPseudonym)
export const useReputation = () => useStore(feedStore, useShallow(selectReputation))

const useLivePeers = () => useStore(feedStore, (f) => f.head?.peers ?? 0)
const useForcedNetwork = () => useStore(previewStore, (o) => o.network)

export const usePeers = () => peersOf(useForcedNetwork(), useLivePeers())

export function useNetwork() {
  const forced = useForcedNetwork()
  const live = useLivePeers()
  const connecting = useStore(sessionStore, selectConnecting)
  return networkOf(forced, live, connecting)
}

export function useFeedState() {
  const forced = useStore(previewStore, (o) => o.feed)
  const live = useStore(feedStore, (f) => f.head !== null)
  return feedStateOf(forced, live)
}

export function useMembership() {
  const forced = useStore(previewStore, (o) => o.membership)
  const live = useStore(feedStore, (f) => f.head?.membership)
  const commitment = useCommitment()
  return membershipOf(forced, live, commitment)
}

export function useBurnerSlotsLeft() {
  const forced = useStore(previewStore, (o) => o.burnerSlotsLeft)
  const live = useStore(feedStore, (f) => f.head?.burnerSlotsLeft)
  return burnerSlotsOf(forced, live)
}

export function useLastSynced() {
  const live = useStore(feedStore, (f) => f.head?.synced)
  // Only read the clock when the peer hasn't said; otherwise ticks are ignored.
  const now = useStore(sessionStore, (s) => (live === undefined ? s.now : 0))
  return lastSyncedOf(live, now)
}

// A relative time ("5 min ago") that keeps up with the clock. The row using
// it re-renders when its own label changes, not on every 5-second tick.
export const useAgo = (iso: string) => useStore(sessionStore, (s) => selectAgo(s, iso))
