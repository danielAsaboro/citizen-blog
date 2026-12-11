// What the thunks reach outside Redux: the peer in the Bare worklet, a native
// confirm dialog and the clock. None of it is serializable, so it rides in as
// the thunk extraArgument instead of living in state. Tests pass fakes.
import { createAsyncThunk } from '@reduxjs/toolkit'
import type { AppDispatch, RootState } from './index'

export type PeerClient = { call<T = any>(cmd: string, args?: object): Promise<T> }

export type Services = {
  peer: PeerClient
  // Asked before an anonymous post from a very small group. True to post anyway.
  confirmSmallGroup(members: number): Promise<boolean>
  now(): number
}

type ThunkConfig = {
  state: RootState
  dispatch: AppDispatch
  extra: Services
  rejectValue: string
}

export const createAppAsyncThunk = createAsyncThunk.withTypes<ThunkConfig>()

// For thunks whose pending action carries the time it started (meta.at), so
// reducers stay pure and tests control the clock.
export const createStampedThunk = createAsyncThunk.withTypes<ThunkConfig & { pendingMeta: { at: number } }>()
export const stamp = { getPendingMeta: (_: unknown, { extra }: { extra: Services }) => ({ at: extra.now() }) }
