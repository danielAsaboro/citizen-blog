// The app's Redux store. State is split by domain into slices; the worklet,
// the confirm dialog and the clock reach the thunks through `services`
// (see services.ts), so nothing non-serializable is kept in state.
import { combineSlices, configureStore } from '@reduxjs/toolkit'
import { useDispatch, useSelector } from 'react-redux'
import { clockSlice } from './clock'
import { feedSlice } from './feed'
import { joiningSlice } from './joining'
import { overridesSlice } from './overrides'
import { provingSlice } from './proving'
import type { Services } from './services'
import { sessionSlice } from './session'

const rootReducer = combineSlices(sessionSlice, joiningSlice, feedSlice, provingSlice, overridesSlice, clockSlice)

export type RootState = ReturnType<typeof rootReducer>

export function makeStore(services: Services, preloadedState?: Partial<RootState>) {
  return configureStore({
    reducer: rootReducer,
    preloadedState: { clock: { now: services.now() }, ...preloadedState },
    middleware: (getDefaultMiddleware) => getDefaultMiddleware({ thunk: { extraArgument: services } })
  })
}

export type AppStore = ReturnType<typeof makeStore>
export type AppDispatch = AppStore['dispatch']

export const useAppDispatch = useDispatch.withTypes<AppDispatch>()
export const useAppSelector = useSelector.withTypes<RootState>()

export type { Services, PeerClient } from './services'
export { clockTicked } from './clock'
export { fetchEvidence, peerFailed, peerUpdated, type PeerMessage } from './feed'
export { joinBlog, joinErrorDismissed, refreshFeed } from './joining'
export { overridesCleared, overridesSet } from './overrides'
export { castVote, publishPost, resetProving } from './proving'
export { createIdentity, finishOnboarding, leaveBlog, resetOnboarding, startSession } from './session'
export { politicianOf } from './convert'
export * from './selectors'
