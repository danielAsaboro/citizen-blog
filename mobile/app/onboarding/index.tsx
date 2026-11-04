// Welcome. The visual is the product itself: real-looking reports, stamped.
import { router } from 'expo-router'
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { reports, politicians } from '../../src/data/sample'
import { Receipt } from '../../src/receipt'
import { space, type, useColors } from '../../src/theme'
import { Button, Mark } from '../../src/ui'

export default function Welcome() {
  const c = useColors()
  const insets = useSafeAreaInsets()
  const { width, height } = useWindowDimensions()
  const wide = width > height && width >= 900
  const receiptWidth = Math.min(340, width - 96)
  const name = (slug: string) => politicians.find((p) => p.slug === slug)?.name ?? ''

  const stack = (
    <View style={[w.stack, { height: wide ? 460 : Math.min(380, height * 0.44) }]}>
      <Receipt blank report={reports[3]} politicianName='' width={receiptWidth} style={{ position: 'absolute', top: 36, transform: [{ rotate: '5deg' }, { translateX: 28 }] }} />
      <Receipt blank report={reports[1]} politicianName='' width={receiptWidth} style={{ position: 'absolute', top: 18, transform: [{ rotate: '-4deg' }, { translateX: -22 }] }} />
      <Receipt report={reports[0]} politicianName={name(reports[0].politician)} width={receiptWidth} style={{ position: 'absolute', top: 0 }} />
    </View>
  )

  const copy = (
    <View style={{ gap: space.lg, maxWidth: 460 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <Mark size={32} />
        <Text style={[type.label, { color: c.text, fontSize: 17 }]}>Citizen Blog</Text>
      </View>
      <Text style={[type.hero, { color: c.text }]}>Put public money on the record</Text>
      <Text style={[type.body, { color: c.secondary }]}>
        Report what politicians spend, without your name. Other citizens check it. Every reader keeps a copy, so nobody can take it down.
      </Text>
    </View>
  )

  const actions = (
    <View style={{ gap: space.sm, width: '100%', maxWidth: 460 }}>
      <Button label='Get started' onPress={() => router.push('/onboarding/safety')} />
      <Button kind='plain' label='I have an invite link' onPress={() => router.push('/onboarding/join')} />
    </View>
  )

  if (wide) {
    return (
      <View style={[w.screen, { backgroundColor: c.bg, paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        <View style={w.split}>
          <View style={{ flex: 1, justifyContent: 'center', gap: space.xxxl }}>
            {copy}
            {actions}
          </View>
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>{stack}</View>
        </View>
      </View>
    )
  }

  return (
    <View style={[w.screen, { backgroundColor: c.bg, paddingTop: insets.top + space.huge, paddingBottom: insets.bottom + space.xl }]}>
      <View style={{ alignItems: 'center', flex: 1, justifyContent: 'center' }}>{stack}</View>
      <View style={{ paddingHorizontal: space.xxl, gap: space.xxl, width: '100%', maxWidth: 560, alignSelf: 'center' }}>
        {copy}
        {actions}
      </View>
    </View>
  )
}

const w = StyleSheet.create({
  screen: { flex: 1, justifyContent: 'space-between' },
  split: { flex: 1, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 64, gap: 48, maxWidth: 1200, width: '100%', alignSelf: 'center' },
  stack: { width: '100%', alignItems: 'center' }
})
