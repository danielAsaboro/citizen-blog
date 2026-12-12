// The "Preview app states" page can force any state on top of the live one, so
// every loading, failed and removed state can be reviewed without staging it
// on the network. Selectors read a forced value first, then the peer.
// Window-only, never persisted.
import type { LoadState, Membership, Network } from '../data/types'
import { namedStore } from './dev'

export type Overrides = Partial<{
  membership: Membership
  network: Network
  feed: LoadState
  burnerSlotsLeft: number
  failNext: boolean
}>

export const previewStore = namedStore<Overrides>('citizen-blog/preview', () => ({}))

const { setState } = previewStore

export function previewForced(patch: Overrides) {
  setState((s) => ({ ...s, ...patch }), true, 'previewForced')
}

export function previewCleared() {
  setState({}, true, 'previewCleared')
}

// Reloading goes back to the live network and feed.
export function liveNetworkRequested() {
  setState(({ network, feed, ...rest }) => rest, true, 'liveNetworkRequested')
}

// The forced failure applies to one send only. True if there was one to use.
export function failNextConsumed() {
  if (!previewStore.getState().failNext) return false
  setState(({ failNext, ...rest }) => rest, true, 'failNextConsumed')
  return true
}
