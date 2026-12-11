// Everyone reported on, ranked by how much citizens have flagged.
import { useMemo, useState } from 'react'
import { FlatList, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import { Stack, router } from 'expo-router'
import { refreshFeed, selectFeedState, selectPoliticians, useAppDispatch, useAppSelector } from '../../../src/store'
import type { Politician } from '../../../src/data/types'
import { nairaShort } from '../../../src/format'
import { LedgerBar } from '../../../src/receipt'
import { radius, space, type, useColors } from '../../../src/theme'
import { Avatar, Button, Message, Skeleton } from '../../../src/ui'

export default function Politicians() {
  const dispatch = useAppDispatch()
  const politicians = useAppSelector(selectPoliticians)
  const feed = useAppSelector(selectFeedState)
  const [query, setQuery] = useState('')
  const { width } = useWindowDimensions()
  const columns = width >= 900 ? 2 : 1
  const list = useMemo(() => {
    const q = query.trim().toLowerCase()
    return [...politicians]
      .filter((p) => !q || (p.name + ' ' + p.office).toLowerCase().includes(q))
      .sort((a, b) => b.reported - a.reported)
  }, [politicians, query])

  return (
    <>
      <Stack.Screen options={{ title: 'Politicians' }} />
      <Stack.SearchBar placeholder='Search' onChangeText={(e) => setQuery(e.nativeEvent.text)} />
      <FlatList
        key={columns}
        contentInsetAdjustmentBehavior='automatic'
        data={feed === 'ready' ? list : []}
        numColumns={columns}
        keyExtractor={(p) => p.slug}
        contentContainerStyle={{ paddingHorizontal: space.xl, paddingBottom: space.huge, gap: space.md, maxWidth: 1100, width: '100%', alignSelf: 'center' }}
        columnWrapperStyle={columns > 1 ? { gap: space.md } : undefined}
        renderItem={({ item }) => <PoliticianRow p={item} />}
        ListEmptyComponent={
          feed === 'loading' ? (
            <View style={{ gap: space.md }}>
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} width='100%' height={104} style={{ borderRadius: radius.card }} />
              ))}
            </View>
          ) : feed === 'error' ? (
            <Message
              icon='exclamationmark.triangle'
              title='Couldn’t open this blog'
              body='The copy on this device couldn’t be read. Your member key is safe.'
              action={<Button kind='secondary' label='Reload' onPress={() => dispatch(refreshFeed())} />}
            />
          ) : query ? (
            <Message icon='magnifyingglass' title='No matches' body='Search by name or office.' />
          ) : (
            <Message icon='building.columns' title='Nobody yet' body='A politician appears here as soon as someone reports on them.' />
          )
        }
      />
    </>
  )
}

function PoliticianRow({ p }: { p: Politician }) {
  const c = useColors()
  return (
    <Pressable
      onPress={() => router.push(`/politicians/${p.slug}`)}
      style={({ pressed }) => [pr.card, { backgroundColor: pressed ? c.raised : c.card, borderColor: c.line }]}
    >
      <View style={pr.top}>
        <Avatar initials={p.initials} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[type.heading, { color: c.text }]}>{p.name}</Text>
          <Text style={[type.caption, { color: c.secondary }]}>
            {p.office} · {p.posts} {p.posts === 1 ? 'report' : 'reports'}
          </Text>
        </View>
      </View>
      <LedgerBar reported={p.reported} confirmed={p.confirmed} height={6} />
      <View style={pr.figures}>
        <Text style={[type.caption, { color: p.confirmed > 0 ? c.confirmed : c.muted }]}>{nairaShort(p.confirmed)} confirmed</Text>
        <Text style={[type.caption, { color: c.muted }]}>{nairaShort(p.reported)} reported</Text>
      </View>
    </Pressable>
  )
}

const pr = StyleSheet.create({
  card: { borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, padding: space.xl, gap: space.md, flex: 1 },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  figures: { flexDirection: 'row', justifyContent: 'space-between' }
})
