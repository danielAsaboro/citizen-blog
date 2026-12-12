// What happens while a post or vote is being proved and sent. Proving takes
// a few seconds, so it says what it is doing and how far along it is.
import { StyleSheet, Text, View } from 'react-native'
import type { Proving } from './data/types'
import { radius, space, type, useColors } from './theme'
import { Button, Icon, ProgressBar } from './ui'

export function ProvingCard({ proving, doneTitle, doneBody, onDone, onRetry }: { proving: Proving; doneTitle: string; doneBody: string; onDone: () => void; onRetry: () => void }) {
  const c = useColors()
  if (proving.phase === 'idle') return null

  if (proving.phase === 'done') {
    return (
      <View style={[p.card, { backgroundColor: c.card, borderColor: c.line }]}>
        <View style={p.row}>
          <Icon name='checkmark.circle.fill' size={20} color={c.confirmed} />
          <Text accessibilityRole='header' style={[type.label, { color: c.text, fontSize: 17 }]}>{doneTitle}</Text>
        </View>
        <Text style={[type.callout, { color: c.secondary }]}>{doneBody}</Text>
        <Button kind='secondary' label='Done' onPress={onDone} />
      </View>
    )
  }

  if (proving.phase === 'failed') {
    return (
      <View style={[p.card, { backgroundColor: c.card, borderColor: c.line }]}>
        <View style={p.row}>
          <Icon name='exclamationmark.circle' size={20} color={c.disputed} />
          <Text accessibilityRole='header' style={[type.label, { color: c.text, fontSize: 17 }]}>Not sent yet</Text>
        </View>
        <Text style={[type.callout, { color: c.secondary }]}>{proving.reason}</Text>
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <Button kind='secondary' label='Keep for later' onPress={onDone} style={{ flex: 1 }} />
          <Button label='Try again' onPress={onRetry} style={{ flex: 1 }} />
        </View>
      </View>
    )
  }

  const progress = proving.phase === 'proving' ? proving.progress : 1
  const seconds = Math.max(1, Math.ceil((1 - progress) * 6))
  return (
    <View style={[p.card, { backgroundColor: c.card, borderColor: c.line }]} accessibilityLiveRegion='polite'>
      <View style={p.row}>
        <Icon name='checkmark.seal' size={20} color={c.text} />
        <Text accessibilityRole='header' style={[type.label, { color: c.text, fontSize: 17, flex: 1 }]}>
          {proving.phase === 'proving' ? 'Proving you’re a member' : 'Sending to peers'}
        </Text>
        {proving.phase === 'proving' && <Text style={[type.figure, { color: c.muted }]}>about {seconds} s</Text>}
      </View>
      <ProgressBar value={progress} />
      <Text style={[type.caption, { color: c.secondary }]}>
        This happens on your device. The proof says a vetted member wrote this, and nothing about which one.
      </Text>
    </View>
  )
}

const p = StyleSheet.create({
  card: { borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, padding: space.xl, gap: space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm }
})
