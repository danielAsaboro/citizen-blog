// Force any state on top of the live one, to review how each screen draws it.
import { useState } from 'react'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { Stack } from 'expo-router'
import { overridesCleared, overridesSet, resetOnboarding, selectBurnerSlotsLeft, selectFeedState, selectMembership, selectNetwork, selectOverridden, useAppDispatch, useAppSelector } from '../../../src/store'
import type { LoadState, Membership, Network } from '../../../src/data/types'
import { space, type, useColors } from '../../../src/theme'
import { Button, SectionTitle, Segmented } from '../../../src/ui'

export default function States() {
  const c = useColors()
  const dispatch = useAppDispatch()
  const membership = useAppSelector(selectMembership)
  const network = useAppSelector(selectNetwork)
  const feed = useAppSelector(selectFeedState)
  const burnerSlotsLeft = useAppSelector(selectBurnerSlotsLeft)
  const overridden = useAppSelector(selectOverridden)
  const set = (patch: Parameters<typeof overridesSet>[0]) => dispatch(overridesSet(patch))
  const [next, setNext] = useState<'ok' | 'fail'>('ok')
  return (
    <>
      <Stack.Screen options={{ title: 'App states', headerLargeTitle: false }} />
      <ScrollView contentInsetAdjustmentBehavior='automatic' contentContainerStyle={st.scroll}>
        <Group title='Membership'>
          <Segmented<Membership>
            value={membership}
            onChange={(membership) => set({ membership })}
            options={[
              { value: 'pending', label: 'Waiting' },
              { value: 'member', label: 'Member' },
              { value: 'removed', label: 'Removed' }
            ]}
          />
        </Group>
        <Group title='Network'>
          <Segmented<Network>
            value={network}
            onChange={(network) => set({ network })}
            options={[
              { value: 'connecting', label: 'Connecting' },
              { value: 'online', label: 'Online' },
              { value: 'offline', label: 'Offline' }
            ]}
          />
        </Group>
        <Group title='Reports and politicians'>
          <Segmented<LoadState>
            value={feed}
            onChange={(feed) => set({ feed })}
            options={[
              { value: 'loading', label: 'Loading' },
              { value: 'ready', label: 'Ready' },
              { value: 'error', label: 'Error' }
            ]}
          />
        </Group>
        <Group title='Next post or vote'>
          <Segmented<'ok' | 'fail'>
            value={next}
            onChange={(v) => {
              setNext(v)
              set({ failNext: v === 'fail' })
            }}
            options={[
              { value: 'ok', label: 'Succeeds' },
              { value: 'fail', label: 'Fails' }
            ]}
          />
        </Group>
        <Group title='Anonymous posts left'>
          <Segmented<string>
            value={String(burnerSlotsLeft)}
            onChange={(v) => set({ burnerSlotsLeft: Number(v) })}
            options={['0', '1', '2', '3'].map((v) => ({ value: v, label: v }))}
          />
        </Group>
        <Button kind='secondary' label='Back to live data' disabled={!overridden} onPress={() => dispatch(overridesCleared())} />
        <Button kind='secondary' label='Replay onboarding' onPress={() => dispatch(resetOnboarding())} />
      </ScrollView>
    </>
  )
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View>
      <SectionTitle>{title}</SectionTitle>
      {children}
    </View>
  )
}

const st = StyleSheet.create({
  scroll: { padding: space.xl, gap: space.xxl, paddingBottom: 96, maxWidth: 640, width: '100%', alignSelf: 'center' }
})
