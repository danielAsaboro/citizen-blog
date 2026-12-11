// Wires the Redux store to the app: starts the peer in the Bare worklet, turns
// its events into actions, and ticks the coarse clock. The worklet handle and
// the native dialog reach thunks as services, never as state.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Alert } from 'react-native'
import { Provider } from 'react-redux'
import { usePeer, type Peer } from '../data/peer'
import { clockTicked, makeStore, peerFailed, peerUpdated, startSession } from './index'

// Re-evaluates "connecting" against the clock.
const CLOCK_MS = 5000

function confirmSmallGroup(members: number) {
  return new Promise<boolean>((resolve) =>
    Alert.alert(
      'This blog is very small',
      `Only ${members} ${members === 1 ? 'member has' : 'members have'} joined. An anonymous post from so few is easy to trace back to you. Wait until more people have joined, or post knowing that.`,
      [
        { text: 'Don’t post', style: 'cancel', onPress: () => resolve(false) },
        { text: 'Post anyway', style: 'destructive', onPress: () => resolve(true) }
      ],
      { cancelable: false }
    )
  )
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const peerRef = useRef<Peer | null>(null)
  const [store] = useState(() =>
    makeStore({
      peer: { call: (cmd, args) => peerRef.current!.call(cmd, args) },
      confirmSmallGroup,
      now: Date.now
    })
  )

  const peer = usePeer({
    onReady: () => store.dispatch(startSession()),
    onState: (state) => store.dispatch(peerUpdated(state)),
    onError: (error) => store.dispatch(peerFailed(error))
  })
  peerRef.current = peer

  useEffect(() => {
    const t = setInterval(() => store.dispatch(clockTicked(Date.now())), CLOCK_MS)
    return () => clearInterval(t)
  }, [store])

  return (
    <Provider store={store}>
      {children}
      {peer.prover}
    </Provider>
  )
}
