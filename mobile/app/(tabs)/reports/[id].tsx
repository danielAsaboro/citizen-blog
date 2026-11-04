// One report: the receipt, the story, its sources, who backs it, and voting.
import { useEffect, useRef, useState } from 'react'
import { Linking, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import { Stack, useLocalSearchParams } from 'expo-router'
import { politicianOf, useStore } from '../../../src/data/store'
import type { Report, Stance, Vote } from '../../../src/data/types'
import { ago, longDate } from '../../../src/format'
import { ProvingCard } from '../../../src/proving'
import { Receipt } from '../../../src/receipt'
import { radius, space, type, useColors } from '../../../src/theme'
import { Button, Divider, Field, Icon, Message, SectionTitle } from '../../../src/ui'

export default function ReportScreen() {
  const c = useColors()
  const { id } = useLocalSearchParams<{ id: string }>()
  const store = useStore()
  const { width } = useWindowDimensions()
  const report = store.reports.find((r) => r.id === id)

  // Play the stamp once when a vote in front of you changes the status.
  const firstStatus = useRef(report?.status)
  const landed = !!report && report.status !== firstStatus.current

  if (!report) {
    return (
      <>
        <Stack.Screen options={{ title: '' }} />
        <Message icon='doc.text.magnifyingglass' title='Report not found' body='It may not have reached this device yet. It will appear once a peer who has it connects.' />
      </>
    )
  }

  const politician = politicianOf(store.politicians, report.politician)
  const wide = width >= 900
  const receiptWidth = wide ? 340 : Math.min(400, width - 48)

  const story = (
    <View style={{ gap: space.lg, flex: 1 }}>
      <Text style={[type.title, { color: c.text }]}>{report.title}</Text>
      <Text style={[type.caption, { color: c.muted }]}>
        {report.author ? `Pseudonym ${report.author.slice(0, 8)}` : 'Anonymous, no reputation'} · {ago(report.postedAt)}
      </Text>
      <Text style={[type.body, { color: c.text }]}>{report.text}</Text>

      <View style={{ gap: space.sm, marginTop: space.sm }}>
        <SectionTitle>Sources</SectionTitle>
        {report.claims.map((cl, i) => (
          <SourceRow key={i} label={cl.source.label} url={cl.source.url} hash={cl.source.sha256} date={cl.date} />
        ))}
      </View>

      <VotePanel report={report} />

      <View style={{ gap: space.sm, marginTop: space.sm }}>
        <SectionTitle trailing={<Text style={[type.caption, { color: c.muted }]}>Needs +3 to confirm, −3 to dispute</Text>}>Who checked it</SectionTitle>
        {report.votes.length === 0 ? (
          <Text style={[type.callout, { color: c.secondary, paddingHorizontal: space.xs }]}>No one has checked this yet.</Text>
        ) : (
          <View style={[d.votes, { backgroundColor: c.card, borderColor: c.line }]}>
            {report.votes.map((v, i) => (
              <View key={v.pseudonym + i}>
                {i > 0 && <Divider />}
                <VoteRow vote={v} />
              </View>
            ))}
          </View>
        )}
      </View>
    </View>
  )

  return (
    <>
      <Stack.Screen options={{ title: politician?.name ?? '', headerLargeTitle: false }} />
      <ScrollView contentInsetAdjustmentBehavior='automatic' contentContainerStyle={[d.scroll, wide && d.wide]}>
        <View style={wide ? { width: receiptWidth } : { alignItems: 'center' }}>
          <Receipt report={report} politicianName={politician?.name ?? ''} width={receiptWidth} landed={landed} />
        </View>
        {story}
      </ScrollView>
    </>
  )
}

function SourceRow({ label, url, hash, date }: { label: string; url?: string; hash?: string; date: string }) {
  const c = useColors()
  return (
    <Pressable
      disabled={!url}
      onPress={() => url && Linking.openURL(url)}
      style={({ pressed }) => [d.source, { backgroundColor: pressed ? c.raised : c.card, borderColor: c.line }]}
    >
      <Icon name={url ? 'link' : 'doc.badge.ellipsis'} size={16} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[type.callout, { color: c.text }]}>{label}</Text>
        <Text style={[type.figure, { color: c.muted }]} numberOfLines={1}>
          {url && label !== url.replace(/^https:\/\//, '') ? `${url.replace(/^https:\/\//, '')} · ` : !url ? `sha256 ${hash?.slice(0, 16)}… · ` : ''}{longDate(date)}
        </Text>
      </View>
      {url && <Icon name='arrow.up.right' size={13} color={c.muted} />}
    </Pressable>
  )
}

function VoteRow({ vote }: { vote: Vote }) {
  const c = useColors()
  const { pseudonym } = useStore()
  const mine = !!pseudonym && vote.pseudonym === pseudonym
  return (
    <View style={d.vote}>
      <Icon name={vote.stance === 'confirm' ? 'checkmark.circle' : 'xmark.circle'} size={18} color={vote.stance === 'confirm' ? c.confirmed : c.disputed} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[type.callout, { color: c.text }]}>
          {mine ? 'You' : `Pseudonym ${vote.pseudonym.slice(0, 4)}`} {vote.stance === 'confirm' ? 'confirmed' : 'disputed'}
          {vote.weight !== 1 && <Text style={{ color: c.muted }}> · counts {vote.weight}</Text>}
        </Text>
        {!!vote.note && <Text style={[type.callout, { color: c.secondary }]}>{vote.note}</Text>}
      </View>
      <Text style={[type.caption, { color: c.muted }]}>{ago(vote.at)}</Text>
    </View>
  )
}

function VotePanel({ report }: { report: Report }) {
  const c = useColors()
  const store = useStore()
  const [stance, setStance] = useState<Stance | null>(null)
  const [note, setNote] = useState('')

  useEffect(() => () => store.resetProving(), [])

  const mine = !!store.pseudonym && report.author === store.pseudonym
  const voted = report.votes.some((v) => v.pseudonym === store.pseudonym)

  if (store.membership === 'removed') {
    return <Hint icon='person.crop.circle.badge.xmark' text='An editor removed your member key, so you can no longer vote.' />
  }
  if (store.membership !== 'member') {
    return <Hint icon='clock' text='Once an editor adds your member key, you can confirm or dispute reports.' />
  }
  if (mine) return <Hint icon='person' text='You wrote this report, so you can’t vote on it.' />
  if (voted && store.proving.phase === 'idle') return <Hint icon='checkmark' text='You’ve checked this report. One vote per member.' />

  if (store.proving.phase !== 'idle') {
    return (
      <ProvingCard
        proving={store.proving}
        doneTitle={stance === 'dispute' ? 'Dispute counted' : 'Confirmation counted'}
        doneBody='Every reader will see it the next time they sync. Your pseudonym earns reputation if others agree.'
        onDone={() => {
          store.resetProving()
          setStance(null)
          setNote('')
        }}
        onRetry={() => stance && store.vote(report.id, stance, note.trim())}
      />
    )
  }

  if (stance) {
    return (
      <View style={[d.panel, { backgroundColor: c.card, borderColor: c.line }]}>
        <Text style={[type.label, { color: c.text, fontSize: 17 }]}>{stance === 'confirm' ? 'Confirm this report' : 'Dispute this report'}</Text>
        <Field
          placeholder={stance === 'confirm' ? 'What you checked, not who you are (optional)' : 'What’s wrong with it, not who you are (optional)'}
          value={note}
          onChangeText={setNote}
          multiline
          style={{ minHeight: 88, textAlignVertical: 'top' }}
        />
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <Button kind='secondary' label='Cancel' onPress={() => setStance(null)} style={{ flex: 1 }} />
          <Button label={stance === 'confirm' ? 'Confirm' : 'Dispute'} onPress={() => store.vote(report.id, stance, note.trim())} style={{ flex: 1 }} />
        </View>
      </View>
    )
  }

  return (
    <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.sm }}>
      <Button kind='secondary' icon='checkmark' label='Confirm' onPress={() => setStance('confirm')} style={{ flex: 1 }} />
      <Button kind='secondary' icon='xmark' label='Dispute' onPress={() => setStance('dispute')} style={{ flex: 1 }} />
    </View>
  )
}

function Hint({ icon, text }: { icon: 'clock' | 'person' | 'checkmark' | 'person.crop.circle.badge.xmark'; text: string }) {
  const c = useColors()
  return (
    <View style={[d.hint, { backgroundColor: c.raised }]}>
      <Icon name={icon} size={16} />
      <Text style={[type.callout, { color: c.secondary, flex: 1 }]}>{text}</Text>
    </View>
  )
}

const d = StyleSheet.create({
  scroll: { padding: space.xxl, gap: space.xxxl, paddingBottom: 96 },
  wide: { flexDirection: 'row', alignItems: 'flex-start', maxWidth: 1100, width: '100%', alignSelf: 'center', gap: 48 },
  source: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: radius.control, borderWidth: StyleSheet.hairlineWidth },
  votes: { borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: space.lg },
  vote: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, paddingVertical: space.md },
  panel: { borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, padding: space.xl, gap: space.md, marginTop: space.sm },
  hint: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, padding: space.lg, borderRadius: radius.control, marginTop: space.sm }
})
