// The feed: every report on this blog, newest first.
import { useCallback, useMemo, useState } from 'react'
import { FlatList, View, useWindowDimensions } from 'react-native'
import { Stack, router } from 'expo-router'
import { politicianNameOf, refreshFeed, useFeedState, useMembership, usePoliticians, useReports } from '../../../src/store'
import type { Report, Status } from '../../../src/data/types'
import { ReportRow, ReportRowSkeleton } from '../../../src/report-row'
import { MembershipNotice, NetworkLine } from '../../../src/status'
import { space } from '../../../src/theme'
import { Button, Message, Segmented } from '../../../src/ui'

type Filter = 'all' | Status

export default function Reports() {
  const reports = useReports()
  const politicians = usePoliticians()
  const feed = useFeedState()
  const membership = useMembership()
  const { width } = useWindowDimensions()
  const [filter, setFilter] = useState<Filter>('all')
  const [query, setQuery] = useState('')
  const columns = width >= 900 ? 2 : 1

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return reports.filter((r) => {
      if (filter !== 'all' && r.status !== filter) return false
      if (!q) return true
      const name = politicianNameOf(politicians, r.politician)
      return (r.title + ' ' + name).toLowerCase().includes(q)
    })
  }, [reports, politicians, filter, query])

  const canPost = membership === 'member'

  // Stable while the politicians are, and each row gets its cached Report and a
  // name string, so the memoised rows skip re-rendering when nothing of theirs changed
  const renderItem = useCallback(
    ({ item }: { item: Report }) => <ReportRow report={item} politicianName={politicianNameOf(politicians, item.politician)} />,
    [politicians]
  )

  const header = (
    <View style={{ gap: space.lg, paddingBottom: space.sm }}>
      <NetworkLine />
      <MembershipNotice />
      {feed === 'ready' && (
        <Segmented<Filter>
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: 'All' },
            { value: 'open', label: 'Open' },
            { value: 'confirmed', label: 'Confirmed' },
            { value: 'disputed', label: 'Disputed' }
          ]}
        />
      )}
    </View>
  )

  return (
    <>
      <Stack.Screen options={{ title: 'Reports' }} />
      <Stack.SearchBar placeholder='Search' onChangeText={(e) => setQuery(e.nativeEvent.text)} />
      <Stack.Toolbar placement='right'>
        <Stack.Toolbar.Button
          icon='square.and.pencil'
          accessibilityLabel='New report'
          disabled={!canPost}
          onPress={() => router.push('/compose')}
        />
      </Stack.Toolbar>
      <FlatList
        key={columns}
        contentInsetAdjustmentBehavior='automatic'
        data={feed === 'ready' ? shown : []}
        numColumns={columns}
        keyExtractor={(r) => r.id}
        contentContainerStyle={{ paddingHorizontal: space.xl, paddingBottom: space.huge, gap: space.md, maxWidth: 1100, width: '100%', alignSelf: 'center' }}
        columnWrapperStyle={columns > 1 ? { gap: space.md } : undefined}
        ListHeaderComponent={header}
        renderItem={renderItem}
        ListEmptyComponent={<FeedState filter={filter} searching={query.length > 0} canPost={canPost} />}
      />
    </>
  )
}

function FeedState({ filter, searching, canPost }: { filter: Filter; searching: boolean; canPost: boolean }) {
  const feed = useFeedState()

  if (feed === 'loading') {
    return (
      <View style={{ gap: space.md }}>
        <ReportRowSkeleton />
        <ReportRowSkeleton />
        <ReportRowSkeleton />
      </View>
    )
  }

  if (feed === 'error') {
    return (
      <Message
        icon='exclamationmark.triangle'
        title='Couldn’t open this blog'
        body='The copy on this device couldn’t be read. Your member key is safe.'
        action={<Button kind='secondary' label='Reload' onPress={() => refreshFeed()} />}
      />
    )
  }

  if (searching) return <Message icon='magnifyingglass' title='No matches' body='Try a politician’s name or a word from the report.' />

  if (filter !== 'all') {
    return <Message icon='line.3.horizontal.decrease' title={`No ${filter} reports`} body='Reports move between open, confirmed and disputed as members vote.' />
  }

  return (
    <Message
      icon='doc.text'
      title='No reports yet'
      body='This blog is new. When a member posts, it appears here and on every reader’s device.'
      action={canPost ? <Button label='Write the first report' onPress={() => router.push('/compose')} /> : undefined}
    />
  )
}
