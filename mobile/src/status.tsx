// Network and membership notices shown at the top of the main screens.
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native'
import { refreshFeed, selectLastSynced, selectMembership, selectNetwork, selectPeers, useAppDispatch, useAppSelector } from './store'
import { ago } from './format'
import { radius, space, type, useColors } from './theme'
import { Icon } from './ui'

// Online is quiet meta. Connecting and offline say what it means for you.
export function NetworkLine() {
  const c = useColors()
  const dispatch = useAppDispatch()
  const network = useAppSelector(selectNetwork)
  const peers = useAppSelector(selectPeers)
  const lastSynced = useAppSelector(selectLastSynced)

  if (network === 'online') {
    return (
      <View style={n.line}>
        <View style={[n.dot, { backgroundColor: c.confirmed }]} />
        <Text style={[type.caption, { color: c.muted }]}>
          {peers} {peers === 1 ? 'peer' : 'peers'} · synced {ago(lastSynced).toLowerCase()}
        </Text>
      </View>
    )
  }

  if (network === 'connecting') {
    return (
      <View style={n.line}>
        <ActivityIndicator size='small' color={c.muted} />
        <Text style={[type.caption, { color: c.muted }]}>Finding peers</Text>
      </View>
    )
  }

  return (
    <Pressable onPress={() => dispatch(refreshFeed())} style={[n.banner, { backgroundColor: c.raised }]}>
      <Icon name='wifi.slash' size={16} color={c.secondary} />
      <Text style={[type.callout, { color: c.text, flex: 1 }]}>
        No peers right now. You’re reading your copy from {ago(lastSynced).toLowerCase()}.
      </Text>
      <Text style={[type.label, { color: c.accent }]}>Retry</Text>
    </Pressable>
  )
}

export function MembershipNotice() {
  const c = useColors()
  const membership = useAppSelector(selectMembership)
  if (membership === 'member' || membership === 'none') return null

  const removed = membership === 'removed'
  return (
    <View style={[n.banner, { backgroundColor: c.raised }]}>
      <Icon name={removed ? 'person.crop.circle.badge.xmark' : 'clock'} size={16} color={removed ? c.disputed : c.secondary} />
      <Text style={[type.callout, { color: c.text, flex: 1 }]}>
        {removed
          ? 'An editor removed your member key. You can still read, and your posts stay up.'
          : 'Posting and voting open once an editor adds your member key.'}
      </Text>
    </View>
  )
}

const n = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: space.sm, height: 20 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  banner: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: radius.control }
})
