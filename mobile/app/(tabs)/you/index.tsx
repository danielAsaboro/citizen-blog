// You: your pseudonym and its standing, your member key, and this blog.
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native'
import { Link, Stack } from 'expo-router'
import * as Clipboard from 'expo-clipboard'
import { useState } from 'react'
import { leaveBlog, selectBlog, selectBurnerSlotsLeft, selectMembership, selectPseudonym, selectReputation, useAppDispatch, useAppSelector } from '../../../src/store'
import { shortKey } from '../../../src/format'
import { MemberCode } from '../../../src/member-code'
import { radius, space, type, useColors } from '../../../src/theme'
import { Button, Divider, Icon, Mark, SectionTitle } from '../../../src/ui'
import { voteWeight } from '../../../src/weight'

export default function You() {
  const c = useColors()
  const dispatch = useAppDispatch()
  const membership = useAppSelector(selectMembership)
  const pseudonym = useAppSelector(selectPseudonym)
  const burnerSlotsLeft = useAppSelector(selectBurnerSlotsLeft)
  const [seeding, setSeeding] = useState(true)
  const [showKey, setShowKey] = useState(false)
  const rep = useAppSelector(selectReputation)
  const member = membership === 'member'
  const blog = useAppSelector(selectBlog)

  return (
    <>
      <Stack.Screen options={{ title: 'You' }} />
      <ScrollView contentInsetAdjustmentBehavior='automatic' contentContainerStyle={y.scroll}>
        {/* The press card: the pseudonym and what it has earned. */}
        <View style={[y.press, { backgroundColor: c.paper, borderColor: c.line }]}>
          <View style={y.pressTop}>
            <Mark size={28} />
            <Text style={[type.figure, { color: c.muted }]}>{member ? 'Vetted member' : membership === 'removed' ? 'Removed' : 'Waiting to be vetted'}</Text>
          </View>
          <Text style={[type.caption, { color: c.secondary, marginTop: space.lg }]}>Your pseudonym</Text>
          <Text style={[y.pseudonym, { color: c.text }]}>{pseudonym ? shortKey(pseudonym) : '—'}</Text>
          <View style={[y.stats, { borderColor: c.line }]}>
            <Stat label='Reputation' value={`${rep.score > 0 ? '+' : ''}${rep.score}`} />
            <Stat label='Reports' value={String(rep.posts)} />
            <Stat label='Votes' value={String(rep.votes)} />
            <Stat label='Your vote counts' value={`×${voteWeight(rep.score)}`} />
          </View>
        </View>

        <View style={{ gap: space.sm }}>
          <SectionTitle>Member key</SectionTitle>
          <View style={[y.group, { backgroundColor: c.card, borderColor: c.line }]}>
            <Pressable style={y.row} onPress={() => setShowKey((v) => !v)}>
              <Icon name='qrcode' />
              <Text style={[type.body, { color: c.text, flex: 1 }]}>Show to an editor</Text>
              <Icon name={showKey ? 'chevron.up' : 'chevron.down'} size={13} color={c.muted} />
            </Pressable>
            {showKey && <View style={{ paddingBottom: space.xl }}><MemberCode size={180} /></View>}
          </View>
        </View>

        <View style={{ gap: space.sm }}>
          <SectionTitle>This blog</SectionTitle>
          <View style={[y.group, { backgroundColor: c.card, borderColor: c.line }]}>
            <View style={y.row}>
              <Icon name='newspaper' />
              <Text style={[type.body, { color: c.text, flex: 1 }]}>{blog?.name}</Text>
              <Text style={[type.callout, { color: c.muted }]}>{blog?.members} {blog?.members === 1 ? 'member' : 'members'}</Text>
            </View>
            <Divider />
            <Pressable style={y.row} onPress={() => blog && Clipboard.setStringAsync(`citizenblog://join/${blog.key}`)}>
              <Icon name='link' />
              <Text style={[type.body, { color: c.text, flex: 1 }]}>Copy invite link</Text>
              <Text style={[type.figure, { color: c.muted }]}>{blog?.key.slice(0, 8)}…</Text>
            </Pressable>
            <Divider />
            <View style={y.row}>
              <Icon name='externaldrive.connected.to.line.below' />
              <Text style={[type.body, { color: c.text, flex: 1 }]}>Keep a copy for others</Text>
              <Switch value={seeding} onValueChange={setSeeding} trackColor={{ true: c.confirmed }} />
            </View>
            <Divider />
            <View style={y.row}>
              <Icon name='flame' />
              <Text style={[type.body, { color: c.text, flex: 1 }]}>Anonymous posts left today</Text>
              <Text style={[type.callout, { color: c.muted }]}>{burnerSlotsLeft} of 3</Text>
            </View>
          </View>
        </View>

        <View style={{ gap: space.sm }}>
          <SectionTitle>Design</SectionTitle>
          <View style={[y.group, { backgroundColor: c.card, borderColor: c.line }]}>
            <Link href='/you/states' asChild>
              <Pressable style={y.row}>
                <Icon name='slider.horizontal.3' />
                <Text style={[type.body, { color: c.text, flex: 1 }]}>Preview app states</Text>
                <Icon name='chevron.right' size={13} color={c.muted} />
              </Pressable>
            </Link>
          </View>
        </View>

        <Button kind='destructive' label='Leave this blog' onPress={() => dispatch(leaveBlog())} />
      </ScrollView>
    </>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  const c = useColors()
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <Text style={[y.statValue, { color: c.text }]}>{value}</Text>
      <Text style={[type.caption, { color: c.muted }]}>{label}</Text>
    </View>
  )
}

const y = StyleSheet.create({
  scroll: { padding: space.xl, gap: space.xxl, paddingBottom: 96, maxWidth: 1100, width: '100%', alignSelf: 'center' },
  press: { borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, padding: space.xxl },
  pressTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  pseudonym: { fontFamily: 'Menlo', fontSize: 30, letterSpacing: 2, marginTop: space.xs },
  stats: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, marginTop: space.xl, paddingTop: space.lg, gap: space.md },
  statValue: { fontFamily: 'Newsreader_500Medium', fontSize: 26, lineHeight: 30, fontVariant: ['tabular-nums'] },
  group: { borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: space.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 52, paddingVertical: space.sm }
})
