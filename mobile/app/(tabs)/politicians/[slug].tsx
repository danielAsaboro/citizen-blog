// A politician's ledger: what citizens reported, what the community confirmed.
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { Stack, useLocalSearchParams } from 'expo-router'
import { selectPoliticians, selectReportsAbout, useAppSelector } from '../../../src/store'
import type { ClaimKind } from '../../../src/data/types'
import { kindLabel, naira, nairaShort } from '../../../src/format'
import { LedgerBar } from '../../../src/receipt'
import { ReportRow } from '../../../src/report-row'
import { radius, space, type, useColors } from '../../../src/theme'
import { Avatar, Divider, Message, SectionTitle } from '../../../src/ui'

export default function PoliticianScreen() {
  const c = useColors()
  const { slug } = useLocalSearchParams<{ slug: string }>()
  const p = useAppSelector(selectPoliticians).find((x) => x.slug === slug)
  const reports = useAppSelector((s) => selectReportsAbout(s, slug))

  if (!p) return <Message icon='building.columns' title='Not found' body='No reports name this person on this device yet.' />

  // Reported and confirmed per kind of claim.
  const kinds = new Map<ClaimKind, { reported: number; confirmed: number }>()
  for (const r of reports) {
    for (const cl of r.claims) {
      const k = kinds.get(cl.kind) ?? { reported: 0, confirmed: 0 }
      k.reported += cl.amount
      if (r.status === 'confirmed') k.confirmed += cl.amount
      kinds.set(cl.kind, k)
    }
  }
  const share = p.reported ? Math.round((p.confirmed / p.reported) * 100) : 0

  return (
    <>
      <Stack.Screen options={{ title: p.name, headerLargeTitle: false }} />
      <ScrollView contentInsetAdjustmentBehavior='automatic' contentContainerStyle={ps.scroll}>
        <View style={ps.identity}>
          <Avatar initials={p.initials} size={64} />
          <View style={{ gap: 2 }}>
            <Text style={[type.title, { color: c.text }]}>{p.name}</Text>
            <Text style={[type.callout, { color: c.secondary }]}>{p.office}</Text>
          </View>
        </View>

        <View style={[ps.ledger, { backgroundColor: c.paper, borderColor: c.line }]}>
          <Text style={[type.caption, { color: c.secondary }]}>Confirmed by members</Text>
          <Text style={[ps.big, { color: c.text }]}>{naira(p.confirmed)}</Text>
          <Text style={[type.callout, { color: c.secondary }]}>
            {share}% of {naira(p.reported)} reported across {reports.length} {reports.length === 1 ? 'report' : 'reports'}
          </Text>
          <View style={{ marginTop: space.sm }}>
            <LedgerBar reported={p.reported} confirmed={p.confirmed} height={12} />
          </View>
          {kinds.size > 1 && (
            <View style={{ marginTop: space.md }}>
              {[...kinds.entries()].map(([kind, v], i) => (
                <View key={kind}>
                  {i > 0 && <Divider />}
                  <View style={ps.kind}>
                    <Text style={[type.callout, { color: c.text, flex: 1 }]}>{kindLabel[kind]}</Text>
                    <Text style={[type.figure, { color: c.confirmed, width: 96, textAlign: 'right' }]}>{nairaShort(v.confirmed)}</Text>
                    <Text style={[type.figure, { color: c.muted, width: 96, textAlign: 'right' }]}>{nairaShort(v.reported)}</Text>
                  </View>
                </View>
              ))}
            </View>
          )}
        </View>

        <View style={{ gap: space.md }}>
          <SectionTitle>Reports</SectionTitle>
          {reports.map((r) => (
            <ReportRow key={r.id} report={r} politicianName='' />
          ))}
        </View>
      </ScrollView>
    </>
  )
}

const ps = StyleSheet.create({
  scroll: { padding: space.xxl, gap: space.xxl, paddingBottom: 96, maxWidth: 760, width: '100%', alignSelf: 'center' },
  identity: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  ledger: { borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, padding: space.xxl, gap: space.xs },
  big: { fontFamily: 'Newsreader_500Medium', fontSize: 44, lineHeight: 50, fontVariant: ['tabular-nums'], letterSpacing: -0.8 },
  kind: { flexDirection: 'row', alignItems: 'center', paddingVertical: space.md, gap: space.md }
})
