// Joining a blog by its key, and when the app last went looking for peers
// (an empty peer list reads as "connecting" for a while after that).
import { createSlice } from '@reduxjs/toolkit'
import { isBlogKey, NOT_A_KEY, reason } from './convert'
import { createStampedThunk, stamp } from './services'
import { resetOnboarding, startSession } from './session'

export const joinBlog = createStampedThunk(
  'joining/join',
  async (key: string, { extra, rejectWithValue }) => {
    if (!isBlogKey(key)) return rejectWithValue(NOT_A_KEY)
    try {
      await extra.peer.call('join', { key })
    } catch (err) {
      return rejectWithValue(reason(err))
    }
  },
  stamp
)

export const refreshFeed = createStampedThunk(
  'joining/refresh',
  async (_: void, { extra }) => {
    await extra.peer.call('refresh').catch(() => {})
  },
  stamp
)

export const joiningSlice = createSlice({
  name: 'joining',
  initialState: {
    joinedAt: 0,
    joinError: null as string | null
  },
  reducers: {
    joinErrorDismissed(state) {
      state.joinError = null
    }
  },
  extraReducers: (builder) => {
    builder
      .addCase(startSession.fulfilled, (state, { payload }) => {
        if (payload.hasBlog) state.joinedAt = payload.at
      })
      .addCase(joinBlog.pending, (state, { meta }) => {
        state.joinError = null
        if (isBlogKey(meta.arg)) state.joinedAt = meta.at
      })
      .addCase(joinBlog.rejected, (state, { payload, error }) => {
        state.joinError = payload ?? reason(error)
      })
      .addCase(refreshFeed.pending, (state, { meta }) => {
        state.joinedAt = meta.at
      })
      .addCase(resetOnboarding, (state) => {
        state.joinError = null
      })
  }
})

export const { joinErrorDismissed } = joiningSlice.actions
