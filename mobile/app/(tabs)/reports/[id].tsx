// One report: the receipt, the story, its sources, who backs it, and voting.
import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import { Stack, router, useLocalSearchParams } from 'expo-router'
import { fetchEvidence, politicianOf, resetProving, selectMembership, selectPoliticians, selectProving, selectPseudonym, selectReport, useAppDispatch, useAppSelector, castVote } from '../../../src/store'
import type { Claim, Report, Stance, Vote } from '../../../src/data/types'
import { ago, longDate } from '../../../src/format'
import { ProvingCard } from '../../../src/proving'
import { Receipt } from '../../../src/receipt'
import { radius, space, type, useColors } from '../../../src/theme'
import { Button, Divider, Field, Icon, Message, SectionTitle } from '../../../src/ui'

export default function ReportScreen() {
  const c = useColors()
  const { id } = useLocalSearchParams<{ id: string }>()
  const { width } = useWindowDimensions()
  const report = useAppSelector((s) => selectReport(s, id))
  const politicians = useAppSelector(selectPoliticians)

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

  const politician = politicianOf(politicians, report.politician)
  const wide = width >= 900
  const receiptWidth = wide ? 340 : Math.min(400, width - 48)

  const story = (
    <View style={{ gap: space.lg, flex: 1 }}>
      <Text style={[type.title, { color: c.text }]}>{report.title}</Text>
      <Text style={[type.caption, { color: c.muted }]}>
        {[report.author ? `Pseudonym ${report.author.slice(0, 8)}` : 'Anonymous, no reputation', ago(report.postedAt)].filter(Boolean).join(' · ')}
      </Text>
      <Text style={[type.body, { color: c.text }]}>{report.text}</Text>

      <View style={{ gap: space.sm, marginTop: space.sm }}>
        <SectionTitle>Sources</SectionTitle>
        {report.claims.map((cl, i) => (
          <SourceRow key={i} source={cl.source} date={cl.date} />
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

// A link opens in the browser. A document held in the author's Hyperdrive is
// fetched from peers on the first tap (only its blocks), checked against the
// claim's SHA-256, then opened from this device's copy.
function SourceRow({ source, date }: { source: Claim['source']; date: string }) {
  const c = useColors()
  const dispatch = useAppDispatch()
  const { label, url, sha256: hash, drive } = source
  const [state, setState] = useState<'idle' | 'fetching' | 'missing' | 'failed'>('idle')
  const [size, setSize] = useState<number | null>(null)

  async function open() {
    if (url && !drive) return Linking.openURL(url)
    setState('fetching')
    try {
      const res = await dispatch(fetchEvidence(source)).unwrap()
      if (!res.found) return setState('missing')
      setSize(res.size ?? null)
      setState('idle')
      router.push({ pathname: '/evidence', params: { path: res.path, label } })
    } catch {
      setState('failed')
    }
  }

  const meta =
    state === 'fetching' ? 'Fetching from peers' :
    state === 'missing' ? 'No peer has this document right now' :
    state === 'failed' ? 'This copy doesn’t match the claim, so it was refused' :
    drive ? `${size ? `${formatSize(size)} · SHA-256 checked` : 'Held by peers'} · ${longDate(date)}` :
    url && label !== url.replace(/^https:\/\//, '') ? `${url.replace(/^https:\/\//, '')} · ${longDate(date)}` :
    !url ? `sha256 ${hash?.slice(0, 16)}… · ${longDate(date)}` : longDate(date)

  return (
    <Pressable
      disabled={(!url && !drive) || state === 'fetching'}
      onPress={open}
      style={({ pressed }) => [d.source, { backgroundColor: pressed ? c.raised : c.card, borderColor: c.line }]}
    >
      <Icon name={drive ? 'doc.text' : url ? 'link' : 'doc.badge.ellipsis'} size={16} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[type.callout, { color: c.text }]}>{label}</Text>
        <Text style={[type.figure, { color: state === 'failed' ? c.disputed : c.muted }]} numberOfLines={1}>{meta}</Text>
      </View>
      {state === 'fetching' ? <ActivityIndicator color={c.muted} /> : (url || drive) && <Icon name={drive ? 'chevron.right' : 'arrow.up.right'} size={13} color={c.muted} />}
    </Pressable>
  )
}

function formatSize(bytes: number) {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

function VoteRow({ vote }: { vote: Vote }) {
  const c = useColors()
  const pseudonym = useAppSelector(selectPseudonym)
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
  const dispatch = useAppDispatch()
  const pseudonym = useAppSelector(selectPseudonym)
  const membership = useAppSelector(selectMembership)
  const proving = useAppSelector(selectProving)
  const [stance, setStance] = useState<Stance | null>(null)
  const [note, setNote] = useState('')

  useEffect(() => () => {
    dispatch(resetProving())
  }, [])

  const mine = !!pseudonym && report.author === pseudonym
  const voted = report.votes.some((v) => v.pseudonym === pseudonym)

  if (membership === 'removed') {
    return <Hint icon='person.crop.circle.badge.xmark' text='An editor removed your member key, so you can no longer vote.' />
  }
  if (membership !== 'member') {
    return <Hint icon='clock' text='Once an editor adds your member key, you can confirm or dispute reports.' />
  }
  if (mine) return <Hint icon='person' text='You wrote this report, so you can’t vote on it.' />
  if (voted && proving.phase === 'idle') return <Hint icon='checkmark' text='You’ve checked this report. One vote per member.' />

  if (proving.phase !== 'idle') {
    return (
      <ProvingCard
        proving={proving}
        doneTitle={stance === 'dispute' ? 'Dispute counted' : 'Confirmation counted'}
        doneBody='Every reader will see it the next time they sync. Your pseudonym earns reputation if others agree.'
        onDone={() => {
          dispatch(resetProving())
          setStance(null)
          setNote('')
        }}
        onRetry={() => stance && dispatch(castVote({ id: report.id, stance, note }))}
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
          <Button label={stance === 'confirm' ? 'Confirm' : 'Dispute'} onPress={() => dispatch(castVote({ id: report.id, stance, note }))} style={{ flex: 1 }} />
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
