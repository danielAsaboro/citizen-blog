// Wires the stores to the peer: starts the Bare worklet, turns its events into
// actions, and ticks the coarse clock. The worklet handle, the prover WebView
// and the native dialog stay here and in peer.tsx, never in state. Renders
// only the hidden prover; there is no store Provider.
import { useEffect, useRef, useState } from 'react'
import { Alert } from 'react-native'
import { usePeer, type Peer } from '../data/peer'
import { clockTicked, connect, peerFailed, peerUpdated, startSession } from './index'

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

export function PeerBridge() {
  const peerRef = useRef<Peer | null>(null)
  useState(() => connect({ peer: { call: (cmd, args) => peerRef.current!.call(cmd, args) }, confirmSmallGroup, now: Date.now }))

  const peer = usePeer({
    onReady: () => void startSession(),
    onState: peerUpdated,
    onError: peerFailed
  })
  peerRef.current = peer

  useEffect(() => {
    const t = setInterval(() => clockTicked(Date.now()), CLOCK_MS)
    return () => clearInterval(t)
  }, [])

  return peer.prover
}
