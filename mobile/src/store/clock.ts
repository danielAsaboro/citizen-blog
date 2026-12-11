// A coarse clock, ticked every few seconds by the provider. Only selectors that
// judge time (is the peer still "connecting"?) read it, so a tick re-renders
// just the components whose selected value actually changes.
import { createSlice, type PayloadAction } from '@reduxjs/toolkit'

export const clockSlice = createSlice({
  name: 'clock',
  initialState: { now: 0 },
  reducers: {
    clockTicked(state, action: PayloadAction<number>) {
      state.now = action.payload
    }
  }
})

export const { clockTicked } = clockSlice.actions
