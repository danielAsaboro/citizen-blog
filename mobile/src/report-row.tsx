// One report in a list: the stamp, the claim in one line, and who backs it.
// Memoised: a row re-renders only when its Report object (kept per post by
// selectors.ts) or the name string changes, so a feed update re-renders the
// rows whose post changed and no others. Its time label follows the clock
// through useAgo, which re-renders the row only when the label changes.
import { router } from 'expo-router'
import { memo } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import type { Report } from './data/types'
import { nairaShort } from './format'
import { Stamp } from './receipt'
import { useAgo } from './store'
import { radius, space, type, useColors } from './theme'
import { Skeleton } from './ui'

export const ReportRow = memo(function ReportRow({ report, politicianName }: { report: Report; politicianName: string }) {
  const c = useColors()
  const posted = useAgo(report.postedAt)
  const total = report.claims.reduce((s, cl) => s + cl.amount, 0)
  const byline = [report.author ? `Pseudonym ${report.author.slice(0, 4)}` : 'Anonymous', `${report.votes.length} ${report.votes.length === 1 ? 'vote' : 'votes'}`, posted].filter(Boolean).join(' · ')
  return (
    <Pressable
      accessibilityRole='button'
      onPress={() => router.push(`/reports/${report.id}`)}
      style={({ pressed }) => [rr.card, { backgroundColor: pressed ? c.raised : c.card, borderColor: c.line }]}
    >
      <View style={rr.top}>
        <Text style={[type.caption, { color: politicianName ? c.secondary : c.muted, flex: 1 }]} numberOfLines={1}>
          {politicianName || byline}
        </Text>
        <Stamp status={report.status} size='small' />
      </View>
      <Text style={[rr.title, { color: c.text }]} numberOfLines={3}>
        {report.title}
      </Text>
      <View style={rr.bottom}>
        <Text style={[rr.amount, { color: c.text }]}>{nairaShort(total)}</Text>
        {!!politicianName && <Text style={[type.caption, { color: c.muted }]}>{byline}</Text>}
      </View>
    </Pressable>
  )
})

export function ReportRowSkeleton() {
  const c = useColors()
  return (
    <View style={[rr.card, { backgroundColor: c.card, borderColor: c.line }]}>
      <Skeleton width={120} height={12} />
      <Skeleton width='90%' height={20} />
      <Skeleton width='60%' height={20} />
      <Skeleton width={160} height={12} style={{ marginTop: space.sm }} />
    </View>
  )
}

const rr = StyleSheet.create({
  card: { borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, padding: space.xl, gap: space.sm, flex: 1 },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  title: { fontFamily: 'Newsreader_500Medium', fontSize: 21, lineHeight: 26 },
  bottom: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: space.md, marginTop: space.xs, flexWrap: 'wrap' },
  amount: { fontSize: 17, fontWeight: '600', fontVariant: ['tabular-nums'] }
})
