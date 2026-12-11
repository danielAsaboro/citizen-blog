// The "Preview app states" page can force any state on top of the live one, so
// every loading, failed and removed state can be reviewed without staging it
// on the network. Selectors read an override first, then the peer.
import { createSlice, type PayloadAction } from '@reduxjs/toolkit'
import type { LoadState, Membership, Network } from '../data/types'
import { refreshFeed } from './joining'
import { leaveBlog, resetOnboarding } from './session'

export type Overrides = Partial<{
  membership: Membership
  network: Network
  feed: LoadState
  burnerSlotsLeft: number
  failNext: boolean
}>

export const overridesSlice = createSlice({
  name: 'overrides',
  initialState: {} as Overrides,
  reducers: {
    overridesSet: (state, action: PayloadAction<Overrides>) => ({ ...state, ...action.payload }),
    overridesCleared: () => ({}),
    failNextConsumed(state) {
      delete state.failNext
    }
  },
  extraReducers: (builder) => {
    builder
      .addCase(leaveBlog.fulfilled, () => ({}))
      .addCase(resetOnboarding, () => ({}))
      // Reloading goes back to the live network and feed.
      .addCase(refreshFeed.pending, (state) => {
        delete state.network
        delete state.feed
      })
  }
})

export const { overridesSet, overridesCleared, failNextConsumed } = overridesSlice.actions
