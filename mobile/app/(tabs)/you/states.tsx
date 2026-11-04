// Force any state on top of the live one, to review how each screen draws it.
import { useState } from 'react'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { Stack } from 'expo-router'
import { useStore } from '../../../src/data/store'
import type { LoadState, Membership, Network } from '../../../src/data/types'
import { space, type, useColors } from '../../../src/theme'
import { Button, SectionTitle, Segmented } from '../../../src/ui'

export default function States() {
  const c = useColors()
  const store = useStore()
  const [next, setNext] = useState<'ok' | 'fail'>('ok')
  return (
    <>
      <Stack.Screen options={{ title: 'App states', headerLargeTitle: false }} />
      <ScrollView contentInsetAdjustmentBehavior='automatic' contentContainerStyle={st.scroll}>
        <Group title='Membership'>
          <Segmented<Membership>
            value={store.membership}
            onChange={(membership) => store.set({ membership })}
            options={[
              { value: 'pending', label: 'Waiting' },
              { value: 'member', label: 'Member' },
              { value: 'removed', label: 'Removed' }
            ]}
          />
        </Group>
        <Group title='Network'>
          <Segmented<Network>
            value={store.network}
            onChange={(network) => store.set({ network })}
            options={[
              { value: 'connecting', label: 'Connecting' },
              { value: 'online', label: 'Online' },
              { value: 'offline', label: 'Offline' }
            ]}
          />
        </Group>
        <Group title='Reports and politicians'>
          <Segmented<LoadState>
            value={store.feed}
            onChange={(feed) => store.set({ feed })}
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
              store.set({ failNext: v === 'fail' })
            }}
            options={[
              { value: 'ok', label: 'Succeeds' },
              { value: 'fail', label: 'Fails' }
            ]}
          />
        </Group>
        <Group title='Anonymous posts left'>
          <Segmented<string>
            value={String(store.burnerSlotsLeft)}
            onChange={(v) => store.set({ burnerSlotsLeft: Number(v) })}
            options={['0', '1', '2', '3'].map((v) => ({ value: v, label: v }))}
          />
        </Group>
        <Button kind='secondary' label='Back to live data' disabled={!store.overridden} onPress={store.clearOverrides} />
        <Button kind='secondary' label='Replay onboarding' onPress={store.resetOnboarding} />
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
