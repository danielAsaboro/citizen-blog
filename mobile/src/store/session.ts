// This device: has the peer answered yet, is there a member identity, and has
// the person finished onboarding.
import { createSlice } from '@reduxjs/toolkit'
import { createAppAsyncThunk } from './services'

// Reopen where the person left off: a saved blog key skips onboarding.
export const startSession = createAppAsyncThunk('session/start', async (_: void, { extra }) => {
  const res = await extra.peer.call<{ commitment: string | null; blog: string | null }>('start')
  return { commitment: res.commitment, hasBlog: !!res.blog, at: extra.now() }
})

export const createIdentity = createAppAsyncThunk('session/createIdentity', async (_: void, { extra }) => {
  const { commitment } = await extra.peer.call<{ commitment: string }>('createIdentity')
  return commitment
})

export const leaveBlog = createAppAsyncThunk('session/leave', async (_: void, { extra }) => {
  await extra.peer.call('leave')
})

export const sessionSlice = createSlice({
  name: 'session',
  initialState: {
    started: false,
    onboarded: false,
    commitment: null as string | null,
    creating: false
  },
  reducers: {
    finishOnboarding(state) {
      state.onboarded = true
    },
    // Shows onboarding again without touching the key or the joined blog.
    resetOnboarding(state) {
      state.onboarded = false
    }
  },
  extraReducers: (builder) => {
    builder
      .addCase(startSession.fulfilled, (state, { payload }) => {
        state.commitment = payload.commitment
        if (payload.hasBlog) state.onboarded = true
        state.started = true
      })
      .addCase(createIdentity.pending, (state) => {
        state.creating = true
      })
      .addCase(createIdentity.fulfilled, (state, { payload }) => {
        state.commitment = payload
        state.creating = false
      })
      .addCase(createIdentity.rejected, (state) => {
        state.creating = false
      })
      .addCase(leaveBlog.fulfilled, (state) => {
        state.onboarded = false
      })
  }
})

export const { finishOnboarding, resetOnboarding } = sessionSlice.actions
