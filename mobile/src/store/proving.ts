// A post or vote is proved (a Semaphore proof, a few seconds on an iPad) and
// then sent. The phases drive the progress card. Each run is tagged with its
// thunk's requestId, so a run that finishes after the card was dismissed
// can't bring it back.
import { createSlice, isAnyOf, type PayloadAction } from '@reduxjs/toolkit'
import type { Draft, Proving, Stance } from '../data/types'
import { NO_PEERS, reason, toPostBody } from './convert'
import { failNextConsumed } from './overrides'
import { createAppAsyncThunk, type Services } from './services'
import type { AppDispatch, RootState } from './index'

// A pseudonym proof takes about this long on an iPad. Only drives the bar.
export const PROOF_MS = 7000
const TICK_MS = 200
// An anonymous post hides its author among fewer members than this: ask first.
const SMALL_GROUP = 5

type Api = { dispatch: AppDispatch; getState(): RootState; extra: Services; requestId: string }

// The worklet proves and sends in one call, so the bar is an estimate from the
// clock, held short of full until the call returns. The timer lives here, not
// in state.
async function proveAndSend<T>({ dispatch, getState, extra, requestId }: Api, run: () => Promise<T>) {
  const t0 = extra.now()
  const timer = setInterval(() => {
    dispatch(provingTicked({ requestId, progress: Math.min(0.95, (extra.now() - t0) / PROOF_MS) }))
  }, TICK_MS)
  try {
    if (getState().overrides.failNext) {
      dispatch(failNextConsumed())
      throw new Error(NO_PEERS)
    }
    return await run()
  } finally {
    clearInterval(timer)
  }
}

export const castVote = createAppAsyncThunk('proving/vote', async ({ id, stance, note }: { id: string; stance: Stance; note: string }, api) => {
  try {
    await proveAndSend(api, () => api.extra.peer.call('vote', { post: id, stance, note: note.trim() }))
    return true
  } catch (err) {
    return api.rejectWithValue(reason(err))
  }
})

const fewMembers = (state: RootState, draft: Draft) => draft.mode === 'burner' && (state.feed.head?.members ?? 0) < SMALL_GROUP

export const publishPost = createAppAsyncThunk(
  'proving/post',
  async (draft: Draft, api) => {
    try {
      const allowSmallGroup = fewMembers(api.getState(), draft)
      const res = await proveAndSend(api, () => api.extra.peer.call<{ id: string }>('post', { body: toPostBody(draft), mode: draft.mode, allowSmallGroup }))
      return res.id
    } catch (err) {
      return api.rejectWithValue(reason(err))
    }
  },
  {
    // A proof hides an anonymous author among the blog's members and no
    // further. With very few of them, say so and let the author decide.
    // Declining skips the run entirely: no phase change, no call.
    condition: async (draft, { getState, extra }) => {
      const state = getState()
      return fewMembers(state, draft) ? extra.confirmSmallGroup(state.feed.head?.members ?? 0) : true
    }
  }
)

const initialState = { current: { phase: 'idle' } as Proving, requestId: null as string | null }

export const provingSlice = createSlice({
  name: 'proving',
  initialState,
  reducers: {
    resetProving: () => initialState,
    provingTicked(state, { payload }: PayloadAction<{ requestId: string; progress: number }>) {
      if (state.requestId === payload.requestId && state.current.phase === 'proving') state.current = { phase: 'proving', progress: payload.progress }
    }
  },
  extraReducers: (builder) => {
    builder
      .addMatcher(isAnyOf(castVote.pending, publishPost.pending), (state, { meta }) => {
        state.requestId = meta.requestId
        state.current = { phase: 'proving', progress: 0 }
      })
      .addMatcher(isAnyOf(castVote.fulfilled, publishPost.fulfilled), (state, { meta }) => {
        if (state.requestId === meta.requestId) state.current = { phase: 'done' }
      })
      .addMatcher(isAnyOf(castVote.rejected, publishPost.rejected), (state, { meta, payload, error }) => {
        if (state.requestId === meta.requestId) state.current = { phase: 'failed', reason: payload ?? reason(error) }
      })
  }
})

export const { resetProving, provingTicked } = provingSlice.actions
