// The app's state, in four small vanilla Zustand stores: the device session
// (identity, onboarding, joining, the clock), the feed mirrored from the peer,
// the proving card, and the preview page's forced states. Screens read them
// through the named hooks and change them through the actions below; the raw
// stores are exported only from ./testing. The worklet, the confirm dialog
// and the clock reach async actions through connect(), never through state.
import { feedStore } from './feed'
import { previewStore } from './preview'
import { burnerSlotsOf, feedStateOf, lastSyncedOf, membershipOf, networkOf, peersOf, selectConnecting } from './selectors'
import { connectServices, type Services } from './services'
import { clockTicked, sessionStore } from './session'

export function connect(services: Services) {
  connectServices(services)
  clockTicked(services.now())
}

// The status values the hooks give, read once, for code outside React.
export function readStatus() {
  const o = previewStore.getState()
  const f = feedStore.getState()
  const s = sessionStore.getState()
  const live = f.head?.peers ?? 0
  return {
    peers: peersOf(o.network, live),
    network: networkOf(o.network, live, selectConnecting(s)),
    feedState: feedStateOf(o.feed, f.head !== null),
    membership: membershipOf(o.membership, f.head?.membership, s.commitment),
    burnerSlotsLeft: burnerSlotsOf(o.burnerSlotsLeft, f.head?.burnerSlotsLeft),
    lastSynced: lastSyncedOf(f.head?.synced, s.now)
  }
}

export type { Services, PeerClient } from './services'
export { fetchEvidence, peerFailed, peerUpdated, type PeerMessage } from './feed'
export { joinBlog, joinErrorDismissed, refreshFeed } from './joining'
export { previewCleared, previewForced, type Overrides } from './preview'
export { castVote, provingDismissed, publishPost, type Sent } from './proving'
export { clockTicked, createIdentity, finishOnboarding, leaveBlog, resetOnboarding, startSession } from './session'
export { politicianNameOf, politicianOf } from './convert'
export { CONNECTING_MS } from './selectors'
export * from './hooks'
